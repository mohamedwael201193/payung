/**
 * Check #5 helpers: independent Open-Meteo re-fetch.
 *
 * The server requests all six zones in one Open-Meteo call, so a multi-zone response is an array
 * ordered exactly like server/src/weather.ts ZONES. The zone entry is selected strictly by zone id;
 * there is no fallback to another zone. The attested value is compared with the value at the
 * attested timestamp, with a tolerance below 0.05 mm. There is no "closest value" search.
 *
 * scripts/reverify.mjs carries the same rules for the CLI; server/test/verifier-soundness.test.ts
 * runs both on the same data.
 */

export const ZONE_ORDER = ["jkt-south", "jkt-central", "jkt-west", "jkt-north", "bdg-dago", "sby-gubeng"] as const;
export const RAIN_TOLERANCE_MM = 0.05;

export type OmEntry = {
  utc_offset_seconds?: number;
  current?: { time?: string };
  hourly?: { time?: string[]; precipitation?: (number | null)[] };
  minutely_15?: { time?: string[]; precipitation?: (number | null)[] };
};

export type ZonePick = { ok: true; entry: OmEntry; index: number } | { ok: false; error: string };

/** Select the response entry for zoneId. Multi-zone arrays must contain that zone; unknown zones fail. */
export function pickZoneEntry(raw: OmEntry | OmEntry[], zoneId: string | undefined | null): ZonePick {
  if (!Array.isArray(raw)) return { ok: true, entry: raw ?? {}, index: 0 };
  if (!zoneId) return { ok: false, error: "policy zone unknown; cannot select its Open-Meteo series" };
  const idx = (ZONE_ORDER as readonly string[]).indexOf(zoneId);
  if (idx < 0) return { ok: false, error: "unknown zone " + zoneId };
  if (idx >= raw.length || !raw[idx]) return { ok: false, error: "Open-Meteo response has no series for zone " + zoneId };
  return { ok: true, entry: raw[idx], index: idx };
}

/** Cover window of the policy, as listed by GET /api/policies. */
export type PolicyWindow = { windowMode?: string; windowStart?: string; windowEnd?: string };

/** ok: values match. unavailable: no comparison was possible, so this is neither a pass nor a failure. */
export type RainCompare =
  | { ok: boolean; kind: "archive" | "live"; fetchedMm: number; attestedMm: number; at: string; error?: undefined }
  | { ok: false; kind: "archive" | "live" | "none"; error: string; unavailable?: boolean; fetchedMm?: undefined; attestedMm?: number; at?: string };

const num = (v: number | null | undefined) => (typeof v === "number" ? v : 0);
const round2 = (v: number) => Math.round(v * 100) / 100;

const SLOT_MS = 15 * 60_000;
const JAKARTA_OFFSET_S = 7 * 3600;
const FORECAST_API = "https://api.open-meteo.com/v1/forecast";

/**
 * Open-Meteo request for a live_30m policy's own window. The stored sourceUrl only returns the last two
 * hours, so it stops covering the window soon after settlement; start/end_minutely_15 keep it reachable
 * for as long as the forecast API holds the data (about three months). Same coordinates as sourceUrl,
 * for this policy's zone only, in GMT so the requested bounds are unambiguous.
 */
