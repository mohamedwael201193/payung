import { useEffect, useState } from "react";
import { ExternalLink, ChevronRight } from "lucide-react";
import type { Health } from "../lib/api";
import { getInspector, onApiLog, type RpcEvent, type LogEntry } from "../lib/api";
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
const num = (v?: number | null) => (v === undefined || v === null ? "—" : (Math.round(v * 100) / 100).toLocaleString("en-US"));

/** Hairline architectural figure: insurer node ↔ Fiber channel ↔ hub node. */
function Topology({ ch, channelId, label, heldLabel }: { ch: NonNullable<Health["channel"]> | null; channelId: string | null; label: string; heldLabel: string }) {
  const { t } = useT();
  return (
    <svg className="pg-topo" viewBox="0 0 400 150" role="img" aria-label={label}>
      <g className="reg" aria-hidden><path d="M4 14V4h10M386 4h10v10M4 136v10h10M386 146h10v-10" /></g>
      <g className="tn tn-i">
        <rect x="8" y="34" width="112" height="80" rx="6" className="face" />
        <rect x="8" y="34" width="112" height="80" rx="6" className="ring" />
        <text x="64" y="55" className="lbl">{t("hlInsurer").toUpperCase()}</text>
        <text x="64" y="86" className="val">{num(ch?.insurerLocalCkb)}</text>
        <text x="64" y="104" className="unit">CKB {t("inspLocal")}</text>
      </g>
      <g className="tn tn-h">
        <rect x="280" y="34" width="112" height="80" rx="6" className="face" />
        <rect x="280" y="34" width="112" height="80" rx="6" className="ring" />
        <text x="336" y="55" className="lbl">HUB</text>
        <text x="336" y="86" className="val">{num(ch?.hubLocalCkb)}</text>
        <text x="336" y="104" className="unit">CKB {t("inspLocal")}</text>
      </g>
      <g className="wire" aria-hidden>
        <path d="M120 74H146M254 74H280" />
        <path d="M134 68l6 6-6 6M266 68l-6 6 6 6" className="tick" />
      </g>
      <g className="chan">
        <rect x="146" y="56" width="108" height="36" rx="18" className="pill" />
        <text x="200" y="78" className="id">{channelId ? short(channelId, 3) : "—"}</text>
        <text x="200" y="45" className="st">{ch ? ch.state.replace(/^Channel/, "").toUpperCase() : "—"}</text>
        <g className="badge"><circle cx="250" cy="56" r="11" /><text x="250" y="60.5">{ch?.pendingTlcs ?? 0}</text></g>
        <text x="200" y="112" className="st">{heldLabel}</text>
      </g>
    </svg>
  );
}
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
  useEffect(() => onApiLog(setLog), []);
  useEffect(() => {
    let alive = true;
    const load = async () => { try { const x = await getInspector(40); if (alive) { setEvents(x.events); setTotal(x.total); setErr(undefined); } } catch (e) { if (alive) setErr((e as Error).message); } };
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
  const isWeatherEvent = (e: RpcEvent) => e.node === "weather" || e.method.toLowerCase().includes("meteo") || e.method.toLowerCase().includes("weather");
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
            <h3>{t("inspStream", { n: total.toLocaleString("en-US") })}</h3>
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
