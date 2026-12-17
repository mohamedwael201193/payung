import { sha256 } from "@noble/hashes/sha2.js";
import { hexToBytes, bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import * as ed from "@noble/ed25519";
const B = process.env.BASE || "http://127.0.0.1:3001";
const u = (s) => hexToBytes(s.slice(2)); const hx = (b) => "0x" + bytesToHex(b);
const j = async (p, o) => { const r = await fetch(B + p, o); return { status: r.status, body: await r.json() }; };
const out = {};
const hl = (await j("/api/health")).body;
out.health = { ok: hl.ok, channelId: hl.channelId, fundingTxHash: hl.fundingTxHash, anchor: hl.latestAnchor?.txHash, slotsRemaining: hl.latestAnchor?.slotsRemaining, policies: hl.policies, insurerLocal: hl.channel?.insurerLocalCkb };
const z = (await j("/api/zones")).body;
out.zones = z.zones.map((x) => x.id + ":" + (x.current ? x.current.rainLastHourMm + "mm" : "null") + (x.stale ? "(stale)" : "") + " open=" + x.salesOpen);
const pol = (await j("/api/policies")).body.policies;
out.pinned = [];
for (const p of pol.filter((p) => p.pinned)) {
  const v = (await j("/api/verify/" + p.id)).body;
  const pre = hx(sha256(u(v.inputs.preimage))) === v.inputs.paymentHash;
  let cur = sha256(concatBytes(new Uint8Array([0]), u(v.inputs.paymentHash)));
  for (const s of v.inputs.merkleProof) cur = s.position === "left" ? sha256(concatBytes(new Uint8Array([1]), u(s.hash), cur)) : sha256(concatBytes(new Uint8Array([1]), cur, u(s.hash)));
  const merkle = hx(cur) === v.inputs.merkleRoot;
  const cd = u(v.inputs.anchor.cellDataHex); const chainRoot = hx(cd.slice(12, 44)); const chainPk = hx(cd.slice(44, 76));
  const a = v.inputs.attestation;
  const sig = await ed.verifyAsync(u(a.signature), utf8ToBytes(a.message), u(chainPk));
  out.pinned.push({ id: p.id, status: p.status, outcome: p.outcome, mm: p.reading?.rainfallMm, replay: p.reading?.replay?.date + " " + p.reading?.replay?.hourLocal, settledInMs: p.settledInMs,
    independent: { preimage: pre, merkle, anchorRootOnChain: chainRoot === v.inputs.merkleRoot, ed25519WithChainPubkey: sig }, serverChecks: v.checks, anchorTx: v.inputs.anchor.txHash, paymentHash: p.paymentHash });
}
const ref = await j("/api/policies/buy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ zoneId: "jkt-central", windowMode: "live_30m", refusalDemo: true }) });
out.refusal = { status: ref.status, error: ref.body.error, mm: ref.body.rainfallMm, isReplay: ref.body.isReplay };
const pi = (await j("/api/protocol-inspector?limit=5")).body;
out.inspector = { total: pi.total, latest: pi.events.map((e) => e.node + "." + e.method + " " + e.durationMs + "ms") };
console.log(JSON.stringify(out, null, 1));
