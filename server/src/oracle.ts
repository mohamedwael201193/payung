import fs from "node:fs";
import path from "node:path";
import * as ed from "@noble/ed25519";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, randomBytes, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { ccc } from "@ckb-ccc/core";
import { CONFIG, DATA_DIR, explorerTx } from "./env.ts";
import { db, kvGet, kvSet } from "./db.ts";
import { hotSigner, sendAndConfirm, getCommittedTx, txBlockInfo } from "./ckb.ts";
import type { AnchorInfo, MerkleProofStep, OracleAttestation, Outcome } from "../../shared/types.ts";

export const h = (b: Uint8Array) => "0x" + bytesToHex(b);
export const unh = (s: string) => hexToBytes(s.startsWith("0x") ? s.slice(2) : s);

// ---------- oracle key ----------
const KEY_FILE = path.join(DATA_DIR, "oracle-key.json");
function loadKey(): { sk: Uint8Array; pk: Uint8Array } {
  if (fs.existsSync(KEY_FILE)) {
    const j = JSON.parse(fs.readFileSync(KEY_FILE, "utf8"));
    return { sk: unh(j.secretKey), pk: unh(j.publicKey) };
  }
  const sk = ed.utils.randomSecretKey();
  const pk = ed.getPublicKey(sk);
  fs.writeFileSync(KEY_FILE, JSON.stringify({ algorithm: "Ed25519", secretKey: h(sk), publicKey: h(pk), createdAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
  return { sk, pk };
}
ed.hashes.sha512 = (await import("@noble/hashes/sha2.js")).sha512;
const KEY = loadKey();
export const ORACLE_PUBKEY = h(KEY.pk);

// ---------- Merkle ----------
export const LEAF_SCHEME = "leaf = sha256(0x00 || paymentHash)";
export const NODE_SCHEME = "node = sha256(0x01 || left || right)";
export const leafOf = (paymentHash: string) => sha256(concatBytes(new Uint8Array([0]), unh(paymentHash)));
const nodeOf = (l: Uint8Array, r: Uint8Array) => sha256(concatBytes(new Uint8Array([1]), l, r));

function levels(leaves: Uint8Array[]): Uint8Array[][] {
  const out = [leaves];
  while (out[out.length - 1].length > 1) {
    const cur = out[out.length - 1]; const next: Uint8Array[] = [];
    for (let i = 0; i < cur.length; i += 2) next.push(nodeOf(cur[i], cur[i + 1] ?? cur[i]));
    out.push(next);
  }
  return out;
}
export function merkleRoot(paymentHashes: string[]) { return h(levels(paymentHashes.map(leafOf)).at(-1)![0]); }
export function merkleProof(paymentHashes: string[], index: number): MerkleProofStep[] {
  const lv = levels(paymentHashes.map(leafOf)); const proof: MerkleProofStep[] = [];
  let i = index;
  for (let d = 0; d < lv.length - 1; d++) {
    const cur = lv[d]; const isRight = i % 2 === 1; const sib = isRight ? cur[i - 1] : (cur[i + 1] ?? cur[i]);
    proof.push({ position: isRight ? "left" : "right", hash: h(sib) });
    i = Math.floor(i / 2);
  }
  return proof;
}
export function verifyMerkle(paymentHash: string, proof: MerkleProofStep[], root: string): boolean {
  let cur = leafOf(paymentHash);
  for (const s of proof) cur = s.position === "left" ? nodeOf(unh(s.hash), cur) : nodeOf(cur, unh(s.hash));
  return h(cur) === root.toLowerCase();
}

// ---------- attestation ----------
// Canonical payload (re-verifiable in a browser with @noble/ed25519 against oraclePubkey):
//   v1 (no payoutLockHash): "PAYUNG-ATTEST-v1|" + JSON.stringify({policyId, zoneId, paymentHash, rainfallMm, thresholdMm, outcome, timestamp})
//   v2 (with payoutLockHash): "PAYUNG-ATTEST-v2|" + JSON.stringify({policyId, zoneId, paymentHash, rainfallMm, thresholdMm, outcome, timestamp, payoutLockHash})
//   (keys in exactly that order, no whitespace). signature = Ed25519(utf8(message)); both are returned verbatim in
//   attestation.message / attestation.signature, so clients verify the exact string that was signed.
export function attestationMessage(a: {
  policyId: string;
  zoneId: string;
  paymentHash: string;
  rainfallMm: number;
  thresholdMm: number;
  outcome: Outcome;
  timestamp: string;
  payoutLockHash?: string | null;
}) {
  if (a.payoutLockHash) {
    return "PAYUNG-ATTEST-v2|" + JSON.stringify({
      policyId: a.policyId,
      zoneId: a.zoneId,
      paymentHash: a.paymentHash,
      rainfallMm: a.rainfallMm,
      thresholdMm: a.thresholdMm,
      outcome: a.outcome,
      timestamp: a.timestamp,
      payoutLockHash: a.payoutLockHash,
    });
  }
  return "PAYUNG-ATTEST-v1|" + JSON.stringify({
    policyId: a.policyId,
    zoneId: a.zoneId,
    paymentHash: a.paymentHash,
    rainfallMm: a.rainfallMm,
    thresholdMm: a.thresholdMm,
    outcome: a.outcome,
    timestamp: a.timestamp,
  });
}
export async function signAttestation(a: Parameters<typeof attestationMessage>[0]): Promise<OracleAttestation> {
  const message = attestationMessage(a);
  const sig = await ed.signAsync(utf8ToBytes(message), KEY.sk);
  return { message, signature: h(sig), oraclePubkey: ORACLE_PUBKEY, algorithm: "Ed25519" };
}
export async function verifyAttestation(att: OracleAttestation) {
  try { return await ed.verifyAsync(unh(att.signature), utf8ToBytes(att.message), unh(att.oraclePubkey)); } catch { return false; }
}

// ---------- epochs / L1 anchor ----------
// Anchor cell data (output 0 of the anchor tx, 76 bytes, hex "0x..."):
//   bytes  0..3   ASCII "PYG1"
//   bytes  4..11  epochId, u64 big-endian
//   bytes 12..43  merkleRoot (32 bytes) over the 64 pre-committed payment hashes
//   bytes 44..75  oracle Ed25519 public key (32 bytes)
export const ANCHOR_LAYOUT = "\"PYG1\" (4 bytes) || epochId (u64 big-endian) || merkleRoot (32 bytes) || oracleEd25519Pubkey (32 bytes)";
export const ANCHOR_CELL_BYTES = 76;
export function encodeAnchorCell(epochId: number | bigint, rootHex: string, pubkeyHex: string): Uint8Array {
  const idBig = typeof epochId === "bigint" ? epochId : BigInt(epochId);
  if (idBig < 0n || idBig > 0xffff_ffff_ffff_ffffn) throw new Error("epochId out of u64 range");
  const rootBytes = unh(rootHex);
  const pubkeyBytes = unh(pubkeyHex);
  if (rootBytes.length !== 32) throw new Error("merkleRoot must be 32 bytes");
  if (pubkeyBytes.length !== 32) throw new Error("oraclePubkey must be 32 bytes");
  const e = new Uint8Array(8);
  new DataView(e.buffer).setBigUint64(0, idBig, false);
  return concatBytes(utf8ToBytes("PYG1"), e, rootBytes, pubkeyBytes);
}
export function decodeAnchorCell(bytes: Uint8Array): { epochId: number; epochIdBigInt: bigint; merkleRoot: string; oraclePubkey: string } {
  if (bytes.length !== ANCHOR_CELL_BYTES) throw new Error("Invalid PYG1 anchor cell length: expected 76 bytes, got " + bytes.length);
  const magic = new TextDecoder().decode(bytes.slice(0, 4));
  if (magic !== "PYG1") throw new Error("Invalid PYG1 magic: " + magic);
  const epochIdBigInt = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(4, false);
  return {
    epochId: Number(epochIdBigInt),
    epochIdBigInt,
    merkleRoot: h(bytes.slice(12, 44)),
    oraclePubkey: h(bytes.slice(44, 76)),
  };
}
export function anchorData(epochId: number, root: string): Uint8Array {
  return encodeAnchorCell(epochId, root, ORACLE_PUBKEY);
}

const blockCache = new Map<string, { time: string; number: number }>();
function cachedBlock(tx: string) {
  const hit = blockCache.get(tx); if (hit) return hit;
  const raw = kvGet("anchor_block:" + tx);
  if (raw) { try { const v = JSON.parse(raw); blockCache.set(tx, v); return v as { time: string; number: number }; } catch {} }
  return null;
}
/** Fetch + persist the anchor tx block time/number from CKB RPC. Safe to call repeatedly; never throws. */
export async function refreshAnchorBlock(tx: string | null | undefined) {
  if (!tx || cachedBlock(tx)) return;
  const b = await txBlockInfo(tx);
  if (b) { blockCache.set(tx, b); try { kvSet("anchor_block:" + tx, JSON.stringify(b)); } catch {} }
}
export function anchorBlockTime(tx: string | null | undefined): string | null { return tx ? cachedBlock(tx)?.time ?? null : null; }
export async function backfillAnchorBlocks() {
  const rows = db.prepare("SELECT anchor_tx_hash t FROM epochs WHERE confirmed = 1 AND anchor_tx_hash IS NOT NULL").all() as any[];
  for (const r of rows) await refreshAnchorBlock(r.t);
}

export function latestAnchor(): AnchorInfo | null {
  const r = db.prepare("SELECT * FROM epochs WHERE confirmed = 1 ORDER BY epoch_id DESC LIMIT 1").get() as any;
  if (!r) return null;
  const rem = Number((db.prepare("SELECT COUNT(*) c FROM slots WHERE epoch_id = ? AND policy_id IS NULL").get(r.epoch_id) as any).c);
  return { epochId: r.epoch_id, merkleRoot: r.merkle_root, oraclePubkey: r.oracle_pubkey, txHash: r.anchor_tx_hash, explorerUrl: explorerTx(r.anchor_tx_hash),
    confirmed: true, slotsTotal: CONFIG.epochSize, slotsRemaining: rem, createdAt: r.created_at,
    blockTimestamp: cachedBlock(r.anchor_tx_hash)?.time ?? null, blockNumber: cachedBlock(r.anchor_tx_hash)?.number ?? null, anchorDataLayout: ANCHOR_LAYOUT };
}
export function epochRow(epochId: number) { return db.prepare("SELECT * FROM epochs WHERE epoch_id = ?").get(epochId) as any; }
export function epochHashes(epochId: number): string[] {
  return (db.prepare("SELECT payment_hash FROM slots WHERE epoch_id = ? ORDER BY idx").all(epochId) as any[]).map((r) => r.payment_hash);
}

let anchoring: Promise<AnchorInfo> | null = null;
async function createEpoch(): Promise<AnchorInfo> {
  // reuse an epoch whose anchor tx failed earlier
  let row = db.prepare("SELECT * FROM epochs WHERE confirmed = 0 ORDER BY epoch_id DESC LIMIT 1").get() as any;
  if (!row) {
    const last = db.prepare("SELECT MAX(epoch_id) m FROM epochs").get() as any;
    const epochId = Number(last?.m ?? 0) + 1;
    const pre = Array.from({ length: CONFIG.epochSize }, () => randomBytes(32));
    const hashes = pre.map((p) => h(sha256(p)));
    const root = merkleRoot(hashes);
    db.exec("BEGIN");
    db.prepare("INSERT INTO epochs (epoch_id, merkle_root, oracle_pubkey, confirmed, created_at) VALUES (?,?,?,0,?)").run(epochId, root, ORACLE_PUBKEY, new Date().toISOString());
    const ins = db.prepare("INSERT INTO slots (epoch_id, idx, preimage, payment_hash) VALUES (?,?,?,?)");
    pre.forEach((p, i) => ins.run(epochId, i, h(p), hashes[i]));
    db.exec("COMMIT");
    row = epochRow(epochId);
  }
  const data = anchorData(row.epoch_id, row.merkle_root);
  const { script: lock } = await hotSigner.getRecommendedAddressObj();
  const { txHash } = await sendAndConfirm("ckb.anchor_oracle_epoch", async () => {
    const tx = ccc.Transaction.from({ outputs: [{ lock }], outputsData: [h(data)] });
    return tx;
  }, { epochId: row.epoch_id, merkleRoot: row.merkle_root, oraclePubkey: ORACLE_PUBKEY, dataLayout: ANCHOR_LAYOUT });
  db.prepare("UPDATE epochs SET anchor_tx_hash = ?, confirmed = 1 WHERE epoch_id = ?").run(txHash, row.epoch_id);
  await refreshAnchorBlock(txHash);
  return latestAnchor()!;
}
/** Ensure there is a confirmed anchored epoch with free slots; roll a new one in the background when running low. */
export async function ensureEpoch(minFree = 1): Promise<AnchorInfo> {
  const cur = latestAnchor();
  if (cur && cur.slotsRemaining >= minFree) {
    if (cur.slotsRemaining < 12 && !anchoring) anchoring = createEpoch().finally(() => { anchoring = null; });
    return cur;
  }
  anchoring ??= createEpoch().finally(() => { anchoring = null; });
  return anchoring;
}

/** Atomically claim the next unused slot from the latest anchored epoch. */
export function claimSlot(policyId: string) {
  const a = latestAnchor(); if (!a) throw new Error("NO_ANCHORED_EPOCH");
  const r = db.prepare("SELECT * FROM slots WHERE epoch_id = ? AND policy_id IS NULL ORDER BY idx LIMIT 1").get(a.epochId) as any;
  if (!r) throw new Error("EPOCH_EXHAUSTED");
  const u = db.prepare("UPDATE slots SET policy_id = ? WHERE epoch_id = ? AND idx = ? AND policy_id IS NULL").run(policyId, r.epoch_id, r.idx);
  if (u.changes !== 1) return claimSlot(policyId);
  return { epochId: r.epoch_id as number, idx: r.idx as number, paymentHash: r.payment_hash as string, anchor: a };
}
export function slotPreimage(epochId: number, idx: number): string {
  return (db.prepare("SELECT preimage FROM slots WHERE epoch_id = ? AND idx = ?").get(epochId, idx) as any).preimage;
}

/** Read the anchor cell back from CKB testnet. */
export async function readAnchorFromChain(txHash: string): Promise<{ cellDataHex: string | null; root: string | null; epochId: number | null; pubkey: string | null }> {
  const r = await getCommittedTx(txHash);
  if (!r) return { cellDataHex: null, root: null, epochId: null, pubkey: null };
  const dataHex: string = r.transaction.outputsData[0];
  try {
    const decoded = decodeAnchorCell(unh(dataHex));
    return { cellDataHex: dataHex, epochId: decoded.epochId, root: decoded.merkleRoot, pubkey: decoded.oraclePubkey };
  } catch {
    return { cellDataHex: dataHex, root: null, epochId: null, pubkey: null };
  }
}
