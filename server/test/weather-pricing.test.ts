import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from "vitest";
import { setupTestEnv } from "./_test-env.ts";

const envHandle = setupTestEnv("weather-pricing");

const {
  ZONES,
  premiumFor,
  getZones,
  liveReading,
  resetWeatherCache,
} = await import("../src/weather.ts");
const { buyPolicy, ApiError } = await import("../src/policies.ts");
const { closeDb } = await import("../src/db.ts");

afterAll(() => {
  closeDb();
  envHandle.cleanup();
});

function mockOpenMeteoResponse(rain15mEach: number, probPct: number | null = 20) {
  return ZONES.map(() => ({
    current: {
      time: "2026-12-18T10:00",
      temperature_2m: 29.5,
      precipitation: rain15mEach,
      weather_code: rain15mEach >= 0.5 ? 63 : 1,
    },
    minutely_15: {
      time: [
        "2026-12-18T09:15",
        "2026-12-18T09:30",
        "2026-12-18T09:45",
        "2026-12-18T10:00",
      ],
      precipitation: [rain15mEach, rain15mEach, rain15mEach, rain15mEach],
    },
    hourly: {
      time: ["2026-12-18T10:00", "2026-12-18T11:00"],
      precipitation: [rain15mEach * 4, rain15mEach * 4],
      precipitation_probability: [probPct, probPct],
    },
  }));
}

function mockOpenMeteoExactLastHour(totalMm: number, probPct: number | null = 20) {
  return ZONES.map(() => ({
    current: {
      time: "2026-12-18T10:00",
      temperature_2m: 28.0,
      precipitation: totalMm,
      weather_code: totalMm >= 2 ? 65 : 2,
    },
    minutely_15: {
      time: [
        "2026-12-18T09:15",
        "2026-12-18T09:30",
        "2026-12-18T09:45",
        "2026-12-18T10:00",
      ],
      precipitation: [0, 0, 0, totalMm],
    },
    hourly: {
      time: ["2026-12-18T10:00", "2026-12-18T11:00"],
      precipitation: [totalMm, 0],
      precipitation_probability: [probPct, probPct],
    },
  }));
}

