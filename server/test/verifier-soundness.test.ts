import { afterEach, describe, it, expect, vi } from "vitest";
import {
  CLAIM_AMOUNT_SHANNONS,
  moleculeEncodeScript,
  scriptLockHash,
  verifyClaimTxOutputs,
  type ClaimTxOutput,
} from "../../client/src/lib/claimTx.ts";
import { ZONE_ORDER, pickZoneEntry, compareRainfall, windowSourceUrl } from "../../client/src/lib/weatherCheck.ts";
// @ts-expect-error plain JS CLI without type declarations
import { verifyOpenMeteoRainfall, windowSourceUrl as cliWindowSourceUrl } from "../../scripts/reverify.mjs";
import { ZONES, liveReading, resetWeatherCache } from "../src/weather.ts";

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

describe("Check #5: live policies are re-derived with the rule that settled them", () => {
  afterEach(() => { vi.unstubAllGlobals(); resetWeatherCache(); });

  // South Jakarta, WIB. 5 mm falls before the cover starts at 10:00; the window itself gets 2.4 mm.
  const RAIN: Record<string, number | null> = {
    "2026-12-24T09:15": 1, "2026-12-24T09:30": 3, "2026-12-24T09:45": 1, "2026-12-24T10:00": 0.3, "2026-12-24T10:15": 1.2, "2026-12-24T10:30": 0.9, "2026-12-24T10:45": 4,
  };
  const at = (wib: string) => new Date("2026-12-24T" + wib + ":00+07:00").toISOString();
  const live30 = { windowMode: "live_30m", windowStart: at("10:00"), windowEnd: at("10:30") };
  const sourceUrl = "https://api.open-meteo.com/v1/forecast?latitude=" + ZONES.map((z) => z.lat).join(",") + "&longitude=" + ZONES.map((z) => z.lon).join(",") + "&minutely_15=precipitation&past_minutely_15=8&timezone=Asia%2FJakarta";
  const readingAt = (wib: string) => ({ zoneId: "jkt-south", source: "open-meteo-forecast", observedAt: "2026-12-24T" + wib + ":00+07:00" });
  const jakarta = (rain = RAIN) => ({ utc_offset_seconds: 25200, minutely_15: { time: Object.keys(rain), precipitation: Object.values(rain) } });
  const gmt = (rain = RAIN) => ({ utc_offset_seconds: 0, minutely_15: { time: Object.keys(rain).map((t) => new Date(t + ":00+07:00").toISOString().slice(0, 16)), precipitation: Object.values(rain) } });
  const respond = (body: unknown, status = 200) => {
    const f = vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", f);
    return f;
  };

  /** Runs the browser rule and the CLI on the same data, requires the same verdict, and returns it. */
  async function both(entry: object, observed: string, attested: number, win: { windowMode: string; windowStart: string; windowEnd: string } = live30) {
    const web = compareRainfall(entry, sourceUrl, readingAt(observed), attested, win);
    respond(win.windowMode === "live_30m" ? entry : ZONES.map(() => entry));
    const cli = await verifyOpenMeteoRainfall(sourceUrl, { zoneId: "jkt-south", rainfallMm: attested }, readingAt(observed), win);
    const verdict = (r: { ok: boolean }, na?: boolean) => (r.ok ? "pass" : na ? "na" : "fail");
    const v = verdict(web, "unavailable" in web && web.unavailable);
    expect(verdict(cli, cli.na)).toBe(v);
    return { v, mm: web.fetchedMm };
  }

  it("excludes rain before the window and counts the slots exactly on both bounds", async () => {
    expect(await both(gmt(), "10:30", 2.4)).toEqual({ v: "pass", mm: 2.4 });
    expect(await both(jakarta(), "10:30", 2.4)).toEqual({ v: "pass", mm: 2.4 });
    expect((await both(gmt(), "10:30", 5.4)).v).toBe("fail"); // the old last-hour sum
  });

  it("excludes slots outside a window that does not start on a quarter hour", async () => {
    const win = { ...live30, windowStart: at("10:03"), windowEnd: at("10:33") };
    expect(await both(gmt(), "10:30", 2.1, win)).toEqual({ v: "pass", mm: 2.1 });
  });

  it("excludes slots after the observation when the policy settled early", async () => {
    expect(await both(gmt(), "10:15", 1.5)).toEqual({ v: "pass", mm: 1.5 });
  });

  it("agrees with the server's own settlement reading", async () => {
    const raw = { ...jakarta(), current: { time: "2026-12-24T10:30", temperature_2m: 27, weather_code: 61 }, hourly: { time: [], precipitation: [], precipitation_probability: [] } };
    respond(ZONES.map(() => raw));
    const settled = await liveReading("jkt-south", { start: live30.windowStart, end: live30.windowEnd });
    expect(settled.rainfallMm).toBe(2.4);
    expect(compareRainfall(gmt(), settled.sourceUrl, settled, settled.rainfallMm, live30).ok).toBe(true);
  });

  it("FAILS a value that really differs, at the same 0.05 mm tolerance", async () => {
    expect((await both(gmt(), "10:30", 2.44)).v).toBe("pass");
    expect((await both(gmt(), "10:30", 2.46)).v).toBe("fail");
    expect((await both(gmt({ ...RAIN, "2026-12-24T10:15": 0.2 }), "10:30", 2.4)).v).toBe("fail");
  });

  it("is neither pass nor fail when a needed slot is missing, null or unreachable", async () => {
    const { ["2026-12-24T10:15"]: _gone, ...partial } = RAIN;
    expect((await both(gmt(partial), "10:30", 1.2)).v).toBe("na");
    expect((await both(gmt({ ...RAIN, "2026-12-24T10:15": null }), "10:30", 1.2)).v).toBe("na");
    expect((await both(gmt({}), "10:30", 0)).v).toBe("na");
    respond({ error: true, reason: "out of allowed range" }, 400);
    const cli = await verifyOpenMeteoRainfall(sourceUrl, { zoneId: "jkt-south", rainfallMm: 2.4 }, readingAt("10:30"), live30);
    expect([cli.ok, cli.na]).toEqual([false, true]);
  });

  it("requests the policy's own window for its own zone, identically in browser and CLI", async () => {
    const win = { ...live30, windowStart: at("10:03"), windowEnd: at("10:33") };
    const url = windowSourceUrl(sourceUrl, "bdg-dago", win);
    const z = ZONES.find((x) => x.id === "bdg-dago")!;
    expect(url).toBe("https://api.open-meteo.com/v1/forecast?latitude=" + z.lat + "&longitude=" + z.lon + "&minutely_15=precipitation&start_minutely_15=2026-12-24T03:00&end_minutely_15=2026-12-24T03:45&timezone=GMT");
    expect(cliWindowSourceUrl(sourceUrl, "bdg-dago", win)).toBe(url);
    expect(windowSourceUrl(sourceUrl, "nowhere", win)).toBeNull();
    const f = respond(gmt());
    await verifyOpenMeteoRainfall(sourceUrl, { zoneId: "jkt-south", rainfallMm: 2.4 }, readingAt("10:30"), live30);
    expect(f.mock.calls[0][0]).toBe(windowSourceUrl(sourceUrl, "jkt-south", live30));
  });

  it("keeps the last-hour rule for the 60-second mode, on the stored source URL", async () => {
    const demo = { windowMode: "demo_60s", windowStart: at("10:29"), windowEnd: at("10:30") };
    expect(await both(jakarta(), "10:30", 3.4, demo)).toEqual({ v: "pass", mm: 3.4 });
    expect((await both(jakarta(), "10:30", 0.9, demo)).v).toBe("fail");
    expect((await both(jakarta(), "13:00", 3.4, demo)).v).toBe("fail"); // rolled out of the stored URL, as before
  });

  it("keeps the archive rule whatever the policy window says", async () => {
    const url = "https://archive-api.open-meteo.com/v1/archive?latitude=1";
    const reading = { observedAt: "2020-01-01T04:00:00+07:00", replay: { hourLocal: "2020-01-01T04:00" }, source: "open-meteo-archive" };
    const entry = { hourly: { time: ["2020-01-01T04:00"], precipitation: [6.1] } };
    respond(ZONES.map(() => entry));
    const win = { ...live30, windowMode: "replay_monsoon" };
    expect(compareRainfall(entry, url, reading, 6.1, win).ok).toBe(true);
    expect((await verifyOpenMeteoRainfall(url, { zoneId: "jkt-south", rainfallMm: 6.1 }, reading, null)).ok).toBe(true);
    expect((await verifyOpenMeteoRainfall(url, { zoneId: "jkt-south", rainfallMm: 21.9 }, reading, null)).ok).toBe(false);
  });
});
