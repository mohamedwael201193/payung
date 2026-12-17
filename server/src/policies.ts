import { randomBytes, bytesToHex } from "@noble/hashes/utils.js";
import { CONFIG, ckbToHex, hexToCkb } from "./env.ts";
import { db } from "./db.ts";
import { fiber, pollUntil, payoutChannel } from "./fiber.ts";
import { startRebalancer } from "./rebalance.ts";
import { zoneById, liveReading, replayReading, zonePremium } from "./weather.ts";
import { ensureEpoch, claimSlot, slotPreimage, signAttestation, epochRow, anchorBlockTime } from "./oracle.ts";
import type { BuyPolicyRequest, Policy, RpcEvent, WindowMode, WeatherReading, Outcome } from "../../shared/types.ts";

export class ApiError extends Error {
  constructor(public status: number, public body: Record<string, unknown>) { super(String(body.error ?? "API_ERROR")); }
}

const MODES: WindowMode[] = ["live_30m", "demo_60s", "replay_monsoon", "replay_dry"];
const MAX_ACTIVE = 20;

// ---------- persistence ----------
export function savePolicy(p: Policy) {
  db.prepare("INSERT INTO policies (id, created_at, status, pinned, data) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status = excluded.status, pinned = excluded.pinned, data = excluded.data")
    .run(p.id, p.createdAt, p.status, p.pinned ? 1 : 0, JSON.stringify(p));
}
function enrich(p: Policy): Policy {
  const t = anchorBlockTime(p.anchorTxHash);
  if (t) p.anchorBlockTime = t; else if (p.anchorBlockTime === undefined) p.anchorBlockTime = null;
  return p;
}
export function getPolicy(id: string): Policy | null {
  const r = db.prepare("SELECT data FROM policies WHERE id = ?").get(id) as any;
  return r ? enrich(JSON.parse(r.data)) : null;
}
export function listPolicies(limit = 100): Policy[] {
  return (db.prepare("SELECT data FROM policies ORDER BY pinned DESC, created_at DESC LIMIT ?").all(limit) as any[]).map((r) => enrich(JSON.parse(r.data)));
}
export function policyCounts() {
  const rows = db.prepare("SELECT status, COUNT(*) c FROM policies GROUP BY status").all() as any[];
  const m = Object.fromEntries(rows.map((r) => [r.status, Number(r.c)]));
  return { total: rows.reduce((a, r) => a + Number(r.c), 0), active: m.ACTIVE ?? 0, paid: m.PAID ?? 0, cancelled: m.CANCELLED ?? 0 };
}

// ---------- refusal ----------
const wibLabel = (hourLocal: string) => hourLocal.replace("T", " ") + " WIB";
/** The known archived monsoon reading already used by the pinned PAID seed (fallback for the refusal demo). */
function pinnedMonsoonReading(): WeatherReading | null {
  const p = listPolicies(500).find((x) => x.pinned && x.status === "PAID" && x.reading);
  return p?.reading ?? null;
}
async function refusalDemoError(): Promise<ApiError> {
  let r: WeatherReading | null = null;
  try { r = await replayReading("jkt-central", "monsoon"); } catch { r = null; }
  if (!r || r.rainfallMm < CONFIG.thresholdMm) r = pinnedMonsoonReading() ?? r;
  if (!r) throw new ApiError(503, { error: "WEATHER_UNAVAILABLE", message: "Archived Open-Meteo data is unavailable; refusal demo requires a real archived reading." });
  const when = r.replay?.hourLocal ? wibLabel(r.replay.hourLocal) : "2020-01-01 04:00 WIB";
  return rainingError("jkt-central", r, "Refusal demo: archived Open-Meteo reading for " + when + " (replay data, no money moves). Cover cannot be sold once it is already raining.");
}
async function refusalCheck(zoneId: string, req: BuyPolicyRequest, internal: boolean) {
  if (req.refusalDemo) throw await refusalDemoError(); // never falls through to a real sale
  if (internal) return;
  // Replays use archived weather; the live rain state of the zone is irrelevant for them.
  if (req.windowMode === "replay_monsoon" || req.windowMode === "replay_dry") return;
  let live: WeatherReading;
  try { live = await liveReading(zoneId); }
  catch {
    throw new ApiError(503, { error: "WEATHER_UNAVAILABLE", message: "Live Open-Meteo data is unavailable; live cover is paused." });
  }
  if (live.rainfallMm >= CONFIG.thresholdMm) throw rainingError(zoneId, live, "It is already raining in this zone (Open-Meteo weather model data). Cover cannot be sold once it is already raining.");
}
function rainingError(zoneId: string, reading: WeatherReading, message: string) {
  return new ApiError(409, { error: "ZONE_ALREADY_RAINING", zoneId, rainfallMm: reading.rainfallMm, thresholdMm: CONFIG.thresholdMm, isReplay: reading.isReplay, reading, message });
}

