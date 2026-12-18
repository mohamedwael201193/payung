import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { randomBytes } from "@noble/hashes/utils.js";
import { ccc } from "@ckb-ccc/core";
import { setupTestEnv } from "./_test-env.ts";

const envHandle = setupTestEnv("policy-claim-security");

const mockHotWalletCkb = vi.fn<() => Promise<number | null>>(async () => 5000);
const mockSendPayoutClaim = vi.fn<
  (to: string, amountCkb: number, policyId: string) => Promise<{ txHash: string; feeCkb: number }>
>(async () => ({ txHash: "0x" + "ab".repeat(32), feeCkb: 0.001 }));

vi.mock("../src/ckb.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/ckb.ts")>();
  return {
    ...actual,
    hotWalletCkb: (...args: Parameters<typeof actual.hotWalletCkb>) => mockHotWalletCkb(...args),
    sendPayoutClaim: (...args: Parameters<typeof actual.sendPayoutClaim>) => mockSendPayoutClaim(...args),
  };
});

const mockFiber = {
  newInvoice: vi.fn(),
  sendPayment: vi.fn(),
  getInvoice: vi.fn(),
  getPayment: vi.fn(),
  settleInvoice: vi.fn(),
  cancelInvoice: vi.fn(),
};
const mockPayoutChannel = vi.fn();

vi.mock("../src/fiber.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/fiber.ts")>();
  return {
    ...actual,
    fiber: { ...actual.fiber, ...mockFiber },
    payoutChannel: (...args: Parameters<typeof actual.payoutChannel>) => mockPayoutChannel(...args),
  };
});

const mockReplayReading = vi.fn();
const mockLiveReading = vi.fn();

vi.mock("../src/weather.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/weather.ts")>();
  return {
    ...actual,
    replayReading: (...args: Parameters<typeof actual.replayReading>) => mockReplayReading(...args),
    liveReading: (...args: Parameters<typeof actual.liveReading>) => mockLiveReading(...args),
  };
});

const { db, closeDb } = await import("../src/db.ts");
const { h, merkleRoot, ORACLE_PUBKEY, verifyAttestation } = await import("../src/oracle.ts");
const { parseFiberInvoice, encodeBech32m } = await import("../src/fiber.ts");
const {
  buyPolicy,
  resolvePolicy,
  claimPolicy,
  getPolicy,
  savePolicy,
  getStats,
  ApiError,
  CLAIM_MAX_PER_IP_HOUR,
  CLAIM_DAILY_REPLAY_CAP,
} = await import("../src/policies.ts");
const { ckbToHex } = await import("../src/env.ts");

afterAll(() => {
  closeDb();
  envHandle.cleanup();
});

// Generate real canonical CKB testnet (ckt1...) and mainnet (ckb1...) addresses offline via @ckb-ccc/core
const sampleLockScript = ccc.Script.from({
  codeHash: "0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8",
  hashType: "type",
  args: "0x11223344556677889900aabbccddeeff11223344",
});
const VALID_TESTNET_ADDR = ccc.Address.fromScript(sampleLockScript, new ccc.ClientPublicTestnet()).toString();
const VALID_MAINNET_ADDR = ccc.Address.fromScript(sampleLockScript, new ccc.ClientPublicMainnet()).toString();
const EXPECTED_LOCK_HASH = sampleLockScript.hash();

let epochSeq = 1;
function seedConfirmedEpoch() {
  const epochId = epochSeq++;
  const preimages = Array.from({ length: 64 }, () => randomBytes(32));
  const hashes = preimages.map((p) => h(sha256(p)));
  const root = merkleRoot(hashes);
  const anchorTx = "0x" + String(epochId).padStart(64, "0");
  db.prepare(
    "INSERT INTO epochs (epoch_id, merkle_root, oracle_pubkey, anchor_tx_hash, confirmed, created_at) VALUES (?,?,?,?,1,?)",
  ).run(epochId, root, ORACLE_PUBKEY, anchorTx, new Date().toISOString());
  const ins = db.prepare("INSERT INTO slots (epoch_id, idx, preimage, payment_hash) VALUES (?,?,?,?)");
  preimages.forEach((p, idx) => ins.run(epochId, idx, h(p), hashes[idx]));
}

