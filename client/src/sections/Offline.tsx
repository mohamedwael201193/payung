import { PlugZap } from "lucide-react";
import { useData } from "../lib/data";
import { useT } from "../lib/i18n";
export function Offline({ what }: { what: string }) {
  const { refresh, error } = useData();
  const { t } = useT();
  return (
    <div className="pg-card pg-offline">
      <PlugZap size={28} />
      <div>
        <h2>{t("offH")}</h2>
        <p>{t("offP", { what })} {error ? "(" + error + ")" : ""}</p>
        <button className="pg-btn pg-btn--primary" onClick={() => refresh()}>{t("tryAgain")}</button>
      </div>
    </div>
  );
}