// ---------- buy ----------
export async function buyPolicy(req: BuyPolicyRequest, opts: { internal?: boolean; pinned?: boolean } = {}): Promise<{ policy: Policy; rpcTrace: RpcEvent[] }> {
  const zone = req?.refusalDemo ? zoneById("jkt-central") : zoneById(String(req?.zoneId ?? ""));
  if (!zone) throw new ApiError(400, { error: "UNKNOWN_ZONE", message: "zoneId must be one of the six zones" });
  if (!MODES.includes(req.windowMode)) throw new ApiError(400, { error: "BAD_WINDOW_MODE", allowed: MODES });
  const riderName = String(req.riderName ?? "Rider").slice(0, 40) || "Rider";

  await refusalCheck(zone.id, req, !!opts.internal);
  const isReplayMode = req.windowMode === "replay_monsoon" || req.windowMode === "replay_dry";
  const premiumCkb = isReplayMode ? CONFIG.premiumCkb : await zonePremium(zone.id);

  if (policyCounts().active >= MAX_ACTIVE) throw new ApiError(429, { error: "POOL_AT_CAPACITY", message: "Too many policies are in flight; try again in a minute." });
  const ch = await payoutChannel();
  if (!ch) throw new ApiError(503, { error: "NO_PAYOUT_CHANNEL" });
  if (hexToCkb(ch.local_balance) < CONFIG.payoutCkb + 1) throw new ApiError(503, { error: "POOL_LIQUIDITY_LOW", insurerLocalCkb: hexToCkb(ch.local_balance) });

  const anchor = await ensureEpoch();
  const trace: RpcEvent[] = [];
  const id = "PYG-" + bytesToHex(randomBytes(4)).toUpperCase();
  const slot = claimSlot(id);
  const ph = slot.paymentHash;

  // 1) Hub creates the hold invoice on the oracle's pre-committed hash
  const inv = await fiber.newInvoice("hub", { amount: ckbToHex(CONFIG.payoutCkb), payment_hash: ph, hash_algorithm: "sha256", expiry: "0xe10",
    description: "Payung payout " + id + " " + zone.id }, trace);
  // 2) Insurer pays it -> HTLC held in flight
  const t0 = performance.now();
  try {
    await fiber.sendPayment("insurer", { invoice: inv.invoice_address }, trace);
  } catch (e: any) {
    await fiber.cancelInvoice("hub", ph, trace).catch(() => {});
    throw new ApiError(502, { error: "PAYOUT_LOCK_FAILED", message: e.message, rpcTrace: trace });
  }
  const held = await pollUntil((q) => fiber.getInvoice("hub", ph, undefined, q), (r) => r?.status === "Received", 20_000);
  await fiber.getInvoice("hub", ph, trace); // traced confirmation
  if (!held.ok) {
    await fiber.cancelInvoice("hub", ph, trace).catch(() => {});
    throw new ApiError(502, { error: "PAYOUT_LOCK_TIMEOUT", hubInvoiceStatus: held.result?.status, rpcTrace: trace });
  }
  const lockLatencyMs = Math.round(performance.now() - t0);
  const lockedAt = new Date().toISOString();

  // 3) Premium: insurer invoices the zone premium, hub (rider sub-account on our hub node) pays. Only after the payout is locked.
  let premiumHash: string | null = null;
  try {
    const pinv = await fiber.newInvoice("insurer", { amount: ckbToHex(premiumCkb), hash_algorithm: "sha256", expiry: "0x258", description: "Payung premium " + id }, trace);
    premiumHash = pinv.invoice.data.payment_hash;
    await fiber.sendPayment("hub", { invoice: pinv.invoice_address }, trace);
    const paid = await pollUntil((q) => fiber.getPayment("hub", premiumHash!, undefined, q), (r) => r?.status === "Success" || r?.status === "Failed", 15_000);
    await fiber.getPayment("hub", premiumHash!, trace);
    if (paid.result?.status !== "Success") throw new Error("premium payment status " + paid.result?.status);
  } catch (e: any) {
    // Rollback: release the held payout so the insurer gets its collateral back.
    await fiber.cancelInvoice("hub", ph, trace).catch(() => {});
    const voided = basePolicy();
    voided.status = "VOID"; voided.note = "Premium failed; payout hold cancelled (rollback). " + String(e.message ?? e);
    savePolicy(voided);
    throw new ApiError(502, { error: "PREMIUM_FAILED_ROLLED_BACK", policyId: id, message: String(e.message ?? e), rpcTrace: trace });
  }

  const p = basePolicy();
  savePolicy(p);
  return { policy: p, rpcTrace: trace };

  function basePolicy(): Policy {
    const now = new Date();
    let ws = now.toISOString(), we = new Date(now.getTime() + 30 * 60_000).toISOString();
    if (req.windowMode === "demo_60s") we = new Date(now.getTime() + 60_000).toISOString();
    const isReplay = req.windowMode.startsWith("replay_");
    if (isReplay) we = new Date(now.getTime() + 10 * 60_000).toISOString(); // auto-resolves after 10 min if nobody resolves it
    return {
      id, zoneId: zone!.id, zoneName: zone!.name, riderName, windowMode: req.windowMode, status: "ACTIVE",
      premiumCkb, payoutCkb: CONFIG.payoutCkb, thresholdMm: CONFIG.thresholdMm,
      createdAt: now.toISOString(), windowStart: ws, windowEnd: we,
      epochId: slot.epochId, slotIndex: slot.idx, paymentHash: ph, merkleRoot: anchor.merkleRoot, anchorTxHash: anchor.txHash,
      hubInvoice: inv.invoice_address, premiumPaymentHash: premiumHash, lockedAt, lockLatencyMs,
      resolvedAt: null, outcome: null, reading: null, settledInMs: null, preimage: null, attestation: null,
      isReplay, pinned: !!opts.pinned, anchorBlockTime: anchorBlockTime(anchor.txHash),
      note: req.windowMode === "replay_monsoon" ? "MONSOON ARCHIVE REPLAY · REAL FIBER SETTLEMENT"
        : req.windowMode === "replay_dry" ? "DRY-DAY ARCHIVE REPLAY · REAL FIBER CANCELLATION"
        : "Open-Meteo hourly/15-min weather model data, evaluated when the window closes (or early once cumulative rain hits >= " + CONFIG.thresholdMm.toFixed(1) + " mm).",
    };
  }
}

