#!/usr/bin/env node
/**
 * Standalone cryptographic re-verifier for Payung parametric weather policies.
 *
 * Usage:
 *   node scripts/reverify.mjs <POLICY_ID> [BASE_URL]
 *
 * Default BASE_URL: https://payung-one.vercel.app
 * Exit code: 0 if all checks pass, 1 if any check fails, 2 if none fails but the live rainfall
 * can't be re-derived now (N/A).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CKB_RPC_URL = process.env.CKB_RPC_URL || "https://testnet.ckbapp.dev/";
const DEFAULT_BASE_URL = "https://payung-one.vercel.app";

const ZONE_ORDER = [
  "jkt-south",
  "jkt-central",
  "jkt-west",
  "jkt-north",
  "bdg-dago",
  "sby-gubeng",
];

async function importFromWorkspace(relPaths) {
  const roots = [
    path.join(REPO_ROOT, "server", "node_modules"),
    path.join(REPO_ROOT, "client", "node_modules"),
  ];
  for (const root of roots) {
    for (const rel of relPaths) {
      const full = path.join(root, rel);
      if (fs.existsSync(full)) {
        return import(pathToFileURL(full).href);
      }
    }
  }
  throw new Error(
    `Could not resolve ${relPaths[0]} from server/node_modules or client/node_modules. Run 'npm install' in server/ first.`,
  );
}

const ed = await importFromWorkspace(["@noble/ed25519/index.js"]);
const { sha256, sha512 } = await importFromWorkspace(["@noble/hashes/sha2.js"]);
const { bytesToHex, hexToBytes, concatBytes, utf8ToBytes } = await importFromWorkspace([
  "@noble/hashes/utils.js",
]);

if (ed.hashes) ed.hashes.sha512 = sha512;

const { blake2b } = await importFromWorkspace(["@noble/hashes/blake2.js"]);

const CLAIM_AMOUNT_SHANNONS = 6_500_000_000n; // 65 CKB
const HASH_TYPES = { data: 0x00, type: 0x01, data1: 0x02, data2: 0x04 };

/** CKB default hash: blake2b-256 with personalisation "ckb-default-hash". */
function ckbBlake2b(bytes) {
  return blake2b(bytes, { dkLen: 32, personalization: utf8ToBytes("ckb-default-hash") });
}

/** Molecule encoding of Script { code_hash: Byte32, hash_type: byte, args: Bytes }. */
function moleculeEncodeScript(s) {
  const codeHash = unh(s.code_hash);
  if (codeHash.length !== 32) throw new Error("code_hash must be 32 bytes");
  const ht = HASH_TYPES[s.hash_type] ?? (/^0x[0-9a-f]{2}$/i.test(s.hash_type) ? parseInt(s.hash_type, 16) : undefined);
  if (ht === undefined) throw new Error("unknown hash_type " + s.hash_type);
  const args = unh(s.args || "0x");
  const argsField = new Uint8Array(4 + args.length);
  new DataView(argsField.buffer).setUint32(0, args.length, true);
  argsField.set(args, 4);
  const header = 16;
  const total = header + 32 + 1 + argsField.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, total, true);
  dv.setUint32(4, header, true);
  dv.setUint32(8, header + 32, true);
  dv.setUint32(12, header + 33, true);
  out.set(codeHash, header);
  out[header + 32] = ht;
  out.set(argsField, header + 33);
  return out;
}

function scriptLockHash(s) {
  return h(ckbBlake2b(moleculeEncodeScript(s)));
}

/**
 * Check #6 predicate over result.transaction.outputs: passes only if some output is locked to
 * expectedLockHash AND carries at least minCapacityShannons.
 */
