import { blake2b } from "@noble/hashes/blake2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * Check #6 helpers: CKB L1 payout-claim transaction soundness.
 *
 * A committed transaction alone proves nothing about who was paid. These helpers recompute the
 * CKB lock-script hash (ckbhash of the molecule-encoded Script) of every output and require at
 * least one output locked to the policy's bound payoutLockHash with capacity >= 65 CKB.
 */

export const CLAIM_AMOUNT_SHANNONS = 6_500_000_000n; // 65 CKB

const clean = (h: string) => h.trim().toLowerCase().replace(/^0x/, "");

/** CKB's default hash: blake2b-256 with personalisation "ckb-default-hash". */
export function ckbBlake2b(bytes: Uint8Array): Uint8Array {
  return blake2b(bytes, { dkLen: 32, personalization: utf8ToBytes("ckb-default-hash") });
}

export type CkbScriptJson = { code_hash: string; hash_type: string; args: string };

const HASH_TYPES: Record<string, number> = { data: 0x00, type: 0x01, data1: 0x02, data2: 0x04 };

/** Molecule encoding of Script { code_hash: Byte32, hash_type: byte, args: Bytes } (a table). */
export function moleculeEncodeScript(s: CkbScriptJson): Uint8Array {
  const codeHash = hexToBytes(clean(s.code_hash));
  if (codeHash.length !== 32) throw new Error("code_hash must be 32 bytes");
  const ht = HASH_TYPES[s.hash_type] ?? (/^0x[0-9a-f]{2}$/i.test(s.hash_type) ? parseInt(s.hash_type, 16) : undefined);
  if (ht === undefined) throw new Error("unknown hash_type " + s.hash_type);
  const args = hexToBytes(clean(s.args || "0x"));
  const argsField = new Uint8Array(4 + args.length);
  new DataView(argsField.buffer).setUint32(0, args.length, true);
  argsField.set(args, 4);
  const header = 4 + 3 * 4;
  const total = header + codeHash.length + 1 + argsField.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, total, true);
  dv.setUint32(4, header, true);
  dv.setUint32(8, header + codeHash.length, true);
  dv.setUint32(12, header + codeHash.length + 1, true);
  out.set(codeHash, header);
  out[header + codeHash.length] = ht;
  out.set(argsField, header + codeHash.length + 1);
  return out;
}

export function scriptLockHash(s: CkbScriptJson): string {
  return "0x" + bytesToHex(ckbBlake2b(moleculeEncodeScript(s)));
}

export type ClaimTxOutput = { capacity: string; lock: CkbScriptJson };

export type ClaimTxCheck = {
  ok: boolean;
  reason: "ok" | "no-lock-hash" | "no-outputs" | "lock-mismatch" | "capacity-too-low";
  matchedIndex?: number;
  matchedCapacityShannons?: bigint;
  bestCapacityShannons?: bigint;
  outputLockHashes: string[];
};

/** Parse an RPC capacity ("0x..." hex shannons) or a decimal number/bigint. */
export function toShannons(v: string | number | bigint): bigint {
  if (typeof v === "bigint") return v;
  if (typeof v === "number") return BigInt(Math.trunc(v));
  return BigInt(v.trim());
}

/**
 * Pure Check #6 predicate over result.transaction.outputs.
 * Passes only if some output has lock hash == expectedLockHash AND capacity >= minCapacityShannons.
 */
export function verifyClaimTxOutputs(
  outputs: ClaimTxOutput[] | undefined | null,
  expectedLockHash: string | undefined | null,
  minCapacityShannons: bigint | string | number = CLAIM_AMOUNT_SHANNONS,
): ClaimTxCheck {
  const outputLockHashes: string[] = [];
  if (!expectedLockHash || !/^(0x)?[0-9a-f]{64}$/i.test(expectedLockHash.trim())) {
    return { ok: false, reason: "no-lock-hash", outputLockHashes };
  }
  if (!outputs || outputs.length === 0) return { ok: false, reason: "no-outputs", outputLockHashes };
  const want = "0x" + clean(expectedLockHash);
  const min = toShannons(minCapacityShannons);
  let sawLock = false;
  let best: bigint | undefined;
  for (let i = 0; i < outputs.length; i++) {
    const o = outputs[i];
    let lh: string;
    try { lh = scriptLockHash(o.lock); } catch { outputLockHashes.push("invalid"); continue; }
    outputLockHashes.push(lh);
    if (lh !== want) continue;
    sawLock = true;
    const cap = toShannons(o.capacity);
    if (best === undefined || cap > best) best = cap;
    if (cap >= min) return { ok: true, reason: "ok", matchedIndex: i, matchedCapacityShannons: cap, bestCapacityShannons: cap, outputLockHashes };
  }
  return { ok: false, reason: sawLock ? "capacity-too-low" : "lock-mismatch", bestCapacityShannons: best, outputLockHashes };
}
