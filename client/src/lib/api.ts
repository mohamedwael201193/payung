// Typed client for the Payung REST API (contract: payung/shared/types.ts).
// No data is ever invented here: when the API fails, callers get an ApiError and show an offline state.
const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  status: number; code?: string; body?: unknown;
  constructor(message: string, status: number, code?: string, body?: unknown) { super(message); this.status = status; this.code = code; this.body = body; }
}

export type LogEntry = { id: number; method: string; path: string; status: number | "ERR"; ms: number; at: number; response?: unknown };
type Listener = (e: LogEntry[]) => void;
let logSeq = 0;
const log: LogEntry[] = [];
const listeners = new Set<Listener>();
export function onApiLog(fn: Listener) { listeners.add(fn); fn([...log]); return () => { listeners.delete(fn); }; }
function pushLog(e: Omit<LogEntry, "id">) { log.unshift({ ...e, id: ++logSeq }); log.length = Math.min(log.length, 40); listeners.forEach((l) => l([...log])); }

async function req<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const t0 = performance.now();
  let status: number | "ERR" = "ERR";
  let data: unknown;
  try {
    const res = await fetch(BASE + path, { method, headers: body !== undefined ? { "content-type": "application/json" } : undefined, body: body !== undefined ? JSON.stringify(body) : undefined });
    status = res.status;
    const txt = await res.text();
    try { data = txt ? JSON.parse(txt) : {}; } catch { data = { raw: txt.slice(0, 400) }; }
    if (!res.ok) {
      const d = (data ?? {}) as { message?: string; error?: string };
      throw new ApiError(d.message ?? d.error ?? "HTTP " + res.status, res.status, d.error, data);
    }
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(e instanceof Error ? e.message : "Network error", 0);
  } finally {
    pushLog({ method, path, status, ms: Math.round(performance.now() - t0), at: Date.now(), response: data });
  }
}

/* ---------- contract types (mirror of shared/types.ts) ---------- */
export type WindowMode = "live_30m" | "demo_60s" | "replay_monsoon" | "replay_dry";
export type ServerStatus = "ACTIVE" | "PAID" | "CANCELLED" | "VOID";
export type MerkleStep = { position: "left" | "right"; hash: string };
export type ReplayInfo = { kind: "monsoon" | "dry"; date: string; hourLocal: string; rainfallMm: number; sourceUrl: string };
export type WeatherSource = "open-meteo-forecast" | "open-meteo-archive";
export type WeatherReading = { zoneId: string; rainfallMm: number; thresholdMm: number; source: WeatherSource; isReplay: boolean; observedAt: string; fetchedAt: string; sourceUrl: string; replay?: ReplayInfo; stale?: boolean };
export type Attestation = { message: string; signature: string; oraclePubkey: string; algorithm: "Ed25519" };
export type RpcEvent = { id: number; ts: string; node: string; method: string; durationMs: number; ok: boolean; request: unknown; response: unknown; error?: string };
export type AnchorInfo = { epochId: number; merkleRoot: string; oraclePubkey: string; txHash: string; explorerUrl: string; confirmed: boolean; slotsTotal: number; slotsRemaining: number; createdAt: string; blockTimestamp: string | null; blockNumber: number | null };
export type Liquidity = { hubLocalCkb: number | null; insurerLocalCkb: number | null; floorCkb: number; rebalances: number; lastRebalanceAt: string | null };

type RawZone = {
  id: string; name: string; city: string; lat: number; lon: number;
  current: { rainLastHourMm: number; precip15m: { time: string; mm: number }[]; temperatureC: number | null; weatherCode: number | null; observedAt: string } | null;
  forecast: { time: string; precipitationMm: number; probability: number | null }[];
  premiumCkb?: number; rainProbPct?: number | null; windowRainMm?: number;
  raining: boolean; salesOpen: boolean; fetchedAt: string | null; stale: boolean;
};
type RawPolicy = {
  id: string; zoneId: string; zoneName: string; riderName: string; windowMode: WindowMode; status: ServerStatus;
  premiumCkb: number; payoutCkb: number; thresholdMm: number; createdAt: string; windowStart: string; windowEnd: string;
  epochId: number; slotIndex: number; paymentHash: string; merkleRoot: string; anchorTxHash: string; hubInvoice: string;
  premiumPaymentHash: string | null; lockedAt: string | null; lockLatencyMs: number | null; resolvedAt: string | null;
  outcome: "RAIN" | "DRY" | null; reading: WeatherReading | null; settledInMs: number | null; preimage: string | null;
  attestation: Attestation | null; isReplay: boolean; pinned: boolean; note?: string;
  payoutAddress?: string | null; payoutLockHash?: string | null; claimTxHash?: string | null; claimedAt?: string | null;
};

