import fs from "node:fs";
import path from "node:path";
import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { CONFIG, SERVER_DIR, explorerTx, hexToCkb } from "./env.ts";
import { closeDb, DB_PATH } from "./db.ts";
import { fiber, getEvents, payoutChannel } from "./fiber.ts";
import { getZones, replayInfo } from "./weather.ts";
import { ensureEpoch, latestAnchor, backfillAnchorBlocks, epochHashes, merkleProof, verifyMerkle, readAnchorFromChain, verifyAttestation, leafOf, h, LEAF_SCHEME, NODE_SCHEME, ANCHOR_LAYOUT } from "./oracle.ts";
import { ApiError, buyPolicy, resolvePolicy, claimPolicy, getStats, getPolicy, listPolicies, policyCounts, seedPinned, startAutoResolver } from "./policies.ts";
import { hotWalletCkb } from "./ckb.ts";
import { getLiquidity, noteBalances } from "./rebalance.ts";
import { sweepToVault, sweptTotalCkb, VAULT_CAP_CKB, HOT_WALLET_RESERVE_CKB, VAULT_DESCRIPTION, SPHINCS_ADDRESS, SPHINCS_CODE_HASH, SPHINCS_ARGS, CLOSE_PROOF, listSweeps } from "./pqc-vault.ts";
import { sha256 } from "@noble/hashes/sha2.js";
import { hexToBytes } from "@noble/hashes/utils.js";
import type { HealthResponse, VerifyResponse, ZonesResponse } from "../../shared/types.ts";

const app = Fastify({ logger: { level: "warn" }, bodyLimit: 16 * 1024, trustProxy: (_address, hop) => hop <= 1 });
await app.register(cors, { origin: true });
// global:false -> only routes that opt in via config.rateLimit are throttled. Keyed by client IP (x-forwarded-for via trustProxy).
await app.register(rateLimit, { global: false,
  errorResponseBuilder: (_req, ctx) => ({ statusCode: 429, error: "RATE_LIMITED", message: "Too many requests; retry in " + Math.ceil(ctx.ttl / 1000) + " s.", retryAfterSeconds: Math.ceil(ctx.ttl / 1000) }) });

app.setErrorHandler((err: any, _req, reply) => {
  if (err instanceof ApiError) return reply.status(err.status).send(err.body);
  if (err?.error === "RATE_LIMITED") { const { statusCode: _s, ...body } = err; return reply.status(429).send(body); }
  console.error(err);
  return reply.status(500).send({ error: "INTERNAL", message: String(err?.message ?? err) });
});

app.get("/api/health", async (): Promise<HealthResponse> => {
  const [hubInfo, insInfo, ch] = await Promise.all([
    fiber.nodeInfo("hub", undefined, true).catch(() => null),
    fiber.nodeInfo("insurer", undefined, true).catch(() => null),
    payoutChannel().catch(() => null),
  ]);
  const fundingTxHash = ch?.channel_outpoint ? ch.channel_outpoint.slice(0, 66) : null;
  const anchor = latestAnchor();
  if (ch) noteBalances(hexToCkb(ch.remote_balance), hexToCkb(ch.local_balance));
  return {
    ok: !!hubInfo && !!insInfo && !!ch && !!anchor,
    time: new Date().toISOString(), network: "ckb-testnet",
    fnnVersion: hubInfo?.version ?? null,
    hub: { pubkey: hubInfo?.pubkey ?? null, peers: hubInfo ? Number(hubInfo.peers_count) : null, rpcOk: !!hubInfo },
    insurer: { pubkey: insInfo?.pubkey ?? null, peers: insInfo ? Number(insInfo.peers_count) : null, rpcOk: !!insInfo },
    channelId: ch?.channel_id ?? null, fundingTxHash, fundingExplorerUrl: fundingTxHash ? explorerTx(fundingTxHash) : null,
    channel: ch ? { state: ch.state.state_name, capacityCkb: hexToCkb(ch.local_balance) + hexToCkb(ch.remote_balance) + hexToCkb(ch.offered_tlc_balance) + hexToCkb(ch.received_tlc_balance),
      insurerLocalCkb: hexToCkb(ch.local_balance), hubLocalCkb: hexToCkb(ch.remote_balance), pendingTlcs: ch.pending_tlcs?.length ?? 0 } : null,
    latestAnchor: anchor, anchorBlockTime: anchor?.blockTimestamp ?? null,
    liquidity: getLiquidity(),
    pqcVault: { address: SPHINCS_ADDRESS, lockCodeHash: SPHINCS_CODE_HASH, lockArgs: SPHINCS_ARGS },
    pqcChannelCloseProof: CLOSE_PROOF,
    policies: policyCounts(),
  };
});

