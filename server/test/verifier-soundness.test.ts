import { describe, it, expect } from "vitest";
import {
  CLAIM_AMOUNT_SHANNONS,
  moleculeEncodeScript,
  scriptLockHash,
  verifyClaimTxOutputs,
  type ClaimTxOutput,
} from "../../client/src/lib/claimTx.ts";
import { ZONE_ORDER, pickZoneEntry, compareRainfall } from "../../client/src/lib/weatherCheck.ts";
import { ZONES } from "../src/weather.ts";

// Real CKB testnet claim transactions (outputs as returned by get_transaction).
const RIDER_LOCK = { code_hash: "0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8", hash_type: "type", args: "0x0a2cdcc0ff0c3bced0d031efc18681e2fc9d09be" };
const HUB_CHANGE_LOCK = { code_hash: "0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8", hash_type: "type", args: "0x7996dd5289d31a8bda73efc26f3704b1b9ee8259" };
const PAYOUT_LOCK_HASH = "0xd3cda7441d43b190d436b1b5d793df32bcddb36d8aa1b7a64e54e7d2b05b3d7f";

const tx0C3BED9D: ClaimTxOutput[] = [
  { capacity: "0x1836e2100", lock: RIDER_LOCK },
  { capacity: "0xbebc1f97da", lock: HUB_CHANGE_LOCK },
];
const txA44042F6: ClaimTxOutput[] = [
  { capacity: "0x1836e2100", lock: RIDER_LOCK },
  { capacity: "0xc03f8dbaaa", lock: HUB_CHANGE_LOCK },
];

describe("Check #6: CKB L1 claim tx output soundness", () => {
  it("computes the CKB lock-script hash exactly like ccc (molecule Script + ckb blake2b)", () => {
    expect(Buffer.from(moleculeEncodeScript(RIDER_LOCK)).toString("hex")).toBe(
      "490000001000000030000000310000009bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce801140000000a2cdcc0ff0c3bced0d031efc18681e2fc9d09be",
    );
    expect(scriptLockHash(RIDER_LOCK)).toBe(PAYOUT_LOCK_HASH);
    expect(CLAIM_AMOUNT_SHANNONS).toBe(6_500_000_000n);
  });

  it("PASSES for the real committed claim tx of PYG-0C3BED9D (lock hash match, 65 CKB)", () => {
    const r = verifyClaimTxOutputs(tx0C3BED9D, PAYOUT_LOCK_HASH);
    expect(r.ok).toBe(true);
    expect(r.matchedIndex).toBe(0);
    expect(r.matchedCapacityShannons).toBe(6_500_000_000n);
  });

  it("PASSES for the real committed claim tx of PYG-A44042F6 (lock hash match, 65 CKB)", () => {
    expect(verifyClaimTxOutputs(txA44042F6, PAYOUT_LOCK_HASH, "6500000000").ok).toBe(true);
  });

  it("FAILS a committed tx whose outputs are locked to a different lock hash", () => {
    const wrong: ClaimTxOutput[] = [
      { capacity: "0x1836e2100", lock: HUB_CHANGE_LOCK },
      { capacity: "0xbebc1f97da", lock: HUB_CHANGE_LOCK },
    ];
    const r = verifyClaimTxOutputs(wrong, PAYOUT_LOCK_HASH);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("lock-mismatch");
  });

  it("FAILS a committed tx whose payout output holds less than 65 CKB", () => {
    const low: ClaimTxOutput[] = [
      { capacity: "0x" + 6_499_999_999n.toString(16), lock: RIDER_LOCK },
      { capacity: "0xbebc1f97da", lock: HUB_CHANGE_LOCK },
    ];
    const r = verifyClaimTxOutputs(low, PAYOUT_LOCK_HASH);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("capacity-too-low");
    expect(r.bestCapacityShannons).toBe(6_499_999_999n);
  });

  it("does not let a large change output to another lock satisfy the capacity requirement", () => {
    const r = verifyClaimTxOutputs(
      [{ capacity: "0x" + 6_100_000_000n.toString(16), lock: RIDER_LOCK }, { capacity: "0x174876e800", lock: HUB_CHANGE_LOCK }],
      PAYOUT_LOCK_HASH,
    );
    expect(r.ok).toBe(false);
  });

  it("FAILS when the policy has no bound payoutLockHash", () => {
    expect(verifyClaimTxOutputs(tx0C3BED9D, null).reason).toBe("no-lock-hash");
    expect(verifyClaimTxOutputs(tx0C3BED9D, undefined).ok).toBe(false);
  });
});

describe("Check #5: strict zone selection and rainfall tolerance", () => {
  const archive = ZONE_ORDER.map((_, i) => ({
    hourly: { time: ["2020-01-01T03:00", "2020-01-01T04:00"], precipitation: [0.1 * i, [6.1, 21.9, 3.0, 1.0, 0.4, 0.2][i]] },
  }));
  const reading = { observedAt: "2020-01-01T04:00:00+07:00", replay: { hourLocal: "2020-01-01T04:00" }, source: "open-meteo-archive" };
  const url = "https://archive-api.open-meteo.com/v1/archive?latitude=...";

  it("uses exactly the server zone order", () => {
    expect([...ZONE_ORDER]).toEqual(ZONES.map((z) => z.id));
  });

  it("selects the jkt-central series (index 1) and matches 21.9 mm", () => {
    const pick = pickZoneEntry(archive, "jkt-central");
    expect(pick.ok && pick.index).toBe(1);
    if (!pick.ok) return;
    expect(compareRainfall(pick.entry, url, reading, 21.9).ok).toBe(true);
  });

  it("FAILS when the attested value belongs to another zone (no closest-value or threshold fallback)", () => {
    const pick = pickZoneEntry(archive, "jkt-south"); // 6.1 mm at 04:00
    if (!pick.ok) throw new Error("pick failed");
    expect(compareRainfall(pick.entry, url, reading, 21.9).ok).toBe(false);
  });

  it("FAILS unknown zones instead of falling back to the first series", () => {
    expect(pickZoneEntry(archive, "bandung").ok).toBe(false);
    expect(pickZoneEntry(archive, undefined).ok).toBe(false);
  });

  it("uses a tolerance below 0.05 mm", () => {
    const entry = { hourly: { time: ["2020-01-01T04:00"], precipitation: [6.1] } };
    expect(compareRainfall(entry, url, reading, 6.14).ok).toBe(true);
    expect(compareRainfall(entry, url, reading, 6.16).ok).toBe(false);
  });
});
