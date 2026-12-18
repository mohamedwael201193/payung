/**
 * Check #5 helpers: independent Open-Meteo re-fetch.
 *
 * The server requests all six zones in one Open-Meteo call, so a multi-zone response is an array
 * ordered exactly like server/src/weather.ts ZONES. The zone entry is selected strictly by zone id;
 * there is no fallback to another zone. The attested value is compared with the value at the
 * attested timestamp, with a tolerance below 0.05 mm. There is no "closest value" search.
 */

export const ZONE_ORDER = ["jkt-south", "jkt-central", "jkt-west", "jkt-north", "bdg-dago", "sby-gubeng"] as const;
export const RAIN_TOLERANCE_MM = 0.05;

export type OmEntry = {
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

export type RainCompare =
  | { ok: boolean; kind: "archive" | "live"; fetchedMm: number; attestedMm: number; at: string; error?: undefined }
  | { ok: false; kind: "archive" | "live" | "none"; error: string; fetchedMm?: undefined; attestedMm?: number; at?: string };

const num = (v: number | null | undefined) => (typeof v === "number" ? v : 0);
const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Compare the attested rainfall with the re-fetched Open-Meteo series.
 *  - archive replay: hourly precipitation at reading.replay.hourLocal (falls back to reading.observedAt)
 *  - live forecast:  sum of the four 15-minute slots ending at reading.observedAt (the server's last-hour rule)
 * If the attested timestamp is no longer in the returned series, the check fails (it cannot be re-derived).
 */
export function compareRainfall(
  entry: OmEntry,
  sourceUrl: string,
  reading: { observedAt?: string; replay?: { hourLocal?: string } | null; source?: string } | null | undefined,
  attestedMm: number | undefined,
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
