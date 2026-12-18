import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes, concatBytes } from "@noble/hashes/utils.js";
import * as ed from "@noble/ed25519";
import type { MerkleStep } from "./api";
import type { TFn } from "./i18n";
import { fmtDateTime } from "./format";

export const clean = (h: string) => h.trim().toLowerCase().replace(/^0x/, "");
export const isHex = (h?: string | null) => !!h && /^(0x)?[0-9a-f]+$/i.test(h.trim()) && clean(h).length % 2 === 0;
const hb = (h: string) => hexToBytes(clean(h));

export type CheckResult = { ok: boolean; detail: string; computed?: string; block?: number; blockTimeMs?: number; retry?: boolean };

/** Check 1: the revealed preimage really unlocks the payout hold invoice. WebCrypto and noble must agree. */
export async function checkHashlock(t: TFn, preimage?: string, paymentHash?: string): Promise<CheckResult> {
  if (!isHex(preimage) || !isHex(paymentHash)) return { ok: false, detail: t("c1None") };
  const bytes = hb(preimage!);
  const web = bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
  const ref = bytesToHex(sha256(bytes));
  const ok = web === ref && web === clean(paymentHash!);
  return { ok, computed: "0x" + web, detail: ok ? t("c1Ok") : t("c1Bad") };
}

/** Check 2: leaf = sha256(0x00 || paymentHash), node = sha256(0x01 || left || right), folded to the committed root. */
export function checkMerkle(t: TFn, paymentHash: string, proof: MerkleStep[], root: string, leafFromServer?: string): CheckResult {
  if (!isHex(paymentHash) || !isHex(root)) return { ok: false, detail: t("c2None") };
  const leaf = sha256(concatBytes(new Uint8Array([0]), hb(paymentHash)));
  if (leafFromServer && clean(leafFromServer) !== bytesToHex(leaf)) return { ok: false, computed: "0x" + bytesToHex(leaf), detail: t("c2LeafBad") };
  let cur = leaf;
  for (const s of proof) cur = s.position === "left" ? sha256(concatBytes(new Uint8Array([1]), hb(s.hash), cur)) : sha256(concatBytes(new Uint8Array([1]), cur, hb(s.hash)));
  const got = bytesToHex(cur);
  const ok = got === clean(root);
  return { ok, computed: "0x" + got, detail: ok ? t("c2Ok", { n: proof.length }) : t("c2Bad") };
}

const rpc = async (url: string, method: string, params: unknown[]) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: 1, jsonrpc: "2.0", method, params }) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const j = await res.json();
  if (j?.error) throw new Error(j.error.message ?? "RPC error");
  return j.result;
};

/** Check 3: read the anchor cell live from public CKB testnet RPC.
 *  Layout: "PYG1" || epoch u64 BE || root (32) || oracle pubkey (32). The block must be older than the policy lock. */