// ---------- resolve ----------
const resolving = new Set<string>();
export async function resolvePolicy(id: string, opts: { auto?: boolean } = {}): Promise<{ policy: Policy; settledInMs: number | null; rpcTrace: RpcEvent[] }> {
  const p = getPolicy(id);
  if (!p) throw new ApiError(404, { error: "POLICY_NOT_FOUND" });
  if (p.status !== "ACTIVE") return { policy: p, settledInMs: p.settledInMs, rpcTrace: [] };
  if (!p.isReplay && !opts.auto && Date.now() < Date.parse(p.windowEnd))
    throw new ApiError(409, { error: "WINDOW_OPEN", secondsRemaining: Math.ceil((Date.parse(p.windowEnd) - Date.now()) / 1000), windowEnd: p.windowEnd });
  if (resolving.has(id)) throw new ApiError(409, { error: "RESOLVE_IN_PROGRESS" });
  resolving.add(id);
  const trace: RpcEvent[] = [];
  try {
    const reading = p.windowMode === "replay_monsoon" ? await replayReading(p.zoneId, "monsoon")
      : p.windowMode === "replay_dry" ? await replayReading(p.zoneId, "dry")
      : p.windowMode === "live_30m" ? await liveReading(p.zoneId, { start: p.windowStart, end: p.windowEnd }) : await liveReading(p.zoneId);
    const outcome: Outcome = reading.rainfallMm >= p.thresholdMm ? "RAIN" : "DRY";
    const timestamp = new Date().toISOString();
    const attestation = await signAttestation({ policyId: p.id, zoneId: p.zoneId, paymentHash: p.paymentHash, rainfallMm: reading.rainfallMm, thresholdMm: p.thresholdMm, outcome, timestamp });
    const preimage = slotPreimage(p.epochId, p.slotIndex);
    let settledInMs: number | null = null;
    if (outcome === "RAIN") {
      const t0 = performance.now();
      await fiber.settleInvoice("hub", p.paymentHash, preimage, trace);
      const done = await pollUntil((q) => fiber.getPayment("insurer", p.paymentHash, undefined, q), (r) => r?.status === "Success" || r?.status === "Failed", 10_000, 25);
      settledInMs = Math.round((performance.now() - t0) * 10) / 10;
      await fiber.getPayment("insurer", p.paymentHash, trace);
      if (done.result?.status !== "Success") throw new ApiError(502, { error: "SETTLE_NOT_CONFIRMED", insurerPaymentStatus: done.result?.status, rpcTrace: trace });
      p.status = "PAID";
    } else {
      await fiber.cancelInvoice("hub", p.paymentHash, trace);
      const done = await pollUntil((q) => fiber.getPayment("insurer", p.paymentHash, undefined, q), (r) => r?.status === "Failed" || r?.status === "Success", 10_000, 50);
      await fiber.getPayment("insurer", p.paymentHash, trace);
      if (done.result?.status !== "Failed") throw new ApiError(502, { error: "CANCEL_NOT_CONFIRMED", insurerPaymentStatus: done.result?.status, rpcTrace: trace });
      p.status = "CANCELLED";
    }
    Object.assign(p, { resolvedAt: timestamp, outcome, reading, settledInMs, attestation, preimage });
    savePolicy(p);
    return { policy: p, settledInMs, rpcTrace: trace };
  } finally { resolving.delete(id); }
}