function verifyClaimTxOutputs(outputs, expectedLockHash, minCapacityShannons = CLAIM_AMOUNT_SHANNONS) {
  const outputLockHashes = [];
  if (!expectedLockHash || !/^(0x)?[0-9a-f]{64}$/i.test(String(expectedLockHash).trim())) {
    return { ok: false, reason: "no-lock-hash", outputLockHashes };
  }
  if (!Array.isArray(outputs) || outputs.length === 0) return { ok: false, reason: "no-outputs", outputLockHashes };
  const want = "0x" + String(expectedLockHash).trim().toLowerCase().replace(/^0x/, "");
  let sawLock = false;
  let best;
  for (let i = 0; i < outputs.length; i++) {
    let lh;
    try { lh = scriptLockHash(outputs[i].lock); } catch { outputLockHashes.push("invalid"); continue; }
    outputLockHashes.push(lh);
    if (lh !== want) continue;
    sawLock = true;
    const cap = BigInt(outputs[i].capacity);
    if (best === undefined || cap > best) best = cap;
    if (cap >= minCapacityShannons) return { ok: true, reason: "ok", matchedIndex: i, matchedCapacityShannons: cap, outputLockHashes };
  }
  return { ok: false, reason: sawLock ? "capacity-too-low" : "lock-mismatch", bestCapacityShannons: best, outputLockHashes };
}

const ckbAmount = (sh) => (Number(sh) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 2 });

const h = (b) => "0x" + bytesToHex(b);
const unh = (s) => hexToBytes(s.startsWith("0x") ? s.slice(2) : s);