app.get("/api/zones", async (): Promise<ZonesResponse> => {
  const zones = await getZones();
  const replay = await replayInfo("jkt-central", "monsoon").catch(() => null);
  return { zones, thresholdMm: CONFIG.thresholdMm, premiumCkb: CONFIG.premiumCkb, payoutCkb: CONFIG.payoutCkb,
    refusalDemo: { description: "Judge test: checks the already-raining refusal against the archived Open-Meteo reading for " + (replay ? replay.hourLocal.replace("T", " ") + " WIB" : "2020-01-01 04:00 WIB") + " (replay data) so you can see the 409 even on a sunny day. No money moves.",
      request: { method: "POST", path: "/api/policies/buy", body: { zoneId: "jkt-central", windowMode: "live_30m", refusalDemo: true } }, replay } };
});

app.get("/api/policies", async () => ({ policies: listPolicies(100), counts: policyCounts() }));
const buyHandler = async (req: any, reply: any) => { const r = await buyPolicy((req.body ?? {}) as any); return reply.status(201).send(r); };
app.post("/api/policies/buy", { config: { rateLimit: { max: 12, timeWindow: "1 minute" } } }, buyHandler);
app.post("/api/policies", { config: { rateLimit: { max: 12, timeWindow: "1 minute" } } }, buyHandler);
app.post("/api/policies/:id/resolve", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req) => resolvePolicy((req.params as any).id));
app.post("/api/policies/:id/claim", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req) =>
  claimPolicy((req.params as any).id, (req.body ?? {}) as any, { clientIp: req.ip }),
);
app.get("/api/stats", async () => getStats());

app.get("/api/verify/:id", async (req): Promise<VerifyResponse> => {
  const p = getPolicy((req.params as any).id);
  if (!p) throw new ApiError(404, { error: "POLICY_NOT_FOUND" });
  const hashes = epochHashes(p.epochId);
  const proof = merkleProof(hashes, p.slotIndex);
  const chain = await readAnchorFromChain(p.anchorTxHash).catch(() => null);
  const [hubInv, insPay] = await Promise.all([
    fiber.getInvoice("hub", p.paymentHash, undefined, true).catch(() => null),
    fiber.getPayment("insurer", p.paymentHash, undefined, true).catch(() => null),
  ]);
  return {
    policyId: p.id, status: p.status,
    checks: {
      preimageMatchesPaymentHash: p.preimage ? h(sha256(hexToBytes(p.preimage.slice(2)))) === p.paymentHash : null,
      merkleProofValid: verifyMerkle(p.paymentHash, proof, p.merkleRoot),
      anchorOnChainMatchesRoot: chain ? chain.root === p.merkleRoot : null,
      oracleSignatureValid: p.attestation ? await verifyAttestation(p.attestation) && (!chain?.pubkey || chain.pubkey === p.attestation.oraclePubkey) : null,
      fiberHubInvoiceStatus: hubInv?.status ?? null,
      fiberInsurerPaymentStatus: insPay?.status ?? null,
    },
    inputs: {
      preimage: p.preimage, paymentHash: p.paymentHash, hubInvoice: p.hubInvoice, lockedAt: p.lockedAt, sourceUrl: p.reading?.sourceUrl ?? null,
      merkleLeaf: h(leafOf(p.paymentHash)), merkleProof: proof, merkleRoot: p.merkleRoot,
      leafScheme: LEAF_SCHEME, nodeScheme: NODE_SCHEME,
      anchor: { txHash: p.anchorTxHash, explorerUrl: explorerTx(p.anchorTxHash), outputIndex: 0, cellDataHex: chain?.cellDataHex ?? null, dataLayout: ANCHOR_LAYOUT },
      attestation: p.attestation,
      payoutAddress: p.payoutAddress ?? null,
      payoutLockHash: p.payoutLockHash ?? null,
      claimTxHash: p.claimTxHash ?? null,
      claimedAt: p.claimedAt ?? null,
      reading: p.reading ?? null,
    },
    howToVerify: [
      "sha256(preimage) must equal paymentHash (the hash the hub's hold invoice was locked to).",
      "Fold the Merkle proof from " + LEAF_SCHEME + " using " + NODE_SCHEME + "; the result must equal merkleRoot.",
      "Open the anchor tx on the CKB testnet explorer; output 0 data = " + ANCHOR_LAYOUT + ". Its root must equal merkleRoot and it was committed before the policy was sold.",
      "Verify the Ed25519 signature over the exact attestation message with the oracle public key stored in the anchor cell.",
    ],
  };
});

