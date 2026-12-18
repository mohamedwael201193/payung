// Payung shared REST API contract (server <-> client).
// All CKB amounts are decimal CKB numbers unless the field name ends in "Shannons" (hex string).

export type WindowMode = "live_30m" | "demo_60s" | "replay_monsoon" | "replay_dry";
export type PolicyStatus = "ACTIVE" | "PAID" | "CANCELLED" | "VOID";
export type Outcome = "RAIN" | "DRY";
export type FiberNodeRole = "hub" | "insurer";

export interface MerkleProofStep {
  /** Position of the sibling hash relative to the running hash. */
  position: "left" | "right";
  hash: string; // 0x-prefixed 32-byte hex
}

export interface ReplayInfo {
  kind: "monsoon" | "dry";
  date: string; // YYYY-MM-DD (Asia/Jakarta)
  hourLocal: string; // ISO-like local hour, e.g. "2020-01-01T04:00" (Asia/Jakarta, WIB)
  rainfallMm: number; // real Open-Meteo Archive hourly precipitation at the zone grid point
  sourceUrl: string;
}

export interface WeatherReading {
  zoneId: string;
  rainfallMm: number; // mm over the measured hour
  thresholdMm: number;
  source: "open-meteo-forecast" | "open-meteo-archive";
  isReplay: boolean;
  observedAt: string; // ISO time of the reading
  fetchedAt: string;
  sourceUrl: string;
  replay?: ReplayInfo;
  stale?: boolean;
}

export interface ZoneHourly { time: string; precipitationMm: number; probability: number | null; }

export interface Zone {
  id: string;
  name: string;
  city: string;
  lat: number;
  lon: number;
  current: {
    rainLastHourMm: number; // sum of the last four 15-minute Open-Meteo values
    precip15m: { time: string; mm: number }[];
    temperatureC: number | null;
    weatherCode: number | null;
    observedAt: string;
  } | null;
  forecast: ZoneHourly[]; // next hours
  raining: boolean; // rainLastHourMm >= thresholdMm
  /** Dynamic premium (CKB) for this zone: clamp(round(payout * P(rain) * 1.15), 5, 28); 7 when probability unknown. */
  premiumCkb: number;
  /** Max precipitation probability (%) over the next hour, or null if unavailable. */
  rainProbPct: number | null;
  /** Rain (mm) accumulated inside the live window so far, when known. */
  windowRainMm?: number;
  salesOpen: boolean;
  source: "open-meteo-forecast";
  fetchedAt: string | null;
  stale: boolean;
}

export interface ZonesResponse {
  zones: Zone[];
  thresholdMm: number;
  premiumCkb: number;
  payoutCkb: number;
  refusalDemo: {
    description: string;
    request: { method: "POST"; path: "/api/policies/buy"; body: BuyPolicyRequest };
    replay: ReplayInfo | null;
  };
}

export interface OracleAttestation {
  message: string; // exact UTF-8 string that was signed
  signature: string; // 0x hex, 64 bytes
  oraclePubkey: string; // 0x hex, 32 bytes
  algorithm: "Ed25519";
}

export interface Policy {
  id: string;
  zoneId: string;
  zoneName: string;
  riderName: string;
  windowMode: WindowMode;
  status: PolicyStatus;
  premiumCkb: number; // premium actually charged
  payoutCkb: number;
  thresholdMm: number;
  createdAt: string;
  windowStart: string;
  windowEnd: string;
  // oracle commitment
  epochId: number;
  slotIndex: number;
  paymentHash: string;
  merkleRoot: string;
  anchorTxHash: string;
  anchorBlockTime?: string | null; // ISO time of the L1 block containing the anchor tx
  // fiber
  hubInvoice: string;
  premiumPaymentHash: string | null;
  lockedAt: string | null;
  lockLatencyMs: number | null;
  // resolution
  resolvedAt: string | null;
  outcome: Outcome | null;
  reading: WeatherReading | null;
  settledInMs: number | null;
  preimage: string | null; // revealed only after resolution
  attestation: OracleAttestation | null;
  isReplay: boolean;
  pinned: boolean;
  note?: string;
  payoutAddress?: string | null;
  payoutLockHash?: string | null;
  claimTxHash?: string | null;
  claimedAt?: string | null;
}

export interface RpcEvent {
  id: number;
  ts: string;
  node: FiberNodeRole | "ckb-l1" | "open-meteo";
  method: string;
  durationMs: number;
  ok: boolean;
  request: unknown;
  response: unknown;
  error?: string;
}

export interface AnchorInfo {
  epochId: number;
  merkleRoot: string;
  oraclePubkey: string;
  txHash: string;
  explorerUrl: string;
  confirmed: boolean;
  slotsTotal: number;
  slotsRemaining: number;
  createdAt: string;
  /** ISO time of the CKB block that contains the anchor tx (from get_header), null if unknown. */
  blockTimestamp: string | null;
  blockNumber: number | null;
  /** Byte layout of output 0 cell data, so clients can parse the live cell from CKB RPC. */
  anchorDataLayout: string;
}

export interface LiquidityInfo {
  hubLocalCkb: number | null;
  insurerLocalCkb: number | null;
  floorCkb: number;
  rebalances: number;
  lastRebalanceAt: string | null;
}

