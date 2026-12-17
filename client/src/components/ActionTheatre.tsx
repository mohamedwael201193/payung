import { useEffect, useState } from "react";
import { Glyph } from "./Glyph";
import { useT } from "../lib/i18n";

export type Stage = { label: string; detail?: string };
/** Named stages with elapsed time. While the request is in flight the stages advance up to the last one,
 *  which only completes when the server answers. Errors stop on the current stage. */
export function ActionTheatre({ stages, running, done, error, startedAt }: { stages: Stage[]; running: boolean; done: boolean; error?: string; startedAt?: number }) {
  const { t } = useT();
  const [now, setNow] = useState(Date.now());
  const [cursor, setCursor] = useState(0);
  useEffect(() => { if (!running) return; setCursor(0); const t = setInterval(() => { setNow(Date.now()); setCursor((c) => Math.min(c + 1, stages.length - 1)); }, 900); const n = setInterval(() => setNow(Date.now()), 100); return () => { clearInterval(t); clearInterval(n); }; }, [running, stages.length]);
  useEffect(() => { setNow(Date.now()); }, [done, error, startedAt]);
  const elapsed = startedAt ? Math.max(0, ((done || error ? now : Date.now()) - startedAt) / 1000) : 0;
  if (!running && !done && !error) return null;
  return (
    <div className="pg-theatre" aria-live="polite">
      <ol>
        {stages.map((s, i) => {
          const state = done ? "ok" : error && i === cursor ? "no" : i < cursor ? "ok" : i === cursor ? "run" : "idle";
          return (
            <li key={s.label} className={"is-" + state}>
              <Glyph state={state as "ok" | "no" | "run" | "idle"} />
              <div><strong>{s.label}</strong>{s.detail && <span>{s.detail}</span>}</div>
            </li>
          );
        })}
      </ol>
      <p className="pg-theatre__status">
        {error ? t("thStopped", { e: error }) : done ? t("thDone", { s: elapsed.toFixed(1) }) : stages[cursor]?.label + " · " + elapsed.toFixed(1) + " s"}
      </p>
    </div>
  );
}