describe("Weather threshold boundaries, dynamic pricing & fail-closed guards", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetWeatherCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("treats 1.99 mm as DRY (salesOpen: true, raining: false)", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(mockOpenMeteoExactLastHour(1.99)), { status: 200 })) as any;
    const zones = await getZones();
    const central = zones.find((z) => z.id === "jkt-central")!;
    expect(central.current?.rainLastHourMm).toBe(1.99);
    expect(central.raining).toBe(false);
    expect(central.salesOpen).toBe(true);
  });

  it("treats exact 2.00 mm threshold as RAIN (salesOpen: false, raining: true)", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(mockOpenMeteoExactLastHour(2.0)), { status: 200 })) as any;
    const zones = await getZones();
    const central = zones.find((z) => z.id === "jkt-central")!;
    expect(central.current?.rainLastHourMm).toBe(2.0);
    expect(central.raining).toBe(true);
    expect(central.salesOpen).toBe(false);
  });

  it("treats 2.01 mm as RAIN (salesOpen: false, raining: true)", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(mockOpenMeteoExactLastHour(2.01)), { status: 200 })) as any;
    const zones = await getZones();
    const central = zones.find((z) => z.id === "jkt-central")!;
    expect(central.current?.rainLastHourMm).toBe(2.01);
    expect(central.raining).toBe(true);
    expect(central.salesOpen).toBe(false);
  });

  it("clamps dynamic premium to floor 5 CKB at 0% and 5% probability", () => {
    expect(premiumFor(0)).toBe(5);
    expect(premiumFor(5)).toBe(5);
  });

  it("scales dynamic premium linearly with 1.15x loading in mid-range probabilities", () => {
    // 65 * 0.10 * 1.15 = 7.475 -> 7
    expect(premiumFor(10)).toBe(7);
    // 65 * 0.20 * 1.15 = 14.95 -> 15
    expect(premiumFor(20)).toBe(15);
    // 65 * 0.30 * 1.15 = 22.425 -> 22
    expect(premiumFor(30)).toBe(22);
  });

  it("clamps dynamic premium to ceiling 28 CKB at high probabilities (40%..100%)", () => {
    expect(premiumFor(40)).toBe(28);
    expect(premiumFor(60)).toBe(28);
    expect(premiumFor(100)).toBe(28);
  });

  it("keeps dynamic premium strictly within [5, 28] for all integer probabilities 0..100", () => {
    for (let p = 0; p <= 100; p++) {
      const prem = premiumFor(p);
      expect(prem).toBeGreaterThanOrEqual(5);
      expect(prem).toBeLessThanOrEqual(28);
    }
  });

  it("falls back to base 7 CKB premium when probability is null or non-finite", () => {
    expect(premiumFor(null)).toBe(7);
    expect(premiumFor(Number.NaN)).toBe(7);
    expect(premiumFor(Number.POSITIVE_INFINITY)).toBe(7);
  });

  it("clamps out-of-range negative and >100 probabilities safely", () => {
    expect(premiumFor(-25)).toBe(5);
    expect(premiumFor(250)).toBe(28);
  });

  it("sums four 15-minute Open-Meteo buckets for liveReading", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(mockOpenMeteoResponse(0.6, 30)), { status: 200 })) as any;
    const reading = await liveReading("jkt-south");
    expect(reading.rainfallMm).toBe(2.4);
    expect(reading.thresholdMm).toBe(2.0);
    expect(reading.isReplay).toBe(false);
    expect(reading.source).toBe("open-meteo-forecast");
  });

  it("refuses live policy purchase with 409 ZONE_ALREADY_RAINING when rainfall >= 2.00 mm (anti-moral-hazard)", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(mockOpenMeteoExactLastHour(2.0)), { status: 200 })) as any;
    await expect(buyPolicy({ zoneId: "jkt-central", windowMode: "live_30m" })).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(409);
      expect(err.body.error).toBe("ZONE_ALREADY_RAINING");
      expect(err.body.rainfallMm).toBe(2.0);
      return true;
    });
  });

  it("refuses live policy purchase with 409 ZONE_ALREADY_RAINING at 2.01 mm", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(mockOpenMeteoExactLastHour(2.01)), { status: 200 })) as any;
    await expect(buyPolicy({ zoneId: "jkt-central", windowMode: "demo_60s" })).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(409);
      expect(err.body.error).toBe("ZONE_ALREADY_RAINING");
      return true;
    });
  });

  it("fails closed with 503 WEATHER_UNAVAILABLE when Open-Meteo returns HTTP 500 (no synthetic fallback)", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: true, reason: "upstream failure" }), { status: 500 })) as any;
    await expect(buyPolicy({ zoneId: "jkt-central", windowMode: "live_30m" })).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(503);
      expect(err.body.error).toBe("WEATHER_UNAVAILABLE");
      return true;
    });
  });

  it("fails closed with 503 WEATHER_UNAVAILABLE when Open-Meteo times out / throws network error", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    }) as any;
    await expect(buyPolicy({ zoneId: "jkt-south", windowMode: "live_30m" })).rejects.toSatisfy((err: any) => {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(503);
      expect(err.body.error).toBe("WEATHER_UNAVAILABLE");
      return true;
    });
  });

  it("marks all zones salesOpen: false and stale: true when Open-Meteo is unreachable", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    }) as any;
    const zones = await getZones();
    expect(zones).toHaveLength(6);
    for (const z of zones) {
      expect(z.salesOpen).toBe(false);
      expect(z.stale).toBe(true);
      expect(z.current).toBeNull();
      expect(z.premiumCkb).toBe(7);
    }
  });
});