export function windowSourceUrl(sourceUrl: string, zoneId: string | undefined | null, win: PolicyWindow): string | null {
  const idx = (ZONE_ORDER as readonly string[]).indexOf(zoneId ?? "");
  const start = Date.parse(win.windowStart ?? ""), end = Date.parse(win.windowEnd ?? "");
  if (idx < 0 || !Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  let q: URLSearchParams;
  try { q = new URL(sourceUrl).searchParams; } catch { return null; }
  const lat = q.get("latitude")?.split(",")[idx], lon = q.get("longitude")?.split(",")[idx];
  if (!lat || !lon) return null;
  const slot = (ms: number) => new Date(ms).toISOString().slice(0, 16);
  return FORECAST_API + "?latitude=" + lat + "&longitude=" + lon + "&minutely_15=precipitation" +
    "&start_minutely_15=" + slot(Math.floor(start / SLOT_MS) * SLOT_MS) + "&end_minutely_15=" + slot(Math.ceil(end / SLOT_MS) * SLOT_MS) + "&timezone=GMT";
}

/**
 * live_30m: the server's windowSum rule. Sums the 15-minute slots inside [windowStart, windowEnd] that are
 * not later than the settlement's observation. Every one of those slots must be present in the response.
 */
function compareWindow(entry: OmEntry, observedAt: string | undefined, win: PolicyWindow, attestedMm: number): RainCompare {
  const unavailable = (error: string): RainCompare => ({ ok: false, kind: "live", unavailable: true, error, attestedMm });
  const start = Date.parse(win.windowStart ?? ""), end = Date.parse(win.windowEnd ?? ""), observed = Date.parse(observedAt ?? "");
  if (![start, end, observed].every(Number.isFinite)) return unavailable("policy window or observation time unknown");
  const offsetMs = (entry.utc_offset_seconds ?? JAKARTA_OFFSET_S) * 1000;
  const slots = new Map<number, number | null | undefined>();
  (entry.minutely_15?.time ?? []).forEach((t, i) => slots.set(Date.parse(t.slice(0, 16) + ":00Z") - offsetMs, entry.minutely_15?.precipitation?.[i]));
  const last = Math.min(end, observed);
  const hhmm = (ms: number) => new Date(ms + JAKARTA_OFFSET_S * 1000).toISOString().slice(0, 16);
  let sum = 0, count = 0;
  for (let ms = Math.ceil(start / SLOT_MS) * SLOT_MS; ms <= last; ms += SLOT_MS) {
    const mm = slots.get(ms);
    if (typeof mm !== "number") return unavailable("no Open-Meteo value for " + hhmm(ms) + " WIB");
    sum += mm; count++;
  }
  if (count === 0) return unavailable("no 15-minute slot between the window start and the observation");
  const fetched = round2(sum);
  return { ok: Math.abs(fetched - attestedMm) < RAIN_TOLERANCE_MM, kind: "live", fetchedMm: fetched, attestedMm, at: hhmm(start) + " - " + hhmm(last).slice(11) + " WIB" };
}

/**
 * Compare the attested rainfall with the re-fetched Open-Meteo series.
 *  - archive replay: hourly precipitation at reading.replay.hourLocal (falls back to reading.observedAt)
 *  - live_30m:       sum of the 15-minute slots inside the policy's own window (see compareWindow)
 *  - other live:     sum of the four 15-minute slots ending at reading.observedAt (the server's last-hour rule);
 *                    if that timestamp is no longer in the returned series, the check fails
 */
export function compareRainfall(
  entry: OmEntry,
  sourceUrl: string,
  reading: { observedAt?: string; replay?: { hourLocal?: string } | null; source?: string } | null | undefined,
  attestedMm: number | undefined,
  win?: PolicyWindow | null,
): RainCompare {
  const isArchive = sourceUrl.includes("archive-api.open-meteo.com") || !!reading?.replay || reading?.source === "open-meteo-archive" || reading?.source === "archive";
  if (attestedMm === undefined || !Number.isFinite(attestedMm)) return { ok: false, kind: isArchive ? "archive" : "live", error: "attested rainfall missing" };

  if (isArchive) {
    const times = entry.hourly?.time ?? [];
    const vals = entry.hourly?.precipitation ?? [];
    const at = (reading?.replay?.hourLocal ?? reading?.observedAt ?? "").slice(0, 16);
    if (!at) return { ok: false, kind: "archive", error: "attested hour unknown" };
    const idx = times.findIndex((t) => t.slice(0, 16) === at);
    if (idx < 0 || idx >= vals.length) return { ok: false, kind: "archive", error: "hour " + at + " not in the archive response" };
    const fetched = round2(num(vals[idx]));
    return { ok: Math.abs(fetched - attestedMm) < RAIN_TOLERANCE_MM, kind: "archive", fetchedMm: fetched, attestedMm, at };
  }

  if (win?.windowMode === "live_30m") return compareWindow(entry, reading?.observedAt, win, attestedMm);

  const times = entry.minutely_15?.time ?? [];
  const vals = entry.minutely_15?.precipitation ?? [];
  const at = (reading?.observedAt ?? "").slice(0, 16);
  if (!at) return { ok: false, kind: "live", error: "attested observation time unknown" };
  const idx = times.findIndex((t) => t.slice(0, 16) === at);
  if (idx < 0) return { ok: false, kind: "live", error: "observation " + at + " has rolled out of the live Open-Meteo window" };
  if (idx < 3) return { ok: false, kind: "live", error: "not enough 15-minute slots before " + at };
  let sum = 0;
  for (let i = idx - 3; i <= idx; i++) sum += num(vals[i]);
  const fetched = round2(sum);
  return { ok: Math.abs(fetched - attestedMm) < RAIN_TOLERANCE_MM, kind: "live", fetchedMm: fetched, attestedMm, at };
}
