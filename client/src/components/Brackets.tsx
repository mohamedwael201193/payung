import type { ReactNode } from "react";
import { useT } from "../lib/i18n";
/** Swiss registration brackets on all four corners of a hairline frame. */
export function Brackets({ children, className = "", tone = "ink" }: { children: ReactNode; className?: string; tone?: "ink" | "cobalt" }) {
  return (
    <div className={"pg-brackets " + (tone === "cobalt" ? "pg-brackets--cobalt " : "") + className}>
      <i className="tl" /><i className="tr" /><i className="bl" /><i className="br" />
      {children}
    </div>
  );
}
export function SrcTag({ kind, label }: { kind: "live" | "recorded" | "replay" | "offline"; label?: string }) {
  const { t } = useT();
  const text = label ?? { live: t("srcLive"), recorded: t("srcRecorded"), replay: t("srcReplay"), offline: t("srcOffline") }[kind];
  return <span className={"pg-src pg-src--" + kind}><span className="dot" />{text}</span>;
}
