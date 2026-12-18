import { useEffect, useState } from "react";
import { ExternalLink, ChevronRight } from "lucide-react";
import { getInspector, getStats, onApiLog, type RpcEvent, type LogEntry, type ProtocolStats } from "../lib/api";
import { useData } from "../lib/data";
import { fmtCkb, fmtDateTime } from "../lib/format";
import { RECORDED, short, txUrl } from "../lib/recorded";
import { Brackets, SrcTag } from "../components/Brackets";
import { HairlineChannelFigure } from "../components/hairline/HairlineChannelFigure";
import { useT, type Key } from "../lib/i18n";

const DISCLOSE: { item: Key; note: Key; real: boolean }[] = [
  { item: "d1i", note: "d1n", real: true },
  { item: "d2i", note: "d2n", real: true },
  { item: "d3i", note: "d3n", real: true },
  { item: "d4i", note: "d4n", real: false },
  { item: "d5i", note: "d5n", real: false },
  { item: "d6i", note: "d6n", real: false },
  { item: "d7i", note: "d7n", real: false },
];
const disclosureOf = (e: RpcEvent): string | undefined => {
  for (const o of [e.request, e.response]) { const d = (o as { disclosure?: unknown } | null)?.disclosure; if (typeof d === "string") return d; }
  return undefined;
};