/* ---------- Health ---------- */
export type Health = {
  ok: boolean; network: string; fnnVersion: string | null;
  hub: { pubkey: string | null; peers: number | null; rpcOk: boolean }; insurer: { pubkey: string | null; peers: number | null; rpcOk: boolean };
  channelId: string | null; fundingTxHash: string | null; fundingExplorerUrl: string | null;
  channel: { state: string; capacityCkb: number; insurerLocalCkb: number; hubLocalCkb: number; pendingTlcs: number } | null;
  latestAnchor: AnchorInfo | null;
  liquidity?: Liquidity; anchorBlockTime?: string | null;
  pqcVault: { address: string; lockCodeHash: string; lockArgs: string } | null;
  pqcChannelCloseProof: { txHash: string; explorerUrl: string; note: string };
  policies: { total: number; active: number; paid: number; cancelled: number };
};
export const getHealth = () => req<Health>("GET", "/api/health");

/* ---------- Zones ---------- */
export type Zone = {
  id: string; name: string; city: string; country?: string; rainMmH?: number; thresholdMm?: number; premiumCkb?: number; payoutCkb?: number;
  premiumIdr?: number; payoutIdr?: number; rainProbPct?: number | null; windowRainMm?: number; salesOpen: boolean; raining: boolean; suspended: boolean; stale: boolean; series: number[]; observedAt?: string;
};
export type ZonesMeta = { thresholdMm: number; premiumCkb: number; payoutCkb: number; refusalReplay: ReplayInfo | null };
export async function getZones(): Promise<{ zones: Zone[]; meta: ZonesMeta }> {
  const d = await req<{ zones: RawZone[]; thresholdMm: number; premiumCkb: number; payoutCkb: number; refusalDemo?: { description: string; replay: ReplayInfo | null } }>("GET", "/api/zones");
  const zones = d.zones.map((z) => ({
    id: z.id, name: z.name, city: z.city, country: "Indonesia",
    rainMmH: z.current?.rainLastHourMm, thresholdMm: d.thresholdMm, premiumCkb: z.premiumCkb ?? d.premiumCkb, payoutCkb: d.payoutCkb,
    rainProbPct: z.rainProbPct ?? null, windowRainMm: z.windowRainMm, salesOpen: z.salesOpen, raining: z.raining,
    suspended: z.raining || !z.salesOpen, stale: z.stale,
    series: (z.current?.precip15m ?? []).map((p) => p.mm).concat((z.forecast ?? []).slice(0, 4).map((f) => f.precipitationMm / 4)),
    observedAt: z.current?.observedAt,
  }));
  return { zones, meta: { thresholdMm: d.thresholdMm, premiumCkb: d.premiumCkb, payoutCkb: d.payoutCkb, refusalReplay: d.refusalDemo?.replay ?? null } };
}