export async function checkAnchor(t: TFn, o: { txHash: string; root: string; oraclePubkey?: string; outputIndex?: number; lockedAt?: string; rpcUrl?: string }): Promise<CheckResult & { oraclePubkey?: string }> {
  if (!isHex(o.txHash)) return { ok: false, detail: t("c3NoTx") };
  const url = o.rpcUrl || import.meta.env.VITE_CKB_RPC_URL || "https://testnet.ckb.dev/rpc";
  const idx = o.outputIndex ?? 0;
  try {
    const tx = await rpc(url, "get_transaction", [o.txHash]);
    const status: string | undefined = tx?.tx_status?.status;
    if (status !== "committed") return { ok: false, detail: t("c3NotCommitted", { s: status ?? "not found" }) };
    const block = tx.tx_status.block_number ? parseInt(tx.tx_status.block_number, 16) : undefined;
    const data: string | undefined = tx.transaction?.outputs_data?.[idx];
    if (!data) return { ok: false, block, detail: t("c3NoData", { i: idx }) };
    const b = hb(data);
    const magic = new TextDecoder().decode(b.slice(0, 4));
    const onChainRoot = bytesToHex(b.slice(12, 44));
    const pub = bytesToHex(b.slice(44, 76));
    const rootOk = b.length === 76 && magic === "PYG1" && onChainRoot === clean(o.root);
    const pubOk = !o.oraclePubkey || pub === clean(o.oraclePubkey);
    let ms: number | undefined;
    if (tx.tx_status.block_hash) {
      const hd = await rpc(url, "get_header", [tx.tx_status.block_hash]);
      if (hd?.timestamp) ms = parseInt(hd.timestamp, 16);
    }
    const ref = o.lockedAt ? Date.parse(o.lockedAt) : NaN;
    const timeOk = ms !== undefined && !isNaN(ref) && ms <= ref;
    const base = { block, blockTimeMs: ms, oraclePubkey: "0x" + pub, computed: "0x" + onChainRoot };
    if (!rootOk) return { ok: false, ...base, detail: t("c3RootBad") };
    if (!pubOk) return { ok: false, ...base, detail: t("c3PubBad") };
    if (ms === undefined) return { ok: false, ...base, detail: t("c3NoTime") };
    if (!timeOk) return { ok: false, ...base, detail: t("c3TimeBad", { when: fmtDateTime(ms) }) };
    return { ok: true, ...base, detail: t("c3Ok", { block: (block ?? 0).toLocaleString("en-US"), when: fmtDateTime(ms) }) };
  } catch (e) {
    return { ok: false, retry: true, detail: t("c3Rpc", { e: (e as Error).message }) };
  }
}

/** Check 4: Ed25519 signature over the exact UTF-8 attestation message, using the key committed in the anchor cell;
 *  the signed message must name this policy, its payment hash and the outcome. For PAYUNG-ATTEST-v2 the
 *  signed payoutLockHash must also equal the policy's bound payoutLockHash. */
export async function checkOracle(t: TFn, o: { message?: string; signature?: string; pubkey?: string; anchorPubkey?: string; policyId: string; paymentHash: string; outcome?: string; payoutLockHash?: string | null }): Promise<CheckResult> {
  if (!o.message || !isHex(o.signature) || !isHex(o.pubkey)) return { ok: false, detail: t("c4None") };
  if (o.anchorPubkey && clean(o.anchorPubkey) !== clean(o.pubkey!)) return { ok: false, detail: t("c4KeyDiff") };
  try {
    const sigOk = await ed.verifyAsync(hb(o.signature!), utf8ToBytes(o.message), hb(o.pubkey!));
    if (!sigOk) return { ok: false, detail: t("c4Bad") };
    const sep = o.message.indexOf("|");
    const version = sep > 0 ? o.message.slice(0, sep) : "";
    let body: { policyId?: string; paymentHash?: string; outcome?: string; rainfallMm?: number; payoutLockHash?: string } = {};
    try { body = JSON.parse(o.message.slice(sep + 1)); } catch { /* fall through */ }
    const named = body.policyId === o.policyId && !!body.paymentHash && clean(body.paymentHash) === clean(o.paymentHash) && (!o.outcome || body.outcome === o.outcome);
    if (!named) return { ok: false, detail: t("c4Msg") };
    // PAYUNG-ATTEST-v2 additionally binds the rider's payout lock hash into the signed message.
    if (version === "PAYUNG-ATTEST-v2") {
      if (!body.payoutLockHash || !o.payoutLockHash) return { ok: false, detail: t("c4LockMissing") };
      if (clean(body.payoutLockHash) !== clean(o.payoutLockHash)) return { ok: false, detail: t("c4LockDiff") };
      return { ok: true, detail: t("c4OkV2", { outcome: body.outcome ?? "", mm: body.rainfallMm ?? "—", lock: "0x" + clean(body.payoutLockHash).slice(0, 8) + "…" }) };
    }
    return { ok: true, detail: t("c4Ok", { outcome: body.outcome ?? "", mm: body.rainfallMm ?? "—" }) };
  } catch (e) { return { ok: false, detail: t("c4Err", { e: (e as Error).message }) }; }
}
