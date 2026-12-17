import fs from "node:fs";
import path from "node:path";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, utf8ToBytes, randomBytes, bytesToHex } from "@noble/hashes/utils.js";
import { ccc } from "@ckb-ccc/core";
import { CONFIG, DATA_DIR, explorerTx } from "./env.ts";
import { db } from "./db.ts";
import { client, sendAndConfirm, hotWalletCkb } from "./ckb.ts";
import { h, unh } from "./oracle.ts";
import { ApiError } from "./policies.ts";
import type { PqcSweepRequest, PqcSweepResponse } from "../../shared/types.ts";

// nervosnetwork/quantum-resistant-lock-script (c-sphincs-all-in-one-lock), deployed on CKB testnet.
// Verified on chain: Fiber close tx 0x39a988e9… pays an output with exactly this code_hash + data2.
export const SPHINCS_CODE_HASH = "0x147ecbb5c5127d982ee1362d2c2bb4267803da2eb006d150e88af6caaa0a7eaf";
// Script args = blake2b-256(personal "ckb-sphincs+-sct", 5-byte param prefix || public key). Prefix for sphincs-sha2-128s:
const ARGS_PREFIX_SHA2_128S = new Uint8Array([0x80, 0x01, 0x01, 0x01, 0x62]);

const FILE = path.join(DATA_DIR, "sphincs-vault.json");
function loadVault() {
  if (fs.existsSync(FILE)) {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return { pk: unh(j.publicKey), sk: unh(j.secretKey) };
  }
  const kp = slh_dsa_sha2_128s.keygen(randomBytes(48));
  // prove the key works before we lock money to it
  const msg = utf8ToBytes("payung-sphincs-selftest");
  if (!slh_dsa_sha2_128s.verify(slh_dsa_sha2_128s.sign(msg, kp.secretKey), msg, kp.publicKey)) throw new Error("SPHINCS+ self-test failed");
  fs.writeFileSync(FILE, JSON.stringify({ algorithm: "SLH-DSA-SHA2-128s (FIPS 205)", publicKey: h(kp.publicKey), secretKey: h(kp.secretKey), createdAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
  return { pk: kp.publicKey, sk: kp.secretKey };
}
const V = loadVault();
export const SPHINCS_ARGS = h(blake2b(concatBytes(ARGS_PREFIX_SHA2_128S, V.pk), { dkLen: 32, personalization: utf8ToBytes("ckb-sphincs+-sct") }));
export const SPHINCS_LOCK = ccc.Script.from({ codeHash: SPHINCS_CODE_HASH, hashType: "data2", args: SPHINCS_ARGS });
export const SPHINCS_ADDRESS = ccc.Address.fromScript(SPHINCS_LOCK, client).toString();
export const SPHINCS_FINGERPRINT = "0x" + bytesToHex(sha256(V.pk)).slice(0, 16);

export const CLOSE_PROOF = {
  txHash: CONFIG.pqcCloseProofTx,
  explorerUrl: explorerTx(CONFIG.pqcCloseProofTx),
  note: "Earlier live test: a Fiber channel cooperative close (shutdown_channel with close_script) paid ~200 testnet CKB straight into a SPHINCS+ lock output. That test used placeholder args, so those coins are unspendable; this vault uses args derived from a real SLH-DSA key.",
};

const MIN_CELL_CKB = 73; // 8 capacity + 32 code_hash + 1 hash_type + 32 args
const MAX_SWEEP_CKB = 300;
export const VAULT_CAP_CKB = 500; // TOTAL across all sweeps
export const HOT_WALLET_RESERVE_CKB = 2000; // hot wallet must keep this much after a sweep (it also pays oracle anchors)
const EST_FEE_CKB = 0.01;
export const VAULT_DESCRIPTION = "Optional CKB Testnet L1 sweep into a real NIST SLH-DSA-SHA2-128s (SPHINCS+) post-quantum lock cell, plus verified Fiber channel-close proof";
let lastSweepAt = 0; // global guard: one sweep per minute across all callers
let sweeping = false;

export function sweptTotalCkb() { return Number((db.prepare("SELECT COALESCE(SUM(amount_ckb),0) s FROM pqc_sweeps").get() as any).s); }

export async function sweepToVault(req: PqcSweepRequest = {}): Promise<PqcSweepResponse> {
  if (sweeping || Date.now() - lastSweepAt < 60_000) throw new ApiError(429, { error: "RATE_LIMITED", message: "One vault sweep per minute on the shared demo wallet." });
  const requested = Math.max(MIN_CELL_CKB, Math.min(MAX_SWEEP_CKB, Number(req.amountCkb ?? 100) || 100));
  const remaining = VAULT_CAP_CKB - sweptTotalCkb();
  if (remaining < MIN_CELL_CKB) throw new ApiError(409, { error: "VAULT_CAP_REACHED", message: "The demo vault cap of " + VAULT_CAP_CKB + " CKB has been reached.", capCkb: VAULT_CAP_CKB, sweptCkb: sweptTotalCkb(), remainingCkb: Math.max(0, remaining) });
  const amountCkb = Math.min(requested, Math.floor(remaining));
  sweeping = true;
  try {
    const bal = await hotWalletCkb();
    if (bal === null || bal - amountCkb - EST_FEE_CKB < HOT_WALLET_RESERVE_CKB)
      throw new ApiError(409, { error: "HOT_WALLET_RESERVE", message: "The hub hot wallet must keep at least " + HOT_WALLET_RESERVE_CKB + " CKB in reserve for oracle anchors; sweep refused.", reserveFloorCkb: HOT_WALLET_RESERVE_CKB, hotWalletCkb: bal });
    lastSweepAt = Date.now();
    const { txHash } = await sendAndConfirm("ckb.pqc_vault_sweep", async () =>
      ccc.Transaction.from({ outputs: [{ lock: SPHINCS_LOCK, capacity: ccc.fixedPointFrom(amountCkb) }], outputsData: ["0x"] }),
      { to: SPHINCS_ADDRESS, amountCkb, policyId: req.policyId ?? null });
    const res: PqcSweepResponse = {
      ok: true, txHash, explorerUrl: explorerTx(txHash), sphincsAddress: SPHINCS_ADDRESS, lockCodeHash: SPHINCS_CODE_HASH, lockHashType: "data2",
      lockArgs: SPHINCS_ARGS, amountCkb, sphincsPubkeyFingerprint: SPHINCS_FINGERPRINT, algorithm: "NIST SLH-DSA (SPHINCS+)", parameterSet: "SLH-DSA-SHA2-128s",
      proofNote: "A real CKB testnet L1 transaction moved " + amountCkb + " CKB from the hub's hot secp256k1 wallet into a cell locked by the SPHINCS+ (FIPS 205) lock script. The lock args are blake2b-256('ckb-sphincs+-sct', 0x8001010162 || SLH-DSA public key), so only a SLH-DSA-SHA2-128s signature from our vault key can spend it. Fiber channel signatures themselves remain secp256k1; this is an optional L1 demonstration.",
      channelCloseProof: CLOSE_PROOF,
    };
    db.prepare("INSERT INTO pqc_sweeps (tx_hash, created_at, amount_ckb, data) VALUES (?,?,?,?)").run(txHash, new Date().toISOString(), amountCkb, JSON.stringify(res));
    return res;
  } finally { sweeping = false; }
}
export function listSweeps() {
  return (db.prepare("SELECT data FROM pqc_sweeps ORDER BY created_at DESC LIMIT 20").all() as any[]).map((r) => JSON.parse(r.data));
}