app.get("/api/protocol-inspector", async (req) => {
  const limit = Math.min(500, Math.max(1, Number((req.query as any)?.limit ?? 200)));
  return getEvents(limit);
});
app.post("/api/pqc-vault/sweep", { config: { rateLimit: { max: 1, timeWindow: "1 minute" } } }, async (req) => sweepToVault((req.body ?? {}) as any));
app.get("/api/pqc-vault", async () => {
  const swept = sweptTotalCkb();
  return { address: SPHINCS_ADDRESS, lockCodeHash: SPHINCS_CODE_HASH, lockHashType: "data2", lockArgs: SPHINCS_ARGS, sweeps: listSweeps(), channelCloseProof: CLOSE_PROOF,
    capCkb: VAULT_CAP_CKB, sweptCkb: swept, remainingCkb: Math.max(0, VAULT_CAP_CKB - swept), reserveFloorCkb: HOT_WALLET_RESERVE_CKB, hotWalletCkb: await hotWalletCkb(),
    description: VAULT_DESCRIPTION };
});

// Production: serve the built client
const clientDist = path.resolve(SERVER_DIR, "../client/dist");
if (fs.existsSync(path.join(clientDist, "index.html"))) {
  await app.register(fastifyStatic, { root: clientDist, wildcard: true });
  app.setNotFoundHandler((req, reply) => req.url.startsWith("/api/") ? reply.status(404).send({ error: "NOT_FOUND" }) : reply.sendFile("index.html"));
}

// Graceful shutdown: checkpoint WAL and close SQLite.
let shuttingDown = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    if (shuttingDown) return; shuttingDown = true;
    console.log("[payung] " + sig + " received, closing");
    try { await app.close(); } catch {}
    closeDb();
    process.exit(0);
  });
}

await app.listen({ port: CONFIG.port, host: CONFIG.host });
console.log("[payung] listening on http://" + CONFIG.host + ":" + CONFIG.port + " db=" + DB_PATH);

// Background bootstrap: anchored epoch, then idempotent pinned-policy seed, then auto-resolver.
(async () => {
  try {
    const a = await ensureEpoch();
    console.log("[payung] anchor epoch", a.epochId, a.txHash);
    await backfillAnchorBlocks().catch(() => {});
    if (process.env.PAYUNG_SKIP_SEED !== "1") {
      const seeded = await seedPinned();
      console.log("[payung] seeded", seeded.map((p) => p.id + ":" + p.status).join(", ") || "nothing (pinned policies already exist)");
    }
  } catch (e: any) { console.error("[payung] bootstrap error", e?.message ?? e); }
  startAutoResolver();
})();
