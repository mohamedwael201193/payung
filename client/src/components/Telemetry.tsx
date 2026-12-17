import type { Health } from "../lib/api";
import { useT } from "../lib/i18n";
export function Telemetry({ health, offline, zones }: { health?: Health; offline: boolean; zones?: number }) {
  const { t: tr } = useT();
  const items = [
    "FIBER " + (health?.fnnVersion ? "v" + health.fnnVersion.replace(/^v/, "") : "—"),
    (health?.network ?? "ckb-testnet").replace("-", " ").toUpperCase(),
    (zones || 6) + " " + tr("tmZones"),
    health?.channel ? tr("tmChan", { s: health.channel.state.replace(/^Channel/, "").toUpperCase(), c: Math.round(health.channel.capacityCkb).toLocaleString("en-US") }) : tr("tmChannel"),
    health?.latestAnchor ? tr("tmAnchor", { e: health.latestAnchor.epochId, n: health.latestAnchor.slotsRemaining }) : tr("tmAnchorNone"),
    health ? tr("tmPolicies", { a: health.policies.paid, b: health.policies.cancelled }) : tr("tmSettle"),
    offline ? "API OFFLINE" : "API LIVE",
  ];
  return (
    <div className="pg-telemetry" role="status">
      <div className="pg-telemetry__track">
        {[0, 1].map((k) => (
          <div key={k} className="pg-telemetry__row" aria-hidden={k === 1}>
            {items.map((x, i) => <span key={i} className={x === "API OFFLINE" ? "is-off" : x === "API LIVE" ? "is-on" : ""}>{x}<b>//</b></span>)}
          </div>
        ))}
      </div>
    </div>
  );
}