function resetMocks() {
  vi.clearAllMocks();
  mockHotWalletCkb.mockResolvedValue(5000);
  mockSendPayoutClaim.mockImplementation(async (_to, _amt, id) => ({
    txHash: h(sha256(new TextEncoder().encode("claim-tx-" + id + "-" + Math.random()))),
    feeCkb: 0.001,
  }));
  mockPayoutChannel.mockResolvedValue({
    channel_id: "0x" + "aa".repeat(32),
    state: { state_name: "ChannelReady" },
    local_balance: ckbToHex(1500),
    remote_balance: ckbToHex(1000),
    offered_tlc_balance: "0x0",
    received_tlc_balance: "0x0",
  });
  mockFiber.newInvoice.mockImplementation(async (role: string, params: any) => {
    const ph = params.payment_hash ?? h(sha256(randomBytes(32)));
    const inv = encodeBech32m("fibt", [1, 2, 3, 4, 5, 6, 7, 8]);
    return { invoice_address: inv, invoice: { data: { payment_hash: ph, role } } };
  });
  mockFiber.sendPayment.mockResolvedValue({ status: "Inflight" });
  mockFiber.getInvoice.mockResolvedValue({ status: "Received" });
  mockFiber.getPayment.mockResolvedValue({ status: "Success" });
  mockFiber.settleInvoice.mockResolvedValue({});
  mockFiber.cancelInvoice.mockResolvedValue({});
  mockReplayReading.mockImplementation(async (zoneId: string, kind: "monsoon" | "dry") => ({
    zoneId,
    rainfallMm: kind === "monsoon" ? 18.5 : 0.0,
    thresholdMm: 2.0,
    source: "open-meteo-archive",
    isReplay: true,
    observedAt: "2020-01-01T04:00:00+07:00",
    fetchedAt: new Date().toISOString(),
    sourceUrl: "https://archive-api.open-meteo.com/v1/archive?test=1",
  }));
  mockLiveReading.mockImplementation(async (zoneId: string) => ({
    zoneId,
    rainfallMm: 0.2,
    thresholdMm: 2.0,
    source: "open-meteo-forecast",
    isReplay: false,
    observedAt: new Date().toISOString(),
    fetchedAt: new Date().toISOString(),
    sourceUrl: "https://api.open-meteo.com/v1/forecast?test=1",
  }));
}

function makePaidPolicy(overrides: Partial<import("../../shared/types.ts").Policy> = {}) {
  const id = "PYG-" + h(randomBytes(4)).slice(2).toUpperCase();
  const now = new Date().toISOString();
  const p: import("../../shared/types.ts").Policy = {
    id,
    zoneId: "jkt-central",
    zoneName: "Central Jakarta (Sudirman)",
    riderName: "Test Rider",
    windowMode: "replay_monsoon",
    status: "PAID",
    premiumCkb: 7,
    payoutCkb: 65,
    thresholdMm: 2.0,
    createdAt: now,
    windowStart: now,
    windowEnd: now,
    epochId: 1,
    slotIndex: 0,
    paymentHash: h(sha256(randomBytes(32))),
    merkleRoot: h(sha256(randomBytes(32))),
    anchorTxHash: "0x" + "01".repeat(32),
    hubInvoice: encodeBech32m("fibt", [1, 2, 3, 4, 5, 6, 7, 8]),
    premiumPaymentHash: h(sha256(randomBytes(32))),
    lockedAt: now,
    lockLatencyMs: 42,
    resolvedAt: now,
    outcome: "RAIN",
    reading: null,
    settledInMs: 120,
    preimage: h(randomBytes(32)),
    attestation: null,
    isReplay: true,
    pinned: false,
    payoutAddress: null,
    payoutLockHash: null,
    claimTxHash: null,
    claimedAt: null,
    ...overrides,
  };
  savePolicy(p);
  return p;
}