export interface HealthResponse {
  ok: boolean;
  time: string;
  network: "ckb-testnet";
  fnnVersion: string | null;
  hub: { pubkey: string | null; peers: number | null; rpcOk: boolean };
  insurer: { pubkey: string | null; peers: number | null; rpcOk: boolean };
  channelId: string | null;
  fundingTxHash: string | null;
  fundingExplorerUrl: string | null;
  channel: { state: string; capacityCkb: number; insurerLocalCkb: number; hubLocalCkb: number; pendingTlcs: number } | null;
  latestAnchor: AnchorInfo | null;
  anchorBlockTime?: string | null;
  liquidity: LiquidityInfo;
  pqcVault: { address: string; lockCodeHash: string; lockArgs: string } | null;
  pqcChannelCloseProof: { txHash: string; explorerUrl: string; note: string };
  policies: { total: number; active: number; paid: number; cancelled: number };
}

export interface BuyPolicyRequest {
  zoneId: string;
  riderName?: string;
  windowMode: WindowMode;
  /** Optional CKB testnet (ckt1...) address bound at lock time for PAYUNG-ATTEST-v2 & L1 payout claim. */
  payoutAddress?: string;
  /** Judge test trigger: evaluate the already-raining refusal against the real historical monsoon reading. */
  refusalDemo?: boolean;
}

export interface BuyPolicyResponse { policy: Policy; rpcTrace: RpcEvent[]; }

export type ApiErrorCode = "ZONE_ALREADY_RAINING" | "RATE_LIMITED" | "VAULT_CAP_REACHED" | "HOT_WALLET_RESERVE" | "SALES_CLOSED" | "POOL_AT_CAPACITY" | "POOL_LIQUIDITY_LOW" | "WEATHER_UNAVAILABLE" | "UNKNOWN_ZONE" | "BAD_WINDOW_MODE" | "POLICY_NOT_FOUND" | "WINDOW_OPEN" | "INVALID_PAYOUT_ADDRESS" | "PAYOUT_ADDRESS_REQUIRED" | "POLICY_NOT_PAID" | "ALREADY_CLAIMED" | "CLAIM_RATE_LIMITED" | "DAILY_REPLAY_CLAIM_CAP" | "RESERVE_FLOOR_REACHED" | "INTERNAL" | string;
export interface ApiErrorBody { error: ApiErrorCode; message: string; [k: string]: unknown; }

export interface PqcVaultResponse {
  address: string; lockCodeHash: string; lockHashType: "data2"; lockArgs: string;
  sweeps: PqcSweepResponse[];
  channelCloseProof: { txHash: string; explorerUrl: string; note: string };
  capCkb: number; sweptCkb: number; remainingCkb: number; reserveFloorCkb: number; hotWalletCkb: number | null;
  description: string;
}

export interface ZoneAlreadyRainingError {
  error: "ZONE_ALREADY_RAINING";
  zoneId: string;
  rainfallMm: number;
  thresholdMm: number;
  isReplay: boolean;
  reading: WeatherReading;
  message: string;
}

export interface ResolvePolicyResponse { policy: Policy; settledInMs: number | null; rpcTrace: RpcEvent[]; }

export interface VerifyResponse {
  policyId: string;
  status: PolicyStatus;
  checks: {
    preimageMatchesPaymentHash: boolean | null;
    merkleProofValid: boolean;
    anchorOnChainMatchesRoot: boolean | null;
    oracleSignatureValid: boolean | null;
    fiberHubInvoiceStatus: string | null;
    fiberInsurerPaymentStatus: string | null;
  };
  inputs: {
    preimage: string | null;
    paymentHash: string;
    hubInvoice: string | null;
    lockedAt: string | null;
    sourceUrl: string | null;
    merkleLeaf: string;
    merkleProof: MerkleProofStep[];
    merkleRoot: string;
    leafScheme: string;
    nodeScheme: string;
    anchor: { txHash: string; explorerUrl: string; outputIndex: number; cellDataHex: string | null; dataLayout: string };
    attestation: OracleAttestation | null;
    payoutAddress?: string | null;
    payoutLockHash?: string | null;
    claimTxHash?: string | null;
    claimedAt?: string | null;
    reading?: WeatherReading | null;
  };
  howToVerify: string[];
}

export interface ClaimPolicyRequest {
  payoutAddress?: string;
}

export interface ClaimPolicyResponse {
  ok: true;
  policyId: string;
  claimTxHash: string;
  explorerUrl: string;
  amountCkb: number;
  payoutAddress: string;
  payoutLockHash: string;
  claimedAt: string;
}

export interface StatsResponse {
  totalPolicies: number;
  livePolicies: number;
  replayPolicies: number;
  paidPolicies: number;
  cancelledPolicies: number;
  activePolicies: number;
  totalSettledCkb: number;
  l1ClaimsCount: number;
  p50SettleMs: number | null;
  p95SettleMs: number | null;
  channelCapacityCkb: number | null;
  hubLocalCkb: number | null;
  insurerLocalCkb: number | null;
  anchorSlotsUsed: number;
  anchorSlotsTotal: number;
}

export interface ProtocolInspectorResponse { events: RpcEvent[]; total: number; }

export interface PqcSweepRequest { amountCkb?: number; policyId?: string; }

export interface PqcSweepResponse {
  ok: boolean;
  txHash: string;
  explorerUrl: string;
  sphincsAddress: string;
  lockCodeHash: string;
  lockHashType: "data2";
  lockArgs: string;
  amountCkb: number;
  sphincsPubkeyFingerprint: string;
  algorithm: "NIST SLH-DSA (SPHINCS+)";
  parameterSet: "SLH-DSA-SHA2-128s";
  proofNote: string;
  channelCloseProof: { txHash: string; explorerUrl: string; note: string };
}
