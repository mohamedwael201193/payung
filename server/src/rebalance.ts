import { ckbToHex, hexToCkb } from "./env.ts";
import { kvGet, kvSet } from "./db.ts";
import { rpc, recordEvent, pollUntil, fiber, getNodePubkey } from "./fiber.ts";
import type { FiberNodeRole, LiquidityInfo } from "../../shared/types.ts";

export const LIQUIDITY_FLOOR_CKB = 400;
const MAX_MOVE_CKB = 1200;
export const REBALANCE_DISCLOSURE = "Automatic demo liquidity rebalance between our two testnet nodes (not a rider payment)";

let latest: { hub: number | null; insurer: number | null } = { hub: null, insurer: null };
let running = false;

export function noteBalances(hub: number | null, insurer: number | null) { latest = { hub, insurer }; }

export function getLiquidity(): LiquidityInfo {
  return { hubLocalCkb: latest.hub, insurerLocalCkb: latest.insurer, floorCkb: LIQUIDITY_FLOOR_CKB,
    rebalances: Number(kvGet("rebalances") ?? 0), lastRebalanceAt: kvGet("last_rebalance_at") };
}

async function readBalances() {
  const [insurerPubkey, hubPubkey] = await Promise.all([getNodePubkey("insurer"), getNodePubkey("hub")]);
  const [hubList, insList] = await Promise.all([
    fiber.listChannels("hub", { pubkey: insurerPubkey }, undefined, true),
    fiber.listChannels("insurer", { pubkey: hubPubkey }, undefined, true),
  ]);
  const best = (cs: any[]) => cs.filter((c) => c.state?.state_name === "ChannelReady")
    .sort((a, b) => (BigInt(b.local_balance) + BigInt(b.remote_balance) > BigInt(a.local_balance) + BigInt(a.remote_balance) ? 1 : -1))[0] ?? null;
  const hc = best(hubList.channels), ic = best(insList.channels);
  if (!hc || !ic) return null;
  return { hub: hexToCkb(hc.local_balance), insurer: hexToCkb(ic.local_balance) };
}

/** One rebalance pass. Never throws. */
export async function rebalanceOnce(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const b = await readBalances();
    if (!b) return;
    noteBalances(b.hub, b.insurer);
    if (b.hub >= LIQUIDITY_FLOOR_CKB && b.insurer >= LIQUIDITY_FLOOR_CKB) return;
    const low: FiberNodeRole = b.hub < b.insurer ? "hub" : "insurer";
    const high: FiberNodeRole = low === "hub" ? "insurer" : "hub";
    const diff = Math.abs(b.hub - b.insurer);
    const amount = Math.min(MAX_MOVE_CKB, Math.floor(diff / 2));
    if (amount < 1) return;
    const t0 = performance.now(); const ts = new Date().toISOString();
    const req = { disclosure: REBALANCE_DISCLOSURE, from: high, to: low, amountCkb: amount, before: b, floorCkb: LIQUIDITY_FLOOR_CKB };
    try {
      const inv = await rpc<{ invoice_address: string; invoice: any }>(low, "new_invoice", { currency: "Fibt", amount: ckbToHex(amount),
        hash_algorithm: "sha256", expiry: "0x258", description: "Payung liquidity rebalance (not a rider payment)" }, undefined, { quiet: true });
      await rpc(high, "send_payment", { invoice: inv.invoice_address }, undefined, { quiet: true });
      const hash: string = inv.invoice.data.payment_hash;
      const paid = await pollUntil((q) => fiber.getPayment(high, hash, undefined, q), (r) => r?.status === "Success" || r?.status === "Failed", 20_000, 300);
      if (paid.result?.status !== "Success") throw new Error("rebalance payment status " + paid.result?.status);
      kvSet("rebalances", String(Number(kvGet("rebalances") ?? 0) + 1));
      kvSet("last_rebalance_at", new Date().toISOString());
      recordEvent({ ts, node: high, method: "rebalance_channel", durationMs: Math.round(performance.now() - t0), ok: true,
        request: req, response: { disclosure: REBALANCE_DISCLOSURE, paymentHash: hash, status: "Success" } });
      const after = await readBalances().catch(() => null);
      if (after) noteBalances(after.hub, after.insurer);
    } catch (e: any) {
      recordEvent({ ts, node: high, method: "rebalance_channel", durationMs: Math.round(performance.now() - t0), ok: false,
        request: req, response: { disclosure: REBALANCE_DISCLOSURE }, error: String(e?.message ?? e) });
    }
  } catch { /* never throw out of the loop */ }
  finally { running = false; }
}

export function startRebalancer() {
  setTimeout(() => { rebalanceOnce().catch(() => {}); }, 10_000);
  setInterval(() => { rebalanceOnce().catch(() => {}); }, 60_000);
}
