import { ccc } from "@ckb-ccc/core";
import { CONFIG, env } from "./env.ts";
import { recordEvent } from "./fiber.ts";

export const client = new ccc.ClientPublicTestnet({ url: CONFIG.ckbRpc });
/** Hub hot wallet (secp256k1) — funds oracle anchors and PQC vault sweeps. */
export const hotSigner = new ccc.SignerCkbPrivateKey(client, env("CKB_PRIVATE_KEY"));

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