/* ---------- Policies ---------- */
export type PolicyStatus = "active" | "paid" | "cancelled" | "failed";
export type Policy = {
  id: string; zoneId: string; zoneName: string; riderName: string; status: PolicyStatus; mode: WindowMode; isReplay: boolean;
  windowStart: string; windowEnd: string; premiumCkb: number; payoutCkb: number; thresholdMm: number; observedMm?: number; reading: WeatherReading | null;
  paymentHash: string; preimage?: string; premiumHash?: string; settleLatencyMs?: number; lockLatencyMs?: number; anchorTx: string; merkleRoot: string;
  createdAt: string; resolvedAt?: string; pinned: boolean; lockedAt?: string; outcome?: "RAIN" | "DRY"; attestation: Attestation | null; note?: string;
  payoutAddress?: string | null; payoutLockHash?: string | null; claimTxHash?: string | null; claimedAt?: string | null;
};
const statusOf = (s: ServerStatus): PolicyStatus => (s === "PAID" ? "paid" : s === "CANCELLED" ? "cancelled" : s === "VOID" ? "failed" : "active");
export function normPolicy(p: RawPolicy): Policy {
  return {
    id: p.id, zoneId: p.zoneId, zoneName: p.zoneName, riderName: p.riderName, status: statusOf(p.status), mode: p.windowMode, isReplay: p.isReplay,
    windowStart: p.windowStart, windowEnd: p.windowEnd, premiumCkb: p.premiumCkb, payoutCkb: p.payoutCkb, thresholdMm: p.thresholdMm,
    observedMm: p.reading?.rainfallMm, reading: p.reading, paymentHash: p.paymentHash, preimage: p.preimage ?? undefined,
    premiumHash: p.premiumPaymentHash ?? undefined, settleLatencyMs: p.settledInMs ?? undefined, lockLatencyMs: p.lockLatencyMs ?? undefined,
    anchorTx: p.anchorTxHash, merkleRoot: p.merkleRoot, createdAt: p.createdAt, resolvedAt: p.resolvedAt ?? undefined,
    pinned: !!p.pinned, lockedAt: p.lockedAt ?? undefined, outcome: p.outcome ?? undefined, attestation: p.attestation, note: p.note,
    payoutAddress: p.payoutAddress ?? null, payoutLockHash: p.payoutLockHash ?? null,
    claimTxHash: p.claimTxHash ?? null, claimedAt: p.claimedAt ?? null,
  };
}
export async function getPolicies(): Promise<Policy[]> { const d = await req<{ policies: RawPolicy[] }>("GET", "/api/policies"); return d.policies.map(normPolicy); }
export async function buyPolicy(zoneId: string, windowMode: WindowMode, riderName?: string, payoutAddress?: string): Promise<{ policy: Policy; trace: RpcEvent[] }> {
  const payload: { zoneId: string; windowMode: WindowMode; riderName?: string; payoutAddress?: string } = { zoneId, windowMode };
  if (riderName) payload.riderName = riderName;
  if (payoutAddress && payoutAddress.trim()) payload.payoutAddress = payoutAddress.trim();
  const d = await req<{ policy: RawPolicy; rpcTrace: RpcEvent[] }>("POST", "/api/policies/buy", payload);
  return { policy: normPolicy(d.policy), trace: d.rpcTrace ?? [] };
}
export type ClaimResponse = {
  ok: true; policyId: string; claimTxHash: string; explorerUrl: string;
  amountCkb: number; payoutAddress: string; payoutLockHash: string; claimedAt: string;
};
export async function claimPolicy(id: string, payoutAddress?: string): Promise<ClaimResponse> {
  const body = payoutAddress && payoutAddress.trim() ? { payoutAddress: payoutAddress.trim() } : {};
  return req<ClaimResponse>("POST", "/api/policies/" + encodeURIComponent(id) + "/claim", body);
}
/** Judge test: asks the server to evaluate the already-raining refusal on a real archived monsoon reading. Expected answer: 409. */
export async function refusalDemo(zoneId: string): Promise<ApiError | null> {
  try { await req("POST", "/api/policies/buy", { zoneId, windowMode: "live_30m", refusalDemo: true }); return null; }
  catch (e) { if (e instanceof ApiError) return e; throw e; }
}
export async function resolvePolicy(id: string): Promise<{ policy: Policy; trace: RpcEvent[] }> {
  const d = await req<{ policy: RawPolicy; rpcTrace: RpcEvent[] }>("POST", "/api/policies/" + encodeURIComponent(id) + "/resolve", {});
  return { policy: normPolicy(d.policy), trace: d.rpcTrace ?? [] };
}

