import type { Zone } from "../lib/api";
import { fmtCkb, fmtIdr, idrOf } from "../lib/format";
import { SrcTag } from "../components/Brackets";
import { useT } from "../lib/i18n";

export function ZoneCard({ z, selected, onSelect }: { z: Zone; selected: boolean; onSelect: () => void }) {
  const { t } = useT();
  const th = z.thresholdMm ?? 0;
  const pct = th > 0 && z.rainMmH !== undefined ? Math.min(100, (z.rainMmH / th) * 100) : 0;
  return (
    <button className={"pg-zone" + (selected ? " is-sel" : "") + (z.suspended ? " is-susp" : "")} onClick={onSelect} aria-pressed={selected}>
      <div className="pg-zone__top">
        <div><strong>{z.name}</strong><span>{[z.city, z.country].filter(Boolean).join(", ")}</span></div>
        <SrcTag kind="live" />
      </div>
      <div className="pg-zone__rain">
        <span className="v">{z.rainMmH !== undefined ? z.rainMmH.toFixed(1) : "—"}</span><span className="u">{t("zMmHour")}</span>
      </div>
      {z.rainProbPct != null && <div className="pg-zone__prob">{t("probNext", { p: Math.round(z.rainProbPct) })}</div>}
      <div className="pg-zone__bar" aria-label={t("zBarAria", { p: pct.toFixed(0) })}>
        <i style={{ width: pct + "%" }} /><b style={{ left: "100%" }} />
      </div>
      <div className="pg-zone__th">{t("zPaysAt", { mm: th ? th.toFixed(1) : "—" })}</div>
      <div className="pg-zone__money">
        <div><span>{t("zPremium")}</span><strong>{fmtCkb(z.premiumCkb)}</strong><em>{fmtIdr(idrOf(z.premiumCkb, z.premiumIdr))}</em></div>
        <svg viewBox="0 0 40 12" aria-hidden><path d="M1 6h36M32 1l5 5-5 5" /></svg>
        <div><span>{t("zLocked")}</span><strong>{fmtCkb(z.payoutCkb)}</strong><em>{fmtIdr(idrOf(z.payoutCkb, z.payoutIdr))}</em></div>
      </div>
      {z.suspended && <div className="pg-zone__stamp">{t(z.raining ? "suspended" : "zClosed")}</div>}
    </button>
  );
}
