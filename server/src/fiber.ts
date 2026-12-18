import { CONFIG } from "./env.ts";
import { db } from "./db.ts";
import type { FiberNodeRole, RpcEvent } from "../../shared/types.ts";

const RING = 500;
const ring: RpcEvent[] = [];
let totalEvents = 0;
{
  const rows = db.prepare("SELECT * FROM rpc_events ORDER BY id DESC LIMIT ?").all(RING) as any[];
  for (const r of rows.reverse()) ring.push(rowToEvent(r));
  totalEvents = Number((db.prepare("SELECT COUNT(*) c FROM rpc_events").get() as any).c);
}
function rowToEvent(r: any): RpcEvent {
  return { id: r.id, ts: r.ts, node: r.node, method: r.method, durationMs: r.duration_ms, ok: !!r.ok,
    request: r.request ? JSON.parse(r.request) : null, response: r.response ? JSON.parse(r.response) : null,
    ...(r.error ? { error: r.error } : {}) };
}

const SECRET_KEYS = /secret|private|password|seed|mnemonic/i;
function sanitize(v: any, depth = 0): any {
  if (v === null || v === undefined) return v;
  if (typeof v === "string") return v.length > 400 ? v.slice(0, 200) + "…(" + v.length + " chars)…" + v.slice(-40) : v;
  if (typeof v !== "object") return v;
  if (depth > 6) return "…";
  if (Array.isArray(v)) return v.slice(0, 30).map((x) => sanitize(x, depth + 1));
  const o: any = {};
  for (const [k, val] of Object.entries(v)) o[k] = SECRET_KEYS.test(k) ? "[redacted]" : sanitize(val, depth + 1);
  return o;
}

const insertEvt = db.prepare("INSERT INTO rpc_events (ts,node,method,duration_ms,ok,request,response,error) VALUES (?,?,?,?,?,?,?,?)");
export function recordEvent(e: Omit<RpcEvent, "id">, trace?: RpcEvent[]): RpcEvent {
  const req = sanitize(e.request), res = sanitize(e.response);
  const info = insertEvt.run(e.ts, e.node, e.method, e.durationMs, e.ok ? 1 : 0, JSON.stringify(req ?? null), JSON.stringify(res ?? null), e.error ?? null);
  const evt: RpcEvent = { ...e, id: Number(info.lastInsertRowid), request: req, response: res };
  ring.push(evt); if (ring.length > RING) ring.shift();
  totalEvents++;
  trace?.push(evt);
  return evt;
}
export function getEvents(limit = 200) { return { events: ring.slice(-limit).reverse(), total: totalEvents }; }

export class FiberRpcError extends Error {
  constructor(public node: FiberNodeRole, public method: string, public rpcError: any) {
    super(node + "." + method + " failed: " + (rpcError?.message ?? JSON.stringify(rpcError)));
  }
}

let rpcId = 1;
export async function rpc<T = any>(node: FiberNodeRole, method: string, params: any = {}, trace?: RpcEvent[], opts: { quiet?: boolean } = {}): Promise<T> {
  const url = node === "hub" ? CONFIG.hubRpc : CONFIG.insurerRpc;
  const started = performance.now();
  const ts = new Date().toISOString();
  let res: any, err: string | undefined;
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params: [params] }), signal: AbortSignal.timeout(30_000) });
    const j: any = await r.json();
    if (j.error) { err = j.error.message ?? JSON.stringify(j.error); res = j.error; throw new FiberRpcError(node, method, j.error); }
    res = j.result;
    return res as T;
  } catch (e: any) {
    err = err ?? String(e?.message ?? e);
    throw e instanceof FiberRpcError ? e : new FiberRpcError(node, method, { message: err });
  } finally {
    const durationMs = Math.round((performance.now() - started) * 100) / 100;
    if (!opts.quiet) recordEvent({ ts, node, method, durationMs, ok: !err, request: params, response: err ? { error: err } : res, ...(err ? { error: err } : {}) }, trace);
  }
}

// ---- typed wrappers ----
export const fiber = {
  nodeInfo: (n: FiberNodeRole, t?: RpcEvent[], quiet = false) => rpc<any>(n, "node_info", {}, t, { quiet }),
  listPeers: (n: FiberNodeRole, t?: RpcEvent[], quiet = false) => rpc<any>(n, "list_peers", {}, t, { quiet }),
  listChannels: (n: FiberNodeRole, params: any = {}, t?: RpcEvent[], quiet = false) => rpc<{ channels: any[] }>(n, "list_channels", params, t, { quiet }),
  openChannel: (n: FiberNodeRole, params: { pubkey: string; funding_amount: string; public?: boolean }, t?: RpcEvent[]) => rpc<any>(n, "open_channel", params, t),
  newInvoice: (n: FiberNodeRole, params: { amount: string; currency?: string; description?: string; payment_hash?: string; payment_preimage?: string; hash_algorithm?: "sha256" | "ckb_hash"; expiry?: string; final_expiry_delta?: string }, t?: RpcEvent[]) =>
    rpc<{ invoice_address: string; invoice: any }>(n, "new_invoice", { currency: "Fibt", ...params }, t),
  sendPayment: (n: FiberNodeRole, params: { invoice: string; timeout?: string; max_fee_amount?: string }, t?: RpcEvent[]) => rpc<any>(n, "send_payment", params, t),
  getPayment: (n: FiberNodeRole, payment_hash: string, t?: RpcEvent[], quiet = false) => rpc<any>(n, "get_payment", { payment_hash }, t, { quiet }),
  getInvoice: (n: FiberNodeRole, payment_hash: string, t?: RpcEvent[], quiet = false) => rpc<any>(n, "get_invoice", { payment_hash }, t, { quiet }),
  settleInvoice: (n: FiberNodeRole, payment_hash: string, payment_preimage: string, t?: RpcEvent[]) => rpc<any>(n, "settle_invoice", { payment_hash, payment_preimage }, t),
  cancelInvoice: (n: FiberNodeRole, payment_hash: string, t?: RpcEvent[]) => rpc<any>(n, "cancel_invoice", { payment_hash }, t),
  shutdownChannel: (n: FiberNodeRole, params: { channel_id: string; close_script?: any; fee_rate?: string; force?: boolean }, t?: RpcEvent[]) => rpc<any>(n, "shutdown_channel", params, t),
};