/* ---------- Verify bundle ---------- */
export type VerifyBundle = {
  policyId: string; status: PolicyStatus;
  serverChecks: { preimageMatchesPaymentHash: boolean | null; merkleProofValid: boolean; anchorOnChainMatchesRoot: boolean | null; oracleSignatureValid: boolean | null; fiberHubInvoiceStatus: string | null; fiberInsurerPaymentStatus: string | null };
  preimage?: string; paymentHash: string; hubInvoice: string | null; lockedAt: string | null; sourceUrl: string | null;
  leaf: string; proof: MerkleStep[]; root: string; leafScheme: string; nodeScheme: string;
  anchorTx: string; anchorExplorer: string; anchorOutputIndex: number; anchorLayout: string;
  attestation: Attestation | null; howToVerify: string[]; raw: unknown;
  payoutAddress?: string | null; payoutLockHash?: string | null; claimTxHash?: string | null; claimedAt?: string | null;
  reading?: WeatherReading | null;
};
export async function getVerify(id: string): Promise<VerifyBundle> {
  const d = await req<{ policyId: string; status: ServerStatus; checks: VerifyBundle["serverChecks"]; howToVerify: string[];
    inputs: { preimage: string | null; paymentHash: string; hubInvoice: string | null; lockedAt: string | null; sourceUrl: string | null; merkleLeaf: string; merkleProof: MerkleStep[]; merkleRoot: string; leafScheme: string; nodeScheme: string;
      anchor: { txHash: string; explorerUrl: string; outputIndex: number; cellDataHex: string | null; dataLayout: string }; attestation: Attestation | null;
      payoutAddress?: string | null; payoutLockHash?: string | null; claimTxHash?: string | null; claimedAt?: string | null; reading?: WeatherReading | null } }>("GET", "/api/verify/" + encodeURIComponent(id));
  const i = d.inputs;
  return {
    policyId: d.policyId, status: statusOf(d.status), serverChecks: d.checks, preimage: i.preimage ?? undefined, paymentHash: i.paymentHash,
    hubInvoice: i.hubInvoice ?? null, lockedAt: i.lockedAt ?? null, sourceUrl: i.sourceUrl ?? null,
    leaf: i.merkleLeaf, proof: i.merkleProof, root: i.merkleRoot, leafScheme: i.leafScheme, nodeScheme: i.nodeScheme,
    anchorTx: i.anchor.txHash, anchorExplorer: i.anchor.explorerUrl, anchorOutputIndex: i.anchor.outputIndex, anchorLayout: i.anchor.dataLayout,
    attestation: i.attestation, howToVerify: d.howToVerify ?? [], raw: d,
    payoutAddress: i.payoutAddress ?? null, payoutLockHash: i.payoutLockHash ?? null,
    claimTxHash: i.claimTxHash ?? null, claimedAt: i.claimedAt ?? null,
    reading: i.reading ?? null,
  };
}

/* ---------- Protocol stats ---------- */
export type ProtocolStats = {
  totalPolicies: number; livePolicies: number; replayPolicies: number;
  paidPolicies: number; cancelledPolicies: number; activePolicies: number;
  totalSettledCkb: number; l1ClaimsCount: number;
  p50SettleMs: number | null; p95SettleMs: number | null;
  channelCapacityCkb: number | null; hubLocalCkb: number | null; insurerLocalCkb: number | null;
  anchorSlotsUsed: number; anchorSlotsTotal: number;
};
export const getStats = () => req<ProtocolStats>("GET", "/api/stats");

/* ---------- Protocol inspector ---------- */
export async function getInspector(limit = 60): Promise<{ events: RpcEvent[]; total: number }> { return req("GET", "/api/protocol-inspector?limit=" + limit); }

/* ---------- PQC vault ---------- */
export type Sweep = { ok: boolean; txHash: string; explorerUrl: string; sphincsAddress: string; lockCodeHash: string; lockArgs: string; amountCkb: number; sphincsPubkeyFingerprint: string; algorithm: string; parameterSet: string; proofNote: string; channelCloseProof: { txHash: string; explorerUrl: string; note: string }; createdAt?: string };
export type VaultInfo = { address: string; lockCodeHash: string; lockHashType: string; lockArgs: string; sweeps: Sweep[]; channelCloseProof: { txHash: string; explorerUrl: string; note: string };
  capCkb?: number; sweptCkb?: number; remainingCkb?: number; reserveFloorCkb?: number; hotWalletCkb?: number | null };
export const getVault = () => req<VaultInfo>("GET", "/api/pqc-vault");
export const sweepToVault = (amountCkb: number, policyId?: string) => req<Sweep>("POST", "/api/pqc-vault/sweep", { amountCkb, policyId });
