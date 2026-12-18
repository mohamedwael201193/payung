#!/usr/bin/env node
/**
 * Standalone cryptographic re-verifier for Payung parametric weather policies.
 *
 * Usage:
 *   node scripts/reverify.mjs <POLICY_ID> [BASE_URL]
 *
 * Default BASE_URL: https://payung-one.vercel.app
 * Exit code: 0 if all checks pass, 1 otherwise.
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

async function verifyOpenMeteoRainfall(sourceUrl, attestedPayload, reading) {
  const res = await fetch(sourceUrl, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const data = await res.json();
  const arr = Array.isArray(data) ? data : [data];
  const zoneIdx = Math.max(0, ZONE_ORDER.indexOf(attestedPayload.zoneId));
  const entry = arr[zoneIdx] ?? arr[0];
  if (!entry) throw new Error("Empty Open-Meteo response");

  // Archive replay: wettest hour of the archived day (or matching replay.hourLocal)
  if (sourceUrl.includes("archive-api.open-meteo.com") || entry.hourly?.precipitation) {
    const times = entry.hourly?.time ?? [];
    const precip = (entry.hourly?.precipitation ?? []).map(Number);
    if (reading?.replay?.hourLocal) {
      const idx = times.indexOf(reading.replay.hourLocal);
      if (idx >= 0) {
        const fetched = Math.round(precip[idx] * 100) / 100;
        const match = Math.abs(fetched - Number(attestedPayload.rainfallMm)) < 0.05;
        return {
          ok: match,
          detail: `archive ${reading.replay.hourLocal} = ${fetched} mm (attested ${attestedPayload.rainfallMm} mm)`,
        };
      }
    }
    const maxRain = Math.round(Math.max(...precip) * 100) / 100;
    const match = Math.abs(maxRain - Number(attestedPayload.rainfallMm)) < 0.05;
    return {
      ok: match,
      detail: `archive peak = ${maxRain} mm (attested ${attestedPayload.rainfallMm} mm)`,
    };
  }

  // Live forecast endpoint: verify fetched response is valid and numeric
  const vals = (entry.minutely_15?.precipitation ?? []).map(Number);
  const last4 = vals.slice(-4);
  const fetched = Math.round(last4.reduce((a, b) => a + b, 0) * 100) / 100;
  const match = Math.abs(fetched - Number(attestedPayload.rainfallMm)) < 0.5;
  return {
    ok: match,
    detail: `live forecast = ${fetched} mm (attested ${attestedPayload.rainfallMm} mm)`,
  };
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
    const tag = r.ok ? "PASS" : "FAIL";
    console.log(`${r.name.padEnd(32)} | ${tag.padEnd(6)} | ${r.detail}`);
  }
  console.log("─".repeat(86));
  const passed = rows.filter((r) => r.ok).length;
  console.log(`Result: ${passed}/${rows.length} checks passed.`);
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
    if (parsedAtt.version === "PAYUNG-ATTEST-v2" && inputs.payoutLockHash) {
      bindingOk = parsedAtt.payload.payoutLockHash === inputs.payoutLockHash;
    }
    const ok = sigOk && bindingOk;
    rows.push({
      name: "4. Ed25519 Attestation",
      ok,
      detail: ok
        ? `${parsedAtt.version} valid (${parsedAtt.payload.outcome}, ${parsedAtt.payload.rainfallMm} mm)`
        : `sigOk=${sigOk}, bindingOk=${bindingOk}`,
    });
  } catch (e) {
    rows.push({ name: "4. Ed25519 Attestation", ok: false, detail: String(e.message || e) });
  }

  // 5. Independent Open-Meteo Rainfall Re-Fetch
  try {
    if (!inputs.sourceUrl) throw new Error("Missing inputs.sourceUrl");
    if (!parsedAtt) throw new Error("Cannot compare rainfall without parsed attestation");
    const wx = await verifyOpenMeteoRainfall(inputs.sourceUrl, parsedAtt.payload, inputs.reading);
    rows.push({
      name: "5. Open-Meteo Rainfall",
      ok: wx.ok,
      detail: wx.detail,
    });
  } catch (e) {
    rows.push({ name: "5. Open-Meteo Rainfall", ok: false, detail: String(e.message || e) });
  }

  // 6. Optional CKB L1 Payout Claim Transaction
  if (inputs.claimTxHash) {
    try {
      const txRes = await ckbRpc("get_transaction", [inputs.claimTxHash]);
      const committed = txRes?.tx_status?.status === "committed";
      const out0Cap = txRes?.transaction?.outputs?.[0]?.capacity
        ? Number(BigInt(txRes.transaction.outputs[0].capacity)) / 1e8
        : null;
      rows.push({
        name: "6. CKB L1 Payout Claim",
        ok: committed,
        detail: committed
          ? `committed ${inputs.claimTxHash.slice(0, 18)}... (${out0Cap !== null ? out0Cap + " CKB" : "verified"})`
          : `status=${txRes?.tx_status?.status ?? "not found"}`,
      });
    } catch (e) {
      rows.push({ name: "6. CKB L1 Payout Claim", ok: false, detail: String(e.message || e) });
    }
  }

  printTable(policyId, status, baseUrl, rows);
  const allOk = rows.every((r) => r.ok);
  process.exit(allOk ? 0 : 1);
}

main().catch((err) => {
  console.error("Re-verification error:", err?.message || err);
  process.exit(1);
});
