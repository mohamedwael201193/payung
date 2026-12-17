import { ShieldCheck, Ban, TerminalSquare } from "lucide-react";
import { useData, pinnedPair } from "../lib/data";
import { useT } from "../lib/i18n";

/** Judge quick-jump links. Always in normal flow (never fixed or floating): "strip" under the hero / above main content, "side" inside the sidebar footer. */
export function JudgeBar({ variant = "strip" }: { variant?: "strip" | "side" }) {
  const { policies } = useData();
  const { t } = useT();
  const { paid, cancelled } = pinnedPair(policies);
  return (
    <nav className={"pg-judge pg-judge--" + variant} aria-label={t("judge")}>
      <span className="pg-judge__lbl">{t("judge")}</span>
      <div className="pg-judge__links">
        <a href={"#/app/verify/" + encodeURIComponent(paid?.id ?? "")}><ShieldCheck size={16} aria-hidden /> <span className="l-long">{t("jbPaid")}</span><span className="l-short">{t("jbPaidS")}</span></a>
        <a href={"#/app/verify/" + encodeURIComponent(cancelled?.id ?? "")}><Ban size={16} aria-hidden /> <span className="l-long">{t("jbCancelled")}</span><span className="l-short">{t("jbCancelledS")}</span></a>
        <a href="#/app/inspector"><TerminalSquare size={16} aria-hidden /> <span className="l-long">{t("jbInspector")}</span><span className="l-short">{t("jbInspectorS")}</span></a>
      </div>
    </nav>
  );
}
