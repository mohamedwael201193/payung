import { describe, it, expect, afterAll } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { setupTestEnv } from "./_test-env.ts";

const envHandle = setupTestEnv("attestation");

const {
  h,
  unh,
  ORACLE_PUBKEY,
  attestationMessage,
  signAttestation,
  verifyAttestation,
} = await import("../src/oracle.ts");
const { closeDb } = await import("../src/db.ts");

afterAll(() => {
  closeDb();
  envHandle.cleanup();
});

const basePayload = {
  policyId: "PYG-AABBCCDD",
  zoneId: "jkt-central",
  paymentHash: h(sha256(utf8ToBytes("preimage-fixture-1"))),
  rainfallMm: 12.4,
  thresholdMm: 2.0,
  outcome: "RAIN" as const,
  timestamp: "2026-12-18T00:00:00.000Z",
};

const sampleLockHash = h(sha256(utf8ToBytes("sample-ckt1-lock-script")));

describe("Ed25519 Oracle Attestation (PAYUNG-ATTEST-v1 & v2)", () => {
  it("signs and verifies a valid PAYUNG-ATTEST-v1 attestation", async () => {
    const att = await signAttestation(basePayload);
    expect(att.algorithm).toBe("Ed25519");
    expect(att.oraclePubkey).toBe(ORACLE_PUBKEY);
    expect(att.message.startsWith("PAYUNG-ATTEST-v1|")).toBe(true);
    expect(await verifyAttestation(att)).toBe(true);
  });

  it("signs and verifies a valid PAYUNG-ATTEST-v2 attestation bound to payoutLockHash", async () => {
    const att = await signAttestation({ ...basePayload, payoutLockHash: sampleLockHash });
    expect(att.message.startsWith("PAYUNG-ATTEST-v2|")).toBe(true);
    expect(att.message).toContain(`"payoutLockHash":"${sampleLockHash}"`);
    expect(await verifyAttestation(att)).toBe(true);
  });

  it("preserves exact canonical key ordering with no whitespace for v1", () => {
    const msg = attestationMessage(basePayload);
    const expected =
      "PAYUNG-ATTEST-v1|" +
      `{"policyId":"${basePayload.policyId}","zoneId":"${basePayload.zoneId}","paymentHash":"${basePayload.paymentHash}","rainfallMm":12.4,"thresholdMm":2,"outcome":"RAIN","timestamp":"${basePayload.timestamp}"}`;
    expect(msg).toBe(expected);
  });

  it("preserves exact canonical key ordering with payoutLockHash last for v2", () => {
    const msg = attestationMessage({ ...basePayload, payoutLockHash: sampleLockHash });
    const expected =
      "PAYUNG-ATTEST-v2|" +
      `{"policyId":"${basePayload.policyId}","zoneId":"${basePayload.zoneId}","paymentHash":"${basePayload.paymentHash}","rainfallMm":12.4,"thresholdMm":2,"outcome":"RAIN","timestamp":"${basePayload.timestamp}","payoutLockHash":"${sampleLockHash}"}`;
    expect(msg).toBe(expected);
  });

  it("remains backwards-compatible: null or undefined payoutLockHash emits PAYUNG-ATTEST-v1", () => {
    expect(attestationMessage({ ...basePayload, payoutLockHash: null })).toBe(attestationMessage(basePayload));
    expect(attestationMessage({ ...basePayload, payoutLockHash: undefined })).toBe(attestationMessage(basePayload));
  });

  it("rejects attestation when rainfallMm is tampered", async () => {
    const att = await signAttestation(basePayload);
    const tampered = { ...att, message: att.message.replace("12.4", "1.9") };
    expect(await verifyAttestation(tampered)).toBe(false);
  });

  it("rejects attestation when policyId is tampered", async () => {
    const att = await signAttestation(basePayload);
    const tampered = { ...att, message: att.message.replace("PYG-AABBCCDD", "PYG-99999999") };
    expect(await verifyAttestation(tampered)).toBe(false);
  });

  it("rejects attestation when outcome is flipped (RAIN -> DRY)", async () => {
    const att = await signAttestation(basePayload);
    const tampered = { ...att, message: att.message.replace('"RAIN"', '"DRY"') };
    expect(await verifyAttestation(tampered)).toBe(false);
  });

  it("rejects PAYUNG-ATTEST-v2 when payoutLockHash is tampered", async () => {
    const att = await signAttestation({ ...basePayload, payoutLockHash: sampleLockHash });
    const otherLockHash = h(sha256(utf8ToBytes("attacker-lock-script")));
    const tampered = { ...att, message: att.message.replace(sampleLockHash, otherLockHash) };
    expect(await verifyAttestation(tampered)).toBe(false);
  });

  it("rejects attestation when verified against a different oraclePubkey", async () => {
    const att = await signAttestation(basePayload);
    const wrongPubkey = h(sha256(utf8ToBytes("wrong-pubkey")));
    expect(await verifyAttestation({ ...att, oraclePubkey: wrongPubkey })).toBe(false);
  });

  it("rejects attestation when signature bytes are flipped or truncated", async () => {
    const att = await signAttestation(basePayload);
    const sigBytes = unh(att.signature);
    sigBytes[0] ^= 0xff;
    expect(await verifyAttestation({ ...att, signature: h(sigBytes) })).toBe(false);
    expect(await verifyAttestation({ ...att, signature: att.signature.slice(0, 66) })).toBe(false);
  });

  it("rejects version downgrade attack (stripping payoutLockHash from v2 to v1)", async () => {
    const attV2 = await signAttestation({ ...basePayload, payoutLockHash: sampleLockHash });
    const downgradedMsg = attestationMessage(basePayload);
    expect(await verifyAttestation({ ...attV2, message: downgradedMsg })).toBe(false);
  });
});
