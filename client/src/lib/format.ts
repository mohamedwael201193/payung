/** Illustrative display rate only (not a market quote): 1 CKB ≈ Rp 650. */
export const CKB_TO_IDR = 650;
export const fmtCkb = (v?: number) => (v === undefined ? "—" : (Math.round(v * 100) / 100).toLocaleString("en-US") + " CKB");
export const fmtIdr = (v?: number) => (v === undefined ? "—" : "Rp " + Math.round(v).toLocaleString("id-ID"));
export const idrOf = (ckb?: number, idr?: number) => idr ?? (ckb === undefined ? undefined : Math.round((ckb * CKB_TO_IDR) / 500) * 500);
export const fmtMm = (v?: number | null) => (v === undefined || v === null ? "—" : v.toFixed(1) + " mm");

const TZ = "Asia/Jakarta";
const tf = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const df = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const parseD = (s?: string | number | null) => { if (s === undefined || s === null || s === "") return undefined; const d = new Date(s); return isNaN(+d) ? undefined : d; };
/** 04:00 WIB */
export const fmtTime = (s?: string | null) => { const d = parseD(s); return d ? tf.format(d) + " WIB" : s ? String(s) : "—"; };
/** time without suffix, for ranges */
const tOnly = (s?: string | null) => { const d = parseD(s); return d ? tf.format(d) : "—"; };
export const fmtRange = (a?: string | null, b?: string | null) => tOnly(a) + "–" + tOnly(b) + " WIB";
/** 1 Jan 2020 */
export const fmtDate = (s?: string | number | null) => { const d = parseD(s); return d ? df.format(d) : "—"; };
/** 1 Jan 2020, 04:00 WIB */
export const fmtDateTime = (s?: string | number | null) => { const d = parseD(s); return d ? df.format(d) + ", " + tf.format(d) + " WIB" : s ? String(s) : "—"; };
/** Replay hours are stored as Jakarta local "2020-01-01T04:00". */
export const fmtReplayHour = (hourLocal?: string | null) => (hourLocal ? fmtDateTime(/[zZ]|[+-]\d\d:?\d\d$/.test(hourLocal) ? hourLocal : hourLocal.slice(0, 16) + ":00+07:00") : "—");