async function ckbRpc(method, params) {
  const res = await fetch(CKB_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`CKB RPC HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(`CKB RPC error: ${j.error.message || JSON.stringify(j.error)}`);
  return j.result;
}

function decodePyg1Anchor(hexData) {
  const b = unh(hexData);
  if (b.length !== 76) throw new Error(`Expected 76 bytes, got ${b.length}`);
  const magic = new TextDecoder().decode(b.slice(0, 4));
  if (magic !== "PYG1") throw new Error(`Bad magic: ${magic}`);
  const epochId = Number(new DataView(b.buffer, b.byteOffset, b.byteLength).getBigUint64(4, false));
  const merkleRoot = h(b.slice(12, 44));
  const oraclePubkey = h(b.slice(44, 76));
  return { epochId, merkleRoot, oraclePubkey };
}

function foldMerkleProof(paymentHash, proof) {
  let cur = sha256(concatBytes(new Uint8Array([0]), unh(paymentHash)));
  for (const step of proof) {
    const sib = unh(step.hash);
    cur =
      step.position === "left"
        ? sha256(concatBytes(new Uint8Array([1]), sib, cur))
        : sha256(concatBytes(new Uint8Array([1]), cur, sib));
  }
  return h(cur);
}

function parseAttestationMessage(message) {
  const sep = message.indexOf("|");
  if (sep < 0) throw new Error("Missing version separator in attestation message");
  const version = message.slice(0, sep);
  if (version !== "PAYUNG-ATTEST-v1" && version !== "PAYUNG-ATTEST-v2") {
    throw new Error(`Unsupported attestation version: ${version}`);
  }
  const payload = JSON.parse(message.slice(sep + 1));
  return { version, payload };
}

const RAIN_TOLERANCE_MM = 0.05;
const round2 = (v) => Math.round(v * 100) / 100;
const num = (v) => (typeof v === "number" ? v : 0);

/** Strict zone selection: multi-zone arrays follow ZONE_ORDER (== server ZONES); no fallback to another zone. */
function pickZoneEntry(data, zoneId) {
  if (!Array.isArray(data)) return { ok: true, entry: data ?? {} };
  if (!zoneId) return { ok: false, error: "policy zone unknown; cannot select its Open-Meteo series" };
  const idx = ZONE_ORDER.indexOf(zoneId);
  if (idx < 0) return { ok: false, error: "unknown zone " + zoneId };
  if (idx >= data.length || !data[idx]) return { ok: false, error: "Open-Meteo response has no series for zone " + zoneId };
  return { ok: true, entry: data[idx] };
}

const SLOT_MS = 15 * 60_000;
const JAKARTA_OFFSET_S = 7 * 3600;
const FORECAST_API = "https://api.open-meteo.com/v1/forecast";

/** Open-Meteo request for a live_30m policy's own window (same rules as client/src/lib/weatherCheck.ts). */
export function windowSourceUrl(sourceUrl, zoneId, win) {
  const idx = ZONE_ORDER.indexOf(zoneId ?? "");
  const start = Date.parse(win.windowStart ?? ""), end = Date.parse(win.windowEnd ?? "");
  if (idx < 0 || !Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  let q;
  try { q = new URL(sourceUrl).searchParams; } catch { return null; }
  const lat = q.get("latitude")?.split(",")[idx], lon = q.get("longitude")?.split(",")[idx];
  if (!lat || !lon) return null;
  const slot = (ms) => new Date(ms).toISOString().slice(0, 16);
  return FORECAST_API + "?latitude=" + lat + "&longitude=" + lon + "&minutely_15=precipitation" +
    "&start_minutely_15=" + slot(Math.floor(start / SLOT_MS) * SLOT_MS) + "&end_minutely_15=" + slot(Math.ceil(end / SLOT_MS) * SLOT_MS) + "&timezone=GMT";
}

/** live_30m: the server's windowSum rule. Returns na (neither pass nor fail) when a needed slot is missing. */
function compareWindow(entry, zoneId, observedAt, win, attested) {
  const na = (why) => ({ ok: false, na: true, detail: "can't be re-derived now: " + why });
  const start = Date.parse(win.windowStart ?? ""), end = Date.parse(win.windowEnd ?? ""), observed = Date.parse(observedAt ?? "");
  if (![start, end, observed].every(Number.isFinite)) return na("policy window or observation time unknown");
  const offsetMs = (entry.utc_offset_seconds ?? JAKARTA_OFFSET_S) * 1000;
  const slots = new Map();
  (entry.minutely_15?.time ?? []).forEach((t, i) => slots.set(Date.parse(t.slice(0, 16) + ":00Z") - offsetMs, entry.minutely_15?.precipitation?.[i]));
  const last = Math.min(end, observed);
  const hhmm = (ms) => new Date(ms + JAKARTA_OFFSET_S * 1000).toISOString().slice(0, 16);
  let sum = 0, count = 0;
  for (let ms = Math.ceil(start / SLOT_MS) * SLOT_MS; ms <= last; ms += SLOT_MS) {
    const mm = slots.get(ms);
    if (typeof mm !== "number") return na("no Open-Meteo value for " + hhmm(ms) + " WIB");
    sum += mm; count++;
  }
  if (count === 0) return na("no 15-minute slot between the window start and the observation");
  const fetched = round2(sum);
  const match = Math.abs(fetched - attested) < RAIN_TOLERANCE_MM;
  return { ok: match, detail: zoneId + " live window " + hhmm(start) + " - " + hhmm(last).slice(11) + " WIB = " + fetched + " mm (attested " + attested + " mm, tol < 0.05)" +
    (match ? "" : "; Open-Meteo can revise recent values after settlement") };
}

/** The policy's cover window, from the public policy list. */
async function fetchPolicyWindow(baseUrl, policyId) {
  const res = await fetch(baseUrl + "/api/policies", { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error("policy list HTTP " + res.status);
  return (await res.json()).policies?.find((p) => p.id === policyId) ?? null;
}

const isArchiveReading = (sourceUrl, reading) =>
  sourceUrl.includes("archive-api.open-meteo.com") || !!reading?.replay ||
  reading?.source === "open-meteo-archive" || reading?.source === "archive";

export async function verifyOpenMeteoRainfall(sourceUrl, attestedPayload, reading, win) {
  const isArchive = isArchiveReading(sourceUrl, reading);
  // Without the policy's mode there is no way to know which rule settled a live reading.
  if (!isArchive && !win) return { ok: false, na: true, detail: "can't be re-derived now: policy window unknown" };
  const isWindow = !isArchive && win.windowMode === "live_30m";
  let data;
  if (isWindow) {
    const url = windowSourceUrl(sourceUrl, attestedPayload.zoneId ?? reading?.zoneId, win);
    if (!url) return { ok: false, na: true, detail: "can't be re-derived now: policy window or zone unknown" };
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error("Open-Meteo HTTP " + res.status);
      data = await res.json();
    } catch (e) {
      return { ok: false, na: true, detail: "can't be re-derived now: " + (e?.message || e) };
    }
  } else {
    const res = await fetch(sourceUrl, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error("Open-Meteo HTTP " + res.status);
    data = await res.json();
  }
  const zoneId = attestedPayload.zoneId ?? reading?.zoneId;
  const pick = pickZoneEntry(data, zoneId);
  if (!pick.ok) return { ok: false, detail: pick.error };
  const entry = pick.entry;
  const attested = Number(attestedPayload.rainfallMm);
  if (!Number.isFinite(attested)) return { ok: false, detail: "attested rainfall missing" };

  if (isArchive) {
    // Archive replay: the hourly value at the attested hour of this zone. No peak/closest-value fallback.
    const times = entry.hourly?.time ?? [];
    const precip = entry.hourly?.precipitation ?? [];
    const at = String(reading?.replay?.hourLocal ?? reading?.observedAt ?? "").slice(0, 16);
    if (!at) return { ok: false, detail: "attested hour unknown" };
    const idx = times.findIndex((tm) => String(tm).slice(0, 16) === at);
    if (idx < 0 || idx >= precip.length) return { ok: false, detail: "hour " + at + " not in the archive response" };
    const fetched = round2(num(precip[idx]));
    const match = Math.abs(fetched - attested) < RAIN_TOLERANCE_MM;
    return { ok: match, detail: zoneId + " archive " + at + " = " + fetched + " mm (attested " + attested + " mm, tol < 0.05)" };
  }

  if (isWindow) return compareWindow(entry, zoneId, reading?.observedAt, win, attested);

  // Other live modes: the server's last-hour rule = sum of the four 15-min slots ending at observedAt.
  const times = entry.minutely_15?.time ?? [];
  const vals = entry.minutely_15?.precipitation ?? [];
  const at = String(reading?.observedAt ?? "").slice(0, 16);
  if (!at) return { ok: false, detail: "attested observation time unknown" };
  const idx = times.findIndex((tm) => String(tm).slice(0, 16) === at);
  if (idx < 0) return { ok: false, detail: zoneId + " observation " + at + " has rolled out of the live Open-Meteo window; cannot re-derive" };
  if (idx < 3) return { ok: false, detail: "not enough 15-minute slots before " + at };
  let sum = 0;
  for (let i = idx - 3; i <= idx; i++) sum += num(vals[i]);
  const fetched = round2(sum);
  const match = Math.abs(fetched - attested) < RAIN_TOLERANCE_MM;
  return { ok: match, detail: zoneId + " live hour ending " + at + " = " + fetched + " mm (attested " + attested + " mm, tol < 0.05)" };
}

function printTable(policyId, status, baseUrl, rows) {
  console.log("");
  console.log(`Payung Independent Re-Verification — ${policyId} (${status})`);
  console.log(`Source: ${baseUrl}/api/verify/${policyId}`);
  console.log(`CKB L1: ${CKB_RPC_URL}`);
  console.log("─".repeat(86));
  console.log(`${"CHECK".padEnd(32)} | ${"STATUS".padEnd(6)} | DETAILS`);
  console.log("─".repeat(86));
  for (const r of rows) {
    const tag = r.ok ? "PASS" : r.na ? "N/A" : "FAIL";
    console.log(`${r.name.padEnd(32)} | ${tag.padEnd(6)} | ${r.detail}`);
  }
  console.log("─".repeat(86));
  const passed = rows.filter((r) => r.ok).length;
  const na = rows.filter((r) => r.na).length;
  console.log(`Result: ${passed}/${rows.length} checks passed.${na ? ` ${na} can't be re-derived now (not a failure).` : ""}`);
  console.log("");
}

async function main() {
  const [, , policyId, rawBase] = process.argv;
  if (!policyId || policyId === "-h" || policyId === "--help") {
    console.error("Usage: node scripts/reverify.mjs <POLICY_ID> [BASE_URL]");
    process.exit(1);
  }
  const baseUrl = (rawBase || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const verifyUrl = `${baseUrl}/api/verify/${encodeURIComponent(policyId)}`;

  const res = await fetch(verifyUrl, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    console.error(`Failed to fetch ${verifyUrl}: HTTP ${res.status}`);
    process.exit(1);
  }
  const data = await res.json();
  const { status, inputs } = data;
  const rows = [];

  // 1. SHA-256 Hashlock
  try {
    if (inputs.preimage) {
      const computed = h(sha256(unh(inputs.preimage)));
      const ok = computed.toLowerCase() === String(inputs.paymentHash).toLowerCase();
      rows.push({
        name: "1. SHA-256 Hashlock",
        ok,
        detail: ok
          ? `sha256(preimage) == ${inputs.paymentHash.slice(0, 18)}...`
          : `mismatch: ${computed} != ${inputs.paymentHash}`,
      });
    } else if (status === "CANCELLED") {
      rows.push({
        name: "1. SHA-256 Hashlock",
        ok: true,
        detail: "Preimage withheld (policy CANCELLED, collateral released)",
      });
    } else {
      rows.push({
        name: "1. SHA-256 Hashlock",
        ok: false,
        detail: `Preimage missing for policy in status ${status}`,
      });
    }
  } catch (e) {
    rows.push({ name: "1. SHA-256 Hashlock", ok: false, detail: String(e.message || e) });
  }

  // 2. 64-leaf Merkle Inclusion Proof
  try {
    const folded = foldMerkleProof(inputs.paymentHash, inputs.merkleProof || []);
    const ok = folded.toLowerCase() === String(inputs.merkleRoot).toLowerCase();
    rows.push({
      name: "2. Merkle Inclusion Proof",
      ok,
      detail: ok
        ? `${(inputs.merkleProof || []).length} steps fold to ${inputs.merkleRoot.slice(0, 18)}...`
        : `folded ${folded} != ${inputs.merkleRoot}`,
    });
  } catch (e) {
    rows.push({ name: "2. Merkle Inclusion Proof", ok: false, detail: String(e.message || e) });
  }

  // 3. CKB Testnet L1 PYG1 Anchor Cell
  let onChainPubkey = null;
  try {
    const txHash = inputs.anchor?.txHash;
    if (!txHash) throw new Error("Missing anchor.txHash");
    const txRes = await ckbRpc("get_transaction", [txHash]);
    if (!txRes || txRes.tx_status?.status !== "committed") {
      throw new Error(`Anchor tx not committed (status=${txRes?.tx_status?.status ?? "null"})`);
    }
    const cellDataHex = txRes.transaction?.outputs_data?.[inputs.anchor?.outputIndex ?? 0];
    if (!cellDataHex) throw new Error("Missing output 0 cell data");
    const decoded = decodePyg1Anchor(cellDataHex);
    onChainPubkey = decoded.oraclePubkey;

    let blockMeta = "";
    if (txRes.tx_status?.block_hash) {
      const header = await ckbRpc("get_header", [txRes.tx_status.block_hash]).catch(() => null);
      if (header) {
        const blkNum = Number(BigInt(header.number));
        const blkTime = new Date(Number(BigInt(header.timestamp))).toISOString();
        blockMeta = ` block #${blkNum} (${blkTime})`;
      }
    }

    const rootMatch = decoded.merkleRoot.toLowerCase() === String(inputs.merkleRoot).toLowerCase();
    const pubMatch =
      !inputs.attestation?.oraclePubkey ||
      decoded.oraclePubkey.toLowerCase() === String(inputs.attestation.oraclePubkey).toLowerCase();
    const ok = rootMatch && pubMatch;
    rows.push({
      name: "3. CKB L1 PYG1 Anchor",
      ok,
      detail: ok
        ? `epoch #${decoded.epochId}, root & pubkey match${blockMeta}`
        : `rootMatch=${rootMatch}, pubMatch=${pubMatch}`,
    });
  } catch (e) {
    rows.push({ name: "3. CKB L1 PYG1 Anchor", ok: false, detail: String(e.message || e) });
  }

  // 4. Ed25519 Oracle Attestation
  let parsedAtt = null;
  try {
    const att = inputs.attestation;
    if (!att) throw new Error("Attestation missing (policy may still be ACTIVE)");
    parsedAtt = parseAttestationMessage(att.message);
    const verifyKey = onChainPubkey || att.oraclePubkey;
    const sigOk = await ed.verifyAsync(unh(att.signature), utf8ToBytes(att.message), unh(verifyKey));
    let bindingOk = true;
    if (parsedAtt.version === "PAYUNG-ATTEST-v2") {
      // v2 binds the rider payout lock: the signed payoutLockHash must exist and equal the policy's.
      bindingOk =
        !!inputs.payoutLockHash &&
        !!parsedAtt.payload.payoutLockHash &&
        String(parsedAtt.payload.payoutLockHash).toLowerCase() === String(inputs.payoutLockHash).toLowerCase();
    } else if (inputs.payoutLockHash) {
      bindingOk = false; // policy is bound to a payout lock but the attestation is not v2
    }
    const namedOk =
      parsedAtt.payload.policyId === policyId &&
      String(parsedAtt.payload.paymentHash).toLowerCase() === String(inputs.paymentHash).toLowerCase();
    const ok = sigOk && bindingOk && namedOk;
    rows.push({
      name: "4. Ed25519 Attestation",
      ok,
      detail: ok
        ? parsedAtt.version + " valid (" + parsedAtt.payload.outcome + ", " + parsedAtt.payload.rainfallMm + " mm" + (parsedAtt.version === "PAYUNG-ATTEST-v2" ? ", payoutLockHash " + String(inputs.payoutLockHash).slice(0, 14) + "... bound" : "") + ")"
        : "sigOk=" + sigOk + ", bindingOk=" + bindingOk + ", namedOk=" + namedOk,
    });
  } catch (e) {
    rows.push({ name: "4. Ed25519 Attestation", ok: false, detail: String(e.message || e) });
  }

  // 5. Independent Open-Meteo Rainfall Re-Fetch
  try {
    if (!inputs.sourceUrl) throw new Error("Missing inputs.sourceUrl");
    if (!parsedAtt) throw new Error("Cannot compare rainfall without parsed attestation");
    const win = isArchiveReading(inputs.sourceUrl, inputs.reading) ? null : await fetchPolicyWindow(baseUrl, policyId).catch(() => null);
    const wx = await verifyOpenMeteoRainfall(inputs.sourceUrl, parsedAtt.payload, inputs.reading, win);
    rows.push({
      name: "5. Open-Meteo Rainfall",
      ok: wx.ok,
      na: wx.na,
      detail: wx.detail,
    });
  } catch (e) {
    rows.push({ name: "5. Open-Meteo Rainfall", ok: false, detail: String(e.message || e) });
  }

  // 6. Optional CKB L1 Payout Claim Transaction: committed AND an output locked to payoutLockHash with >= 65 CKB
  if (inputs.claimTxHash) {
    try {
      const txRes = await ckbRpc("get_transaction", [inputs.claimTxHash]);
      const status6 = txRes?.tx_status?.status;
      if (status6 !== "committed") {
        rows.push({ name: "6. CKB L1 Payout Claim", ok: false, detail: "status=" + (status6 ?? "not found") });
      } else {
        const expectedLock = inputs.payoutLockHash ?? parsedAtt?.payload?.payoutLockHash;
        const chk = verifyClaimTxOutputs(txRes?.transaction?.outputs, expectedLock, CLAIM_AMOUNT_SHANNONS);
        const blk = txRes?.tx_status?.block_number ? Number(BigInt(txRes.tx_status.block_number)) : "?";
        let detail;
        if (chk.ok) {
          detail = "committed block #" + blk + "; output " + chk.matchedIndex + " lock " + expectedLock.slice(0, 14) + "... == payoutLockHash, " + ckbAmount(chk.matchedCapacityShannons) + " CKB >= 65";
        } else if (chk.reason === "capacity-too-low") {
          detail = "committed, but output locked to payoutLockHash holds " + ckbAmount(chk.bestCapacityShannons) + " CKB < 65 CKB";
        } else if (chk.reason === "no-lock-hash") {
          detail = "committed, but policy has no bound payoutLockHash";
        } else {
          detail = "committed, but no output lock matches payoutLockHash " + String(expectedLock).slice(0, 14) + "... (outputs: " + chk.outputLockHashes.map((x) => x.slice(0, 14) + "...").join(", ") + ")";
        }
        rows.push({ name: "6. CKB L1 Payout Claim", ok: chk.ok, detail });
      }
    } catch (e) {
      rows.push({ name: "6. CKB L1 Payout Claim", ok: false, detail: String(e.message || e) });
    }
  }

  printTable(policyId, status, baseUrl, rows);
  const failed = rows.some((r) => !r.ok && !r.na);
  process.exit(failed ? 1 : rows.every((r) => r.ok) ? 0 : 2);
}

// Run only as a script, so tests can import the check functions.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("Re-verification error:", err?.message || err);
    process.exit(1);
  });
}