export function Inspector() {
  const { health } = useData();
  const { t } = useT();
  const [events, setEvents] = useState<RpcEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState<string>();
  const [log, setLog] = useState<LogEntry[]>([]);
  const [filter, setFilter] = useState<"fiber" | "all" | "weather">("fiber");
  const [stats, setStats] = useState<ProtocolStats | null>(null);
  useEffect(() => onApiLog(setLog), []);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const x = await getInspector(40);
        if (alive) { setEvents(x.events); setTotal(x.total); setErr(undefined); }
      } catch (e) { if (alive) setErr((e as Error).message); }
      getStats().then((s) => { if (alive) setStats(s); }).catch(() => { /* graceful fallback */ });
    };
    load(); const i = setInterval(load, 4000);
    return () => { alive = false; clearInterval(i); };
  }, []);
  const ch = health?.channel ?? null;
  const a = health?.latestAnchor;
  const lq = health?.liquidity;
  const floor = lq?.floorCkb ?? 400;
  const cap = ch ? ch.capacityCkb || 1 : 1;
  const inFlight = ch ? Math.max(0, ch.capacityCkb - ch.insurerLocalCkb - ch.hubLocalCkb) : 0;
  const lqLow = !!lq && ((lq.hubLocalCkb ?? Infinity) < lq.floorCkb || (lq.insurerLocalCkb ?? Infinity) < lq.floorCkb);
  const blockTime = a?.blockTimestamp ?? health?.anchorBlockTime ?? null;
  const isWeatherEvent = (e: RpcEvent) => e.node.toLowerCase().includes("meteo") || e.node === "weather" || e.method === "forecast" || e.method === "archive";
  const filteredEvents = events.filter((e) => filter === "all" ? true : filter === "weather" ? isWeatherEvent(e) : !isWeatherEvent(e));
  const shownEvents = filteredEvents.slice(0, 16);
  const firstSettle = shownEvents.findIndex((e) => e.method === "settle_invoice");
  const closeProof = health?.pqcChannelCloseProof;
  const fundUrl = health?.fundingTxHash ? (health.fundingExplorerUrl ?? txUrl(health.fundingTxHash)) : undefined;
  const pill = (label: string, hash?: string, href?: string) => hash && href
    ? <a className="pg-pill" href={href} target="_blank" rel="noreferrer"><i className="dot" /><span className="k">{label}</span><span className="mono">{short(hash, 6)}</span><ExternalLink size={14} aria-hidden /></a>
    : <span className="pg-pill is-off"><i className="dot" /><span className="k">{label}</span><span className="mono">{t("inspNone")}</span></span>;

  return (
    <div className="pg-insp">
      <header className="pg-insp__h">
        <div><p className="pg-eyebrow">{t("inspEyebrow")}</p><h2>{t("inspH")}</h2></div>
        <SrcTag kind={err ? "offline" : "live"} />
      </header>
      {err && <p className="pg-warn">{t("inspErr", { e: err })}</p>}
      {stats && (
        <Brackets className="pg-panel pg-stats-bar">
          <div className="pg-stats-bar__h">
            <h3>{t("inspStatsH")}</h3>
            <span className="mono pg-stats-bar__tag">GET /api/stats</span>
          </div>
          <div className="pg-stats-grid">
            <div className="pg-stat-cell">
              <span>{t("inspStatPolicies")}</span>
              <strong className="mono">{stats.livePolicies} / {stats.replayPolicies}</strong>
            </div>
            <div className="pg-stat-cell">
              <span>{t("inspStatOutcomes")}</span>
              <strong className="mono">{stats.paidPolicies} / {stats.cancelledPolicies}</strong>
            </div>
            <div className="pg-stat-cell">
              <span>{t("inspStatLatency")}</span>
              <strong className="mono">
                {stats.p50SettleMs != null ? Math.round(stats.p50SettleMs) + " ms" : "—"}
                {" / "}
                {stats.p95SettleMs != null ? Math.round(stats.p95SettleMs) + " ms" : "—"}
              </strong>
            </div>
            <div className="pg-stat-cell">
              <span>{t("inspStatSettled")}</span>
              <strong className="mono">{fmtCkb(stats.totalSettledCkb)}</strong>
            </div>
            <div className="pg-stat-cell">
              <span>{t("inspStatClaims")}</span>
              <strong className="mono">{stats.l1ClaimsCount}</strong>
            </div>
            <div className="pg-stat-cell">
              <span>{t("inspStatSlots")}</span>
              <strong className="mono">{stats.anchorSlotsUsed} / {stats.anchorSlotsTotal}</strong>
            </div>
          </div>
        </Brackets>
      )}
      <div className="pg-insp__grid">
        <div className="pg-insp__col">
          <Brackets className="pg-panel">
            <h3>{t("inspTopoH")}</h3>
            {!ch && <p className="pg-dim">{t("inspNoChannel")}</p>}
            <HairlineChannelFigure ch={ch} channelId={health?.channelId ?? null} label={t("inspTopoAria")} heldLabel={t("inspHeld", { n: ch?.pendingTlcs ?? 0 })} localLabel={t("inspLocal")} />
            {ch && (
              <div className="pg-gauge">
                <div className="pg-gauge__bar" role="img" aria-label={t("liqH")}>
                  <i className="l" style={{ width: (ch.insurerLocalCkb / cap) * 100 + "%" }} />
                  <i className="f" style={{ width: (inFlight / cap) * 100 + "%" }} />
                  <i className="r" style={{ width: (ch.hubLocalCkb / cap) * 100 + "%" }} />
                  <b className="floor" style={{ left: Math.min(50, (floor / cap) * 100) + "%" }} title={t("liqFloor", { c: fmtCkb(floor) })} />
                  <b className="floor" style={{ left: 100 - Math.min(50, (floor / cap) * 100) + "%" }} title={t("liqFloor", { c: fmtCkb(floor) })} />
                </div>
                <div className="pg-gauge__k"><span>{t("hlInsurer")} {fmtCkb(ch.insurerLocalCkb)}</span><span>{t("inspInflight")} {fmtCkb(inFlight)}</span><span>Hub {fmtCkb(ch.hubLocalCkb)}</span></div>
                <p className="pg-gauge__f">{t("liqFloor", { c: fmtCkb(floor) })}</p>
              </div>
            )}
            <p className="pg-dim pg-small-l">{t("liqDisclosure")}</p>
          </Brackets>

          <Brackets className="pg-panel">
            <h3>{t("inspNodesH")}</h3>
            <dl className="pg-kv">
              <div><dt>{t("inspHubNode")}</dt><dd><i className={"led" + (health?.hub.rpcOk ? " on" : "")} />{health?.hub.rpcOk ? t("online") : t("offlineW")} · {health?.hub.peers === 1 ? t("inspPeer1") : t("inspPeers", { n: health?.hub.peers ?? "—" })}</dd></div>
              <div><dt>{t("inspInsNode")}</dt><dd><i className={"led" + (health?.insurer.rpcOk ? " on" : "")} />{health?.insurer.rpcOk ? t("online") : t("offlineW")} · {health?.insurer.peers === 1 ? t("inspPeer1") : t("inspPeers", { n: health?.insurer.peers ?? "—" })}</dd></div>
              <div><dt>{t("inspEngine")}</dt><dd className="mono">fnn {health?.fnnVersion ? "v" + health.fnnVersion.replace(/^v/, "") : "—"}</dd></div>
              <div><dt>{t("ancH")}</dt><dd>{a ? <>{t("ancEpoch")} #{String(a.epochId).replace(/^#/, "")} · {t("ancSlots", { n: a.slotsRemaining, t: a.slotsTotal })}</> : t("ancNone")}</dd></div>
              <div><dt>{t("liqFloorL")}</dt><dd className={lqLow ? "bad" : ""}>{fmtCkb(floor)}{lqLow ? " · " + t("liqLow") : ""}</dd></div>
              <div><dt>{t("liqRebal")}</dt><dd>{lq ? lq.rebalances : "—"}{lq?.lastRebalanceAt ? <small>{t("inspLastRebal")} · {fmtDateTime(lq.lastRebalanceAt)}</small> : null}</dd></div>
            </dl>
            {a && (
              <dl className="pg-kv pg-kv--1">
                <div><dt>{t("ancRoot")}</dt><dd className="mono">{short(a.merkleRoot, 10)}</dd></div>
                <div><dt>{t("ancPub")}</dt><dd className="mono">{short(a.oraclePubkey, 10)}</dd></div>
                <div><dt>{t("ancBlock")}</dt><dd>{blockTime ? fmtDateTime(blockTime) : "—"}{a.blockNumber ? " · #" + a.blockNumber.toLocaleString("en-US") : ""}</dd></div>
              </dl>
            )}
          </Brackets>

          <Brackets className="pg-panel">
            <h3>{t("inspProofsH")}</h3>
            <div className="pg-pills">
              {pill(t("inspFunding"), health?.fundingTxHash ?? undefined, fundUrl)}
              {pill(t("inspAnchor"), a?.txHash, a?.explorerUrl)}
              {pill(t("inspPqcClose"), closeProof?.txHash ?? RECORDED.sphincs.closeTx, closeProof?.explorerUrl ?? txUrl(RECORDED.sphincs.closeTx))}
            </div>
          </Brackets>
        </div>

        <div className="pg-insp__col">
          <Brackets tone="cobalt" className="pg-panel pg-stream">
            <div className="pg-insp__stream-h">
              <h3>{t("inspStream", { n: filteredEvents.length + "/" + total.toLocaleString("en-US") })}</h3>
              <div className="pg-filter-pills" role="tablist" aria-label="Filter RPC stream">
                {(["fiber", "all", "weather"] as const).map((f) => (
                  <button key={f} type="button" role="tab" aria-selected={filter === f} className={"pg-fpill" + (filter === f ? " is-on" : "")} onClick={() => setFilter(f)}>
                    {f === "fiber" ? "Fiber" : f === "all" ? "All" : "Weather"}
                  </button>
                ))}
              </div>
            </div>
            <ul>
              {shownEvents.map((e, i) => {
                const dis = e.method === "rebalance_channel" ? (disclosureOf(e) ?? t("rebalDefault")) : undefined;
                return (
                  <li key={e.id} className={(e.ok ? "" : "is-err") + (dis ? " is-disclosed" : "")}>
                    <details ref={(r) => { if (r && !r.dataset.init) { r.dataset.init = "1"; if (i === firstSettle) r.open = true; } }}>
                      <summary><ChevronRight size={16} className="chev" aria-hidden /><b className="m">{e.method}</b><span className={"node node--" + e.node}>{e.node}</span><span className={"pg-st " + (e.ok ? "ok" : "bad")}>{e.ok ? "OK" : "ERR"}</span>{dis && <span className="pg-disc-tag">{t("rebalTag")}</span>}<em>{e.durationMs < 10 ? e.durationMs.toFixed(1) : Math.round(e.durationMs)} ms</em></summary>
                      {dis && <p className="pg-disc-note">{dis}</p>}
                      <pre>{JSON.stringify({ request: e.request, response: e.response, error: e.error }, null, 2).slice(0, 4000)}</pre>
                    </details>
                  </li>
                );
              })}
              {shownEvents.length === 0 && <li className="pg-dim">{t("inspNoCalls")}</li>}
            </ul>
            <h3>{t("inspBrowser")}</h3>
            <ul>
              {log.slice(0, 6).map((e) => {
                const bad = e.status === "ERR" || (typeof e.status === "number" && e.status >= 400);
                return (
                  <li key={e.id} className={bad ? "is-err" : ""}>
                    <details><summary><ChevronRight size={16} className="chev" aria-hidden /><b className="m">{e.method} {e.path.replace(/\?.*/, "")}</b><span className={"pg-st " + (bad ? "bad" : "ok")}>{String(e.status)}{e.status === 409 && e.method === "POST" && e.path.includes("/buy") ? " · " + t("expected409short") : ""}</span><em>{e.ms} ms</em></summary><pre>{(JSON.stringify(e.response, null, 2) ?? "").slice(0, 2000)}</pre></details>
                  </li>
                );
              })}
            </ul>
          </Brackets>
          <Brackets className="pg-panel pg-truth-card">
            <h3>{t("inspTruth")}</h3>
            <ul>
              {DISCLOSE.map((d) => (
                <li key={d.item}><span className={"tag tag--" + (d.real ? "real" : "disc")}>{d.real ? t("tagReal") : t("tagDisc")}</span><div><strong>{t(d.item)}</strong><p>{t(d.note)}</p></div></li>
              ))}
            </ul>
          </Brackets>
        </div>
      </div>
    </div>
  );
}
