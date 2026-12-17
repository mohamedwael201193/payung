import type { RpcEvent } from "../lib/api";
import { useT } from "../lib/i18n";
/** The real fnn calls a buy or resolve just made, in order. */
export function RpcTrace({ trace, title }: { trace: RpcEvent[]; title?: string }) {
  const { t } = useT();
  if (!trace.length) return null;
  const ordered = [...trace].sort((a, b) => a.id - b.id);
  return (
    <div className="pg-trace">
      <p className="pg-trace__t">{title ?? t("traceT")}</p>
      <ol>
        {ordered.map((e) => (
          <li key={e.id} className={e.ok ? "" : "is-err"}>
            <span className={"node node--" + e.node}>{e.node}</span><code>{e.method}</code><em>{e.durationMs < 10 ? e.durationMs.toFixed(1) : Math.round(e.durationMs)} ms</em>
          </li>
        ))}
      </ol>
    </div>
  );
}