/** Background: resolve due policies so no HTLC stays held near its expiry. */
export function startAutoResolver() {
  const tick = async () => {
    const due = listPolicies(500).filter((p) => p.status === "ACTIVE" && Date.now() >= Date.parse(p.windowEnd));
    for (const p of due) await resolvePolicy(p.id, { auto: true }).catch((e) => console.error("auto-resolve", p.id, e.message));
    // Early settlement: a live window whose cumulative rain already reached the threshold resolves RAIN immediately.
    const open = listPolicies(500).filter((p) => p.status === "ACTIVE" && p.windowMode === "live_30m" && Date.now() < Date.parse(p.windowEnd));
    for (const p of open) {
      try {
        const r = await liveReading(p.zoneId, { start: p.windowStart, end: p.windowEnd });
        if (r.rainfallMm >= p.thresholdMm) await resolvePolicy(p.id, { auto: true });
      } catch (e: any) { console.error("early-settle", p.id, e?.message ?? e); }
    }
  };
  let busy = false;
  setInterval(() => { if (busy) return; busy = true; tick().catch(() => {}).finally(() => { busy = false; }); }, 15_000);
  startRebalancer();
}

/** Seed two real pinned policies (one PAID via monsoon replay, one CANCELLED via dry replay) if none exist. */
export async function seedPinned() {
  const pinned = listPolicies(500).filter((p) => p.pinned && (p.status === "PAID" || p.status === "CANCELLED"));
  const out: Policy[] = [];
  if (!pinned.some((p) => p.status === "PAID")) {
    const b = await buyPolicy({ zoneId: "jkt-central", riderName: "Pinned · Monsoon replay", windowMode: "replay_monsoon" }, { internal: true, pinned: true });
    out.push((await resolvePolicy(b.policy.id)).policy);
  }
  if (!pinned.some((p) => p.status === "CANCELLED")) {
    const b = await buyPolicy({ zoneId: "jkt-south", riderName: "Pinned · Dry replay", windowMode: "replay_dry" }, { internal: true, pinned: true });
    out.push((await resolvePolicy(b.policy.id)).policy);
  }
  return out;
}
export { epochRow };