describe("Policy lifecycle, Fiber invoice validation & L1 claim security guards", () => {
  beforeEach(() => {
    db.exec("DELETE FROM l1_claims; DELETE FROM policies; DELETE FROM slots; DELETE FROM epochs;");
    seedConfirmedEpoch();
    resetMocks();
  });

  it("rolls back held payout and persists VOID policy if Fiber premium payment fails", async () => {
    // 1st sendPayment (insurer payout lock) succeeds; 2nd sendPayment (hub premium) throws
    mockFiber.sendPayment
      .mockResolvedValueOnce({ status: "Inflight" })
      .mockRejectedValueOnce(new Error("insufficient hub balance"));

    let voidedId = "";
    await expect(
      buyPolicy({ zoneId: "jkt-central", windowMode: "replay_monsoon" }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(502);
      expect(err.body.error).toBe("PREMIUM_FAILED_ROLLED_BACK");
      voidedId = err.body.policyId;
      return true;
    });

    expect(mockFiber.cancelInvoice).toHaveBeenCalledTimes(1);
    const saved = getPolicy(voidedId);
    expect(saved?.status).toBe("VOID");
    expect(saved?.note).toContain("rollback");
  });

  it("cancels held invoice and throws 502 PAYOUT_LOCK_FAILED if insurer send_payment fails", async () => {
    mockFiber.sendPayment.mockRejectedValueOnce(new Error("channel offline"));
    await expect(
      buyPolicy({ zoneId: "jkt-central", windowMode: "replay_monsoon" }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(502);
      expect(err.body.error).toBe("PAYOUT_LOCK_FAILED");
      return true;
    });
    expect(mockFiber.cancelInvoice).toHaveBeenCalledTimes(1);
  });

  it("rejects buyPolicy with invalid payoutAddress (400 INVALID_PAYOUT_ADDRESS)", async () => {
    await expect(
      buyPolicy({ zoneId: "jkt-central", windowMode: "replay_monsoon", payoutAddress: VALID_MAINNET_ADDR }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.body.error).toBe("INVALID_PAYOUT_ADDRESS");
      return true;
    });
    expect(mockFiber.newInvoice).not.toHaveBeenCalled();
  });

  it("binds valid ckt1 payoutAddress at buy time and produces PAYUNG-ATTEST-v2 on resolve", async () => {
    const { policy } = await buyPolicy({
      zoneId: "jkt-central",
      windowMode: "replay_monsoon",
      payoutAddress: VALID_TESTNET_ADDR,
    });
    expect(policy.payoutAddress).toBe(VALID_TESTNET_ADDR);
    expect(policy.payoutLockHash).toBe(EXPECTED_LOCK_HASH);

    const resolved = await resolvePolicy(policy.id);
    expect(resolved.policy.status).toBe("PAID");
    expect(resolved.policy.attestation?.message.startsWith("PAYUNG-ATTEST-v2|")).toBe(true);
    expect(resolved.policy.attestation?.message).toContain(EXPECTED_LOCK_HASH);
    expect(await verifyAttestation(resolved.policy.attestation!)).toBe(true);
  });

  it("resolvePolicy is idempotent on already-settled policies (no second Fiber settle)", async () => {
    const { policy } = await buyPolicy({ zoneId: "jkt-central", windowMode: "replay_monsoon" });
    const first = await resolvePolicy(policy.id);
    expect(first.policy.status).toBe("PAID");
    expect(mockFiber.settleInvoice).toHaveBeenCalledTimes(1);

    const second = await resolvePolicy(policy.id);
    expect(second.policy.status).toBe("PAID");
    expect(second.rpcTrace).toEqual([]);
    expect(mockFiber.settleInvoice).toHaveBeenCalledTimes(1);
  });

  it("prevents concurrent double-resolve race (only one settleInvoice executes)", async () => {
    const { policy } = await buyPolicy({ zoneId: "jkt-central", windowMode: "replay_monsoon" });
    mockFiber.settleInvoice.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 60));
      return {};
    });

    const results = await Promise.allSettled([resolvePolicy(policy.id), resolvePolicy(policy.id)]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ApiError);
    expect((rejected[0] as PromiseRejectedResult).reason.status).toBe(409);
    expect((rejected[0] as PromiseRejectedResult).reason.body.error).toBe("RESOLVE_IN_PROGRESS");
    expect(mockFiber.settleInvoice).toHaveBeenCalledTimes(1);
  });

  it("validates canonical fibt1 Bech32m testnet Fiber invoices and rejects bad checksums or mainnet HRP", () => {
    const valid = encodeBech32m("fibt", [1, 15, 22, 0, 31, 4, 9, 12]);
    const validWithAmt = encodeBech32m("fibt6500000000", [1, 15, 22, 0, 31, 4, 9, 12]);
    expect(parseFiberInvoice(valid)).toMatchObject({ hrp: "fibt", currency: "fibt", amountRaw: null });
    expect(parseFiberInvoice(validWithAmt)).toMatchObject({ hrp: "fibt6500000000", currency: "fibt", amountRaw: "6500000000" });

    // Tamper last char -> checksum mismatch
    const badChecksum = valid.slice(0, -1) + (valid.endsWith("q") ? "p" : "q");
    expect(() => parseFiberInvoice(badChecksum)).toThrow(/checksum/i);

    // Mainnet fibb HRP rejected
    const mainnetInv = encodeBech32m("fibb", [1, 15, 22, 0, 31, 4, 9, 12]);
    expect(() => parseFiberInvoice(mainnetInv)).toThrow(/testnet/i);

    // Mixed case rejected
    expect(() => parseFiberInvoice(valid.slice(0, 2).toUpperCase() + valid.slice(2))).toThrow(/mixed case/i);
  });

  it("accepts valid ckt1 payoutAddress on claimPolicy, sends 65 CKB L1 tx, and records l1_claims", async () => {
    const p = makePaidPolicy();
    const res = await claimPolicy(p.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: "10.0.0.1" });
    expect(res.ok).toBe(true);
    expect(res.amountCkb).toBe(65);
    expect(res.payoutAddress).toBe(VALID_TESTNET_ADDR);
    expect(res.payoutLockHash).toBe(EXPECTED_LOCK_HASH);
    expect(res.explorerUrl).toContain(res.claimTxHash);
    expect(mockSendPayoutClaim).toHaveBeenCalledTimes(1);
    expect(mockSendPayoutClaim).toHaveBeenCalledWith(VALID_TESTNET_ADDR, 65, p.id);

    const updated = getPolicy(p.id)!;
    expect(updated.claimTxHash).toBe(res.claimTxHash);
    expect(updated.claimedAt).toBe(res.claimedAt);
  });

  it("rejects mainnet ckb1 address on claimPolicy with 400 INVALID_PAYOUT_ADDRESS", async () => {
    const p = makePaidPolicy();
    await expect(
      claimPolicy(p.id, { payoutAddress: VALID_MAINNET_ADDR }, { clientIp: "10.0.0.2" }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.body.error).toBe("INVALID_PAYOUT_ADDRESS");
      return true;
    });
    expect(mockSendPayoutClaim).not.toHaveBeenCalled();
  });

  it("rejects garbage address string on claimPolicy with 400 INVALID_PAYOUT_ADDRESS", async () => {
    const p = makePaidPolicy();
    await expect(
      claimPolicy(p.id, { payoutAddress: "ckt1not-a-valid-bech32m-address!!!" }, { clientIp: "10.0.0.2" }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.body.error).toBe("INVALID_PAYOUT_ADDRESS");
      return true;
    });
  });

  it("rejects claimPolicy without payoutAddress on an unbound policy (400 PAYOUT_ADDRESS_REQUIRED)", async () => {
    const p = makePaidPolicy({ payoutAddress: null });
    await expect(claimPolicy(p.id, {}, { clientIp: "10.0.0.2" })).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.body.error).toBe("PAYOUT_ADDRESS_REQUIRED");
      return true;
    });
  });

  it("rejects claimPolicy on ACTIVE and CANCELLED policies with 400 POLICY_NOT_PAID", async () => {
    const active = makePaidPolicy({ status: "ACTIVE" });
    const cancelled = makePaidPolicy({ status: "CANCELLED" });

    for (const pol of [active, cancelled]) {
      await expect(
        claimPolicy(pol.id, { payoutAddress: VALID_TESTNET_ADDR }),
      ).rejects.toSatisfy((err: any) => {
        expect(err).toBeInstanceOf(ApiError);
        expect(err.status).toBe(400);
        expect(err.body.error).toBe("POLICY_NOT_PAID");
        return true;
      });
    }
    expect(mockSendPayoutClaim).not.toHaveBeenCalled();
  });

  it("rejects claimPolicy on non-existent policy with 404 POLICY_NOT_FOUND", async () => {
    await expect(
      claimPolicy("PYG-DOESNOTEXIST", { payoutAddress: VALID_TESTNET_ADDR }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(404);
      expect(err.body.error).toBe("POLICY_NOT_FOUND");
      return true;
    });
  });

  it("rejects duplicate claimPolicy with 409 ALREADY_CLAIMED including claimTxHash", async () => {
    const p = makePaidPolicy();
    const first = await claimPolicy(p.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: "10.0.0.3" });

    await expect(
      claimPolicy(p.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: "10.0.0.3" }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(409);
      expect(err.body.error).toBe("ALREADY_CLAIMED");
      expect(err.body.claimTxHash).toBe(first.claimTxHash);
      expect(err.body.explorerUrl).toContain(first.claimTxHash);
      return true;
    });
    expect(mockSendPayoutClaim).toHaveBeenCalledTimes(1);
  });

  it("serializes concurrent double-claim requests so ONLY 1 L1 transaction is ever broadcast", async () => {
    const p = makePaidPolicy();
    mockSendPayoutClaim.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 60));
      return { txHash: "0x" + "cd".repeat(32), feeCkb: 0.001 };
    });

    const results = await Promise.allSettled([
      claimPolicy(p.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: "10.0.0.4" }),
      claimPolicy(p.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: "10.0.0.4" }),
      claimPolicy(p.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: "10.0.0.4" }),
    ]);

    const ok = results.filter((r) => r.status === "fulfilled");
    const err = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(err).toHaveLength(2);
    for (const r of err) {
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(ApiError);
      expect((r as PromiseRejectedResult).reason.status).toBe(409);
      expect((r as PromiseRejectedResult).reason.body.error).toBe("ALREADY_CLAIMED");
    }
    expect(mockSendPayoutClaim).toHaveBeenCalledTimes(1);
  });

  it("enforces per-IP hourly claim rate limit (5 claims/hr -> 6th returns 429 CLAIM_RATE_LIMITED)", async () => {
    const ip = "203.0.113.42";
    for (let i = 0; i < CLAIM_MAX_PER_IP_HOUR; i++) {
      const p = makePaidPolicy({ isReplay: false });
      await claimPolicy(p.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: ip });
    }
    const sixth = makePaidPolicy({ isReplay: false });
    await expect(
      claimPolicy(sixth.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: ip }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(429);
      expect(err.body.error).toBe("CLAIM_RATE_LIMITED");
      return true;
    });
    expect(mockSendPayoutClaim).toHaveBeenCalledTimes(CLAIM_MAX_PER_IP_HOUR);
  });

  it("enforces daily UTC replay claim cap (15/day -> 16th returns 429 DAILY_REPLAY_CLAIM_CAP)", async () => {
    for (let i = 0; i < CLAIM_DAILY_REPLAY_CAP; i++) {
      const p = makePaidPolicy({ isReplay: true });
      await claimPolicy(p.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: `198.51.100.${i + 1}` });
    }
    const sixteenth = makePaidPolicy({ isReplay: true });
    await expect(
      claimPolicy(sixteenth.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: "198.51.100.99" }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(429);
      expect(err.body.error).toBe("DAILY_REPLAY_CLAIM_CAP");
      return true;
    });
    expect(mockSendPayoutClaim).toHaveBeenCalledTimes(CLAIM_DAILY_REPLAY_CAP);
  });

  it("fails closed with 503 RESERVE_FLOOR_REACHED when hot-wallet balance minus 65 CKB < 2000 CKB or null", async () => {
    const p1 = makePaidPolicy();
    mockHotWalletCkb.mockResolvedValueOnce(2064); // 2064 - 65 = 1999 < 2000
    await expect(
      claimPolicy(p1.id, { payoutAddress: VALID_TESTNET_ADDR }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(503);
      expect(err.body.error).toBe("RESERVE_FLOOR_REACHED");
      return true;
    });

    const p2 = makePaidPolicy();
    mockHotWalletCkb.mockResolvedValueOnce(null); // RPC unreachable -> fail closed
    await expect(
      claimPolicy(p2.id, { payoutAddress: VALID_TESTNET_ADDR }),
    ).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(503);
      expect(err.body.error).toBe("RESERVE_FLOOR_REACHED");
      return true;
    });
    expect(mockSendPayoutClaim).not.toHaveBeenCalled();
  });

  it("computes accurate aggregate metrics in getStats (counts, percentiles, claims, channel balances)", async () => {
    const p1 = makePaidPolicy({ isReplay: false, settledInMs: 100 });
    const p2 = makePaidPolicy({ isReplay: true, settledInMs: 300 });
    makePaidPolicy({ status: "CANCELLED", isReplay: true, settledInMs: null });
    await claimPolicy(p1.id, { payoutAddress: VALID_TESTNET_ADDR }, { clientIp: "10.1.1.1" });

    const stats = await getStats();
    expect(stats.totalPolicies).toBe(3);
    expect(stats.livePolicies).toBe(1);
    expect(stats.replayPolicies).toBe(2);
    expect(stats.paidPolicies).toBe(2);
    expect(stats.cancelledPolicies).toBe(1);
    expect(stats.activePolicies).toBe(0);
    expect(stats.totalSettledCkb).toBe(130);
    expect(stats.l1ClaimsCount).toBe(1);
    expect(stats.p50SettleMs).toBe(100);
    expect(stats.p95SettleMs).toBe(300);
    expect(stats.channelCapacityCkb).toBe(2500);
    expect(stats.insurerLocalCkb).toBe(1500);
    expect(stats.hubLocalCkb).toBe(1000);
    expect(stats.anchorSlotsTotal).toBe(64);
    expect(p2.status).toBe("PAID");
  });
});
