import { CONFIG } from "./env.ts";
import { recordEvent } from "./fiber.ts";
import type { Zone, WeatherReading, ReplayInfo, ZoneHourly } from "../../shared/types.ts";

export const ZONES = [
  { id: "jkt-south", name: "South Jakarta (Kemang)", city: "Jakarta", lat: -6.2607, lon: 106.8133 },
  { id: "jkt-central", name: "Central Jakarta (Sudirman)", city: "Jakarta", lat: -6.2088, lon: 106.8225 },
  { id: "jkt-west", name: "West Jakarta (Grogol)", city: "Jakarta", lat: -6.1674, lon: 106.7897 },
  { id: "jkt-north", name: "North Jakarta (Pluit)", city: "Jakarta", lat: -6.1186, lon: 106.7916 },
  { id: "bdg-dago", name: "Bandung (Dago)", city: "Bandung", lat: -6.8851, lon: 107.6138 },
  { id: "sby-gubeng", name: "Surabaya (Gubeng)", city: "Surabaya", lat: -7.2654, lon: 112.752 },
] as const;
export type ZoneDef = (typeof ZONES)[number];
export const zoneById = (id: string) => ZONES.find((z) => z.id === id);

// Real historical days (Open-Meteo Archive, ERA5 reanalysis). Monsoon = Jakarta New Year 2020 flood; dry = mid dry season 2023.
export const REPLAY_DATES = { monsoon: "2020-01-01", dry: "2023-08-15" } as const;

const TZ = "Asia%2FJakarta";
const localIso = (t: string) => t + ":00+07:00";
const latlon = () => ({ lat: ZONES.map((z) => z.lat).join(","), lon: ZONES.map((z) => z.lon).join(",") });

async function getJson(url: string, label: string): Promise<any> {
  const t0 = performance.now(); const ts = new Date().toISOString();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    const j: any = await r.json();
    if (!r.ok || j?.error) throw new Error("HTTP " + r.status + " " + (j?.reason ?? ""));
    recordEvent({ ts, node: "open-meteo", method: label, durationMs: Math.round(performance.now() - t0), ok: true, request: { url }, response: { points: Array.isArray(j) ? j.length : 1 } });
    return j;
  } catch (e: any) {
    recordEvent({ ts, node: "open-meteo", method: label, durationMs: Math.round(performance.now() - t0), ok: false, request: { url }, response: null, error: String(e?.message ?? e) });
    throw e;
  }
}

// ---------- live forecast (cached 60 s, falls back to the last real reading) ----------
let liveCache: { at: number; fetchedAt: string; url: string; data: any[] } | null = null;
let inflight: Promise<void> | null = null;
/** Reset in-memory weather caches (used by unit tests for deterministic isolation). */
export function resetWeatherCache() {
  liveCache = null;
  inflight = null;
  replayCache.clear();
}
async function refreshLive() {
  const { lat, lon } = latlon();
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon +
    "&current=temperature_2m,precipitation,weather_code&minutely_15=precipitation&past_minutely_15=8&forecast_minutely_15=4" +
    "&hourly=precipitation,precipitation_probability&forecast_hours=6&timezone=" + TZ;
  const j = await getJson(url, "forecast");
  liveCache = { at: Date.now(), fetchedAt: new Date().toISOString(), url, data: Array.isArray(j) ? j : [j] };
}
async function live(): Promise<{ stale: boolean } & NonNullable<typeof liveCache>> {
  if (!liveCache || Date.now() - liveCache.at > 60_000) {
    inflight ??= refreshLive().finally(() => { inflight = null; });
    try { await inflight; } catch (e) { if (!liveCache) throw e; return { ...liveCache, stale: true }; }
  }
  return { ...liveCache!, stale: false };
}

/** Dynamic premium: payout * P(rain next hour) * 1.15 loading, clamped to 5..28 CKB; 7 when probability is unknown. */
export function premiumFor(rainProbPct: number | null): number {
  if (rainProbPct === null || !Number.isFinite(rainProbPct)) return CONFIG.premiumCkb;
  return Math.max(5, Math.min(28, Math.round(CONFIG.payoutCkb * (rainProbPct / 100) * 1.15)));
}

/** Sum of 15-minute values whose timestamps fall inside [startMs, endMs] (observed points only). */
function windowSum(raw: any, startMs: number, endMs: number): number {
  const times: string[] = raw.minutely_15?.time ?? [];
  const vals: number[] = raw.minutely_15?.precipitation ?? [];
  let sum = 0;
  times.forEach((t, i) => {
    if (t > raw.current.time) return;
    const ms = Date.parse(localIso(t));
    if (ms >= startMs && ms <= endMs) sum += Number(vals[i] ?? 0);
  });
  return Math.round(sum * 100) / 100;
}

