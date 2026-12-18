import { ccc } from "@ckb-ccc/core";
import { CONFIG, env } from "./env.ts";
import { recordEvent } from "./fiber.ts";

export const client = new ccc.ClientPublicTestnet({ url: CONFIG.ckbRpc });
const TEST_FALLBACK_KEY = "0x" + "11".repeat(32);
const IS_TEST = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
/** Hub hot wallet (secp256k1) — funds oracle anchors, L1 payout claims, and PQC vault sweeps. */
export const hotSigner = new ccc.SignerCkbPrivateKey(
  client,
  IS_TEST ? env("CKB_PRIVATE_KEY", TEST_FALLBACK_KEY) : env("CKB_PRIVATE_KEY"),
);

/** Validate a CKB testnet address (must be valid bech32m with ckt1 prefix) and return its canonical form and lock script. */
export async function validateTestnetAddress(address: string): Promise<{ address: string; lockHash: string; lockScript: ccc.Script }> {
  if (typeof address !== "string") throw new Error("Address must be a string");
  const trimmed = address.trim();
  if (!trimmed.startsWith("ckt1")) throw new Error("Address must be a CKB testnet address starting with ckt1");
  const parsed = await ccc.Address.fromString(trimmed, client);
  if (parsed.prefix !== "ckt") throw new Error("Address prefix must be ckt");
  return { address: parsed.toString(), lockHash: parsed.script.hash(), lockScript: parsed.script };
}

/** Broadcast and confirm a real L1 payout claim from the hot wallet to a validated CKB testnet address. */
export async function sendPayoutClaim(toAddress: string, amountCkb: number, policyId: string): Promise<{ txHash: string; feeCkb: number }> {
  const { address, lockScript } = await validateTestnetAddress(toAddress);
  const shannons = Number.isInteger(amountCkb) ? BigInt(amountCkb) * 100_000_000n : BigInt(Math.round(amountCkb * 1e8));
  return sendAndConfirm(
    "ckb.policy_payout_claim",
    async () => ccc.Transaction.from({ outputs: [{ lock: lockScript, capacity: shannons }], outputsData: ["0x"] }),
    { to: address, amountCkb, policyId },
  );
}

let chain: Promise<unknown> = Promise.resolve();
/** Serialise L1 sends from the hot wallet so two txs never pick the same input cells. */
export function withL1Lock<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => undefined);
  return p;
}

export async function sendAndConfirm(label: string, build: () => Promise<ccc.Transaction>, meta: any = {}): Promise<{ txHash: string; feeCkb: number }> {
  return withL1Lock(async () => {
    const t0 = performance.now(); const ts = new Date().toISOString();
    try {
      const tx = await build();
      await tx.completeInputsByCapacity(hotSigner);
      await tx.completeFeeBy(hotSigner, 1000);
      const fee = await tx.getFee(client);
      const txHash = await hotSigner.sendTransaction(tx);
      const res = await client.waitTransaction(txHash, 0, 180_000, 2_000);
      const status = res?.status;
      if (status !== "committed") throw new Error("tx " + txHash + " not committed (status " + status + ")");
      recordEvent({ ts, node: "ckb-l1", method: label, durationMs: Math.round(performance.now() - t0), ok: true, request: meta, response: { txHash, status } });
      return { txHash, feeCkb: Number(fee) / 1e8 };
    } catch (e: any) {
      recordEvent({ ts, node: "ckb-l1", method: label, durationMs: Math.round(performance.now() - t0), ok: false, request: meta, response: null, error: String(e?.message ?? e) });
      throw e;
    }
  });
}

const txCache = new Map<string, any>();
export async function getCommittedTx(txHash: string) {
  if (txCache.has(txHash)) return txCache.get(txHash);
  const r = await client.getTransaction(txHash);
  if (r && r.status === "committed") txCache.set(txHash, r);
  return r;
}

/** Hub hot-wallet L1 balance in CKB (sum of live cells at its address). */
export async function hotWalletCkb(): Promise<number | null> {
  try { return Number(await hotSigner.getBalance()) / 1e8; } catch { return null; }
}

/** Block timestamp/number of the block that committed txHash (get_transaction -> block_hash -> get_header). */
export async function txBlockInfo(txHash: string): Promise<{ time: string; number: number } | null> {
  try {
    const r = await client.getTransaction(txHash);
    if (!r || r.status !== "committed" || !r.blockHash) return null;
    const hd = await client.getHeaderByHash(r.blockHash);
    if (!hd) return null;
    return { time: new Date(Number(hd.timestamp)).toISOString(), number: Number(hd.number) };
  } catch { return null; }
}