/** Poll fn until pred(result) is true; records only the first and final poll in the trace. */
export async function pollUntil<T>(fn: (quiet: boolean) => Promise<T>, pred: (r: T) => boolean, timeoutMs: number, intervalMs = 150): Promise<{ result: T; ok: boolean; elapsedMs: number }> {
  const t0 = performance.now();
  let r = await fn(true);
  while (!pred(r) && performance.now() - t0 < timeoutMs) {
    await new Promise((res) => setTimeout(res, intervalMs));
    r = await fn(true);
  }
  return { result: r, ok: pred(r), elapsedMs: performance.now() - t0 };
}

const pubkeyCache: Partial<Record<FiberNodeRole, string>> = {};
export async function getNodePubkey(role: FiberNodeRole): Promise<string> {
  const configured = role === "hub" ? CONFIG.hubPubkey : CONFIG.insurerPubkey;
  if (configured) return configured;
  if (pubkeyCache[role]) return pubkeyCache[role]!;
  const info = await fiber.nodeInfo(role, undefined, true);
  if (!info?.pubkey) throw new Error("Unable to discover Fiber pubkey for " + role);
  pubkeyCache[role] = info.pubkey;
  return info.pubkey;
}

/** The Insurer→Hub payout channel: the ChannelReady channel where the insurer has the most local balance. */
export async function payoutChannel(quiet = true) {
  const hubPubkey = await getNodePubkey("hub");
  const { channels } = await fiber.listChannels("insurer", { pubkey: hubPubkey }, undefined, quiet);
  const ready = channels.filter((c) => c.state?.state_name === "ChannelReady");
  ready.sort((a, b) => (BigInt(b.local_balance) > BigInt(a.local_balance) ? 1 : -1));
  return ready[0] ?? null;
}

// ---- Bech32m Fiber invoice validation (fibt1... for CKB testnet) ----
const BECH32_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32M_CONST = 0x2bc830a3;

function bech32Polymod(values: number[]): number {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i];
  }
  return chk;
}

function bech32HrpExpand(hrp: string): number[] {
  const ret: number[] = [];
  for (let i = 0; i < hrp.length; i++) ret.push(hrp.charCodeAt(i) >>> 5);
  ret.push(0);
  for (let i = 0; i < hrp.length; i++) ret.push(hrp.charCodeAt(i) & 31);
  return ret;
}

/** Encode a Bech32m string from HRP and 5-bit data words (useful for constructing canonical test vectors). */
export function encodeBech32m(hrp: string, data: number[]): string {
  const values = [...bech32HrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0];
  const mod = bech32Polymod(values) ^ BECH32M_CONST;
  const checksum: number[] = [];
  for (let i = 0; i < 6; i++) checksum.push((mod >>> (5 * (5 - i))) & 31);
  return hrp + "1" + [...data, ...checksum].map((d) => BECH32_CHARSET[d]).join("");
}

/** Parse and validate a Fiber Network testnet invoice (fibt<amount?>1<data><6-char bech32m checksum>). */
export function parseFiberInvoice(invoice: string): { hrp: string; currency: string; amountRaw: string | null; dataWords: number[] } {
  if (typeof invoice !== "string" || invoice.length < 12 || invoice.length > 2048) {
    throw new Error("Invalid Fiber invoice length");
  }
  const hasLower = /[a-z]/.test(invoice);
  const hasUpper = /[A-Z]/.test(invoice);
  if (hasLower && hasUpper) throw new Error("Mixed case in Bech32m invoice");
  const lower = invoice.toLowerCase();
  const sep = lower.lastIndexOf("1");
  if (sep < 4 || sep + 7 > lower.length) throw new Error("Missing or misplaced Bech32m separator");
  const hrp = lower.slice(0, sep);
  const match = /^(fibt|fibb|fibd)(\d+)?$/.exec(hrp);
  if (!match) throw new Error("Unsupported Fiber invoice HRP: " + hrp);
  if (match[1] !== "fibt") throw new Error("Only CKB testnet Fiber invoices (fibt) are accepted");
  const dataPart = lower.slice(sep + 1);
  const words: number[] = [];
  for (const ch of dataPart) {
    const idx = BECH32_CHARSET.indexOf(ch);
    if (idx === -1) throw new Error("Invalid Bech32m character: " + ch);
    words.push(idx);
  }
  if (bech32Polymod([...bech32HrpExpand(hrp), ...words]) !== BECH32M_CONST) {
    throw new Error("Invalid Bech32m checksum");
  }
  return { hrp, currency: match[1], amountRaw: match[2] ?? null, dataWords: words.slice(0, -6) };
}