function zoneLive(raw: any) {
  const cur = raw.current;
  const times: string[] = raw.minutely_15?.time ?? [];
  const vals: number[] = raw.minutely_15?.precipitation ?? [];
  const pts = times.map((t, i) => ({ time: localIso(t), mm: Number(vals[i] ?? 0), raw: t })).filter((p) => p.raw <= cur.time);
  const last4 = pts.slice(-4);
  const rainLastHourMm = Math.round(last4.reduce((a, p) => a + p.mm, 0) * 100) / 100;
  const forecast: ZoneHourly[] = (raw.hourly?.time ?? []).map((t: string, i: number) => ({
    time: localIso(t), precipitationMm: Number(raw.hourly.precipitation[i] ?? 0), probability: raw.hourly.precipitation_probability?.[i] ?? null }));
  const nextHour = forecast.slice(0, 2).map((f) => f.probability).filter((x): x is number => typeof x === "number");
  const rainProbPct = nextHour.length ? Math.max(...nextHour) : null;
  return { rainProbPct, rainLastHourMm, precip15m: last4.map(({ time, mm }) => ({ time, mm })), temperatureC: cur.temperature_2m ?? null,
    weatherCode: cur.weather_code ?? null, observedAt: localIso(cur.time), forecast };
}

export async function getZones(): Promise<Zone[]> {
  let L: Awaited<ReturnType<typeof live>> | null = null;
  try { L = await live(); } catch { L = null; }
  return ZONES.map((z, i) => {
    if (!L) return { ...z, current: null, forecast: [], raining: false, salesOpen: false, premiumCkb: CONFIG.premiumCkb, rainProbPct: null, source: "open-meteo-forecast" as const, fetchedAt: null, stale: true };
    const zl = zoneLive(L.data[i]);
    const raining = zl.rainLastHourMm >= CONFIG.thresholdMm;
    const { forecast, rainProbPct, ...current } = zl;
    return { ...z, current, forecast, raining, salesOpen: !raining, premiumCkb: premiumFor(rainProbPct), rainProbPct, source: "open-meteo-forecast" as const, fetchedAt: L.fetchedAt, stale: L.stale };
  });
}

/** Live reading. With a window, rainfallMm is the cumulative rain inside [start,end]; otherwise the last hour. */
export async function liveReading(zoneId: string, win?: { start: string; end: string }): Promise<WeatherReading> {
  const i = ZONES.findIndex((z) => z.id === zoneId);
  if (i < 0) throw new Error("Unknown zone " + zoneId);
  const L = await live();
  const zl = zoneLive(L.data[i]);
  const rainfallMm = win ? windowSum(L.data[i], Date.parse(win.start), Date.parse(win.end)) : zl.rainLastHourMm;
  return { zoneId, rainfallMm, thresholdMm: CONFIG.thresholdMm, source: "open-meteo-forecast", isReplay: false,
    observedAt: zl.observedAt, fetchedAt: L.fetchedAt, sourceUrl: L.url, ...(L.stale ? { stale: true } : {}) };
}

/** Zone premium (CKB) as currently priced, falling back to the base premium. */
export async function zonePremium(zoneId: string): Promise<number> {
  try { const z = (await getZones()).find((x) => x.id === zoneId); return z?.premiumCkb ?? CONFIG.premiumCkb; } catch { return CONFIG.premiumCkb; }
}

// ---------- historical replay (Open-Meteo Archive; real data, labelled isReplay) ----------
const replayCache = new Map<string, { url: string; data: any[] }>();
async function archive(kind: "monsoon" | "dry") {
  const hit = replayCache.get(kind); if (hit) return hit;
  const d = REPLAY_DATES[kind]; const { lat, lon } = latlon();
  const url = "https://archive-api.open-meteo.com/v1/archive?latitude=" + lat + "&longitude=" + lon + "&start_date=" + d + "&end_date=" + d + "&hourly=precipitation&timezone=" + TZ;
  const j = await getJson(url, "archive");
  const v = { url, data: Array.isArray(j) ? j : [j] };
  replayCache.set(kind, v);
  return v;
}

/** Wettest hour of the historical day at the zone grid point. */
export async function replayInfo(zoneId: string, kind: "monsoon" | "dry"): Promise<ReplayInfo> {
  const i = ZONES.findIndex((z) => z.id === zoneId);
  if (i < 0) throw new Error("Unknown zone " + zoneId);
  const a = await archive(kind);
  const h = a.data[i].hourly; const p: number[] = h.precipitation.map(Number);
  const max = Math.max(...p); const idx = p.indexOf(max);
  return { kind, date: REPLAY_DATES[kind], hourLocal: h.time[idx], rainfallMm: max, sourceUrl: a.url };
}

export async function replayReading(zoneId: string, kind: "monsoon" | "dry"): Promise<WeatherReading> {
  const r = await replayInfo(zoneId, kind);
  return { zoneId, rainfallMm: r.rainfallMm, thresholdMm: CONFIG.thresholdMm, source: "open-meteo-archive", isReplay: true,
    observedAt: localIso(r.hourLocal), fetchedAt: new Date().toISOString(), sourceUrl: r.sourceUrl, replay: r };
}
