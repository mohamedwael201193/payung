import { useEffect, useRef, useState } from "react";
import { ArrowRight, CloudRain, Sun, Timer, Zap, ShieldCheck, CloudLightning, Wallet, Fingerprint, ExternalLink, CheckCircle2, X } from "lucide-react";
import { useData } from "../lib/data";
import { useT, type Key } from "../lib/i18n";
import { ApiError, buyPolicy, claimPolicy, refusalDemo, resolvePolicy, type Policy, type RpcEvent, type WindowMode } from "../lib/api";
import { ZoneCard } from "./ZoneCard";
import { HoldLockViz, type LockPhase } from "../components/HoldLockViz";
import { ActionTheatre } from "../components/ActionTheatre";
import { PolicyReceipt } from "../components/Receipt";
import { RpcTrace } from "../components/RpcTrace";
import { Stamp } from "../components/Stamp";
import { fmtCkb, fmtMm, fmtRange, fmtReplayHour } from "../lib/format";
import { short, txUrl } from "../lib/recorded";
import { Offline } from "./Offline";
import { SeamlessArt } from "../components/hairline/SeamlessArt";

const isValidCkt = (v: string) => /^ckt1[0-9a-z]{20,}$/i.test(v.trim());

const MODES: { id: WindowMode; title: Key; desc: Key; icon: typeof CloudRain; judge?: boolean; live: boolean }[] = [
  { id: "live_30m", title: "modeLive", desc: "modeLiveD", icon: Timer, live: true },
  { id: "demo_60s", title: "modeDemo", desc: "modeDemoD", icon: Zap, live: true },
  { id: "replay_monsoon", title: "modeMonsoonJ", desc: "modeMonsoonD", icon: CloudRain, judge: true, live: false },
  { id: "replay_dry", title: "modeDryJ", desc: "modeDryD", icon: Sun, judge: true, live: false },
];
type Act = { kind: "buy" | "resolve"; startedAt: number; done: boolean; error?: string; waiting?: string };

export function CoverJourney() {
  const { zones, offline, loaded, upsert, policies, meta } = useData();
  const { t, err } = useT();
  const [zoneId, setZoneId] = useState<string>();
  const [mode, setMode] = useState<WindowMode>("replay_monsoon");
  const [policy, setPolicy] = useState<Policy>();
  const [action, setAction] = useState<Act>();
  const [trace, setTrace] = useState<RpcEvent[]>([]);
  const [refusal, setRefusal] = useState<{ busy: boolean; err?: ApiError | null }>();
  const [now, setNow] = useState(Date.now());
  const [payoutAddr, setPayoutAddr] = useState("");
  const [claimAddr, setClaimAddr] = useState("");
  const [joyBusy, setJoyBusy] = useState(false);
  const [joyNote, setJoyNote] = useState<string>();
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimErr, setClaimErr] = useState<string>();
  const [claimExplorerUrl, setClaimExplorerUrl] = useState<string>();
  const resolving = useRef(false);
  const zone = zones.find((z) => z.id === zoneId);
  const modeDef = MODES.find((m) => m.id === mode)!;
  const blocked = !!zone?.suspended && modeDef.live;

  // pre-select the first zone that is open for sales so the journey starts at step 2
  useEffect(() => { if (!zoneId && zones.length) { const z = zones.find((x) => x.salesOpen) ?? zones[0]; setZoneId(z.id); } }, [zones, zoneId]);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  // live windows are resolved by the server's auto-resolver; follow its updates
  useEffect(() => { if (!policy) return; const p = policies.find((x) => x.id === policy.id); if (p && p.status !== policy.status) { setPolicy(p); if (p.status !== "active") setAction((a) => a && { ...a, done: true, waiting: undefined }); } }, [policies, policy]);

  const final = !!policy && policy.status !== "active";
  const phase: LockPhase = !policy ? (action?.kind === "buy" && !action.error && !action.done ? "locking" : "idle")
    : policy.status === "paid" ? "paid" : policy.status === "cancelled" || policy.status === "failed" ? "cancelled"
    : action?.kind === "resolve" && !action.done && !action.waiting ? "settling" : "locked";
  const step = final ? 4 : policy ? 3 : zone ? (action ? 2 : 1) : 0;
  const endsAt = policy && !policy.isReplay ? Date.parse(policy.windowEnd) : undefined;
  const left = endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : undefined;

  const BUY = [
    { label: t("buy1"), detail: t("buy1d") }, { label: t("buy2"), detail: t("buy2d") },
    { label: t("buy3"), detail: t("buy3d") }, { label: t("buy4"), detail: "" },
  ];
  const RESOLVE = [
    { label: t("res1"), detail: t("res1d") }, { label: t("res2"), detail: t("res2d") },
    { label: t("res3"), detail: t("res3d") }, { label: t("res4"), detail: "" },
  ];

  async function fillWithJoyId(target: "buy" | "claim") {
    setJoyBusy(true);
    setJoyNote(undefined);
    try {
      const { connect } = await import("@joyid/ckb");
      const auth = await connect({
        name: "Payung",
        joyidAppURL: "https://testnet.joyid.dev",
      });
      if (auth?.address) {
        if (target === "buy") {
          setPayoutAddr(auth.address);
          setClaimAddr(auth.address);
        } else {
          setClaimAddr(auth.address);
          setClaimErr(undefined);
        }
      } else {
        setJoyNote(t("walletJoyIdCancel"));
      }
    } catch {
      setJoyNote(t("walletJoyIdCancel"));
    } finally {
      setJoyBusy(false);
    }
  }

  async function claimL1() {
    if (!policy) return;
    const addr = (claimAddr || policy.payoutAddress || payoutAddr).trim();
    if (!addr) {
      setClaimErr(t("claimNeedAddr"));
      return;
    }
    if (!isValidCkt(addr)) {
      setClaimErr(t("walletHintBad"));
      return;
    }
    setClaimBusy(true);
    setClaimErr(undefined);
    try {
      const res = await claimPolicy(policy.id, addr);
      const updated: Policy = {
        ...policy,
        claimTxHash: res.claimTxHash,
        payoutAddress: res.payoutAddress,
        payoutLockHash: res.payoutLockHash,
        claimedAt: res.claimedAt,
      };
      setPolicy(updated);
      upsert(updated);
      setClaimExplorerUrl(res.explorerUrl);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.code === "ALREADY_CLAIMED") {
        const body = (e.body ?? {}) as { claimTxHash?: string; explorerUrl?: string };
        if (body.claimTxHash) {
          const updated: Policy = { ...policy, claimTxHash: body.claimTxHash };
          setPolicy(updated);
          upsert(updated);
          if (body.explorerUrl) setClaimExplorerUrl(body.explorerUrl);
          setClaimBusy(false);
          return;
        }
      }
      setClaimErr(err(e));
    } finally {
      setClaimBusy(false);
    }
  }

  async function buy() {
    if (!zone) return;
    setPolicy(undefined); setTrace([]); resolving.current = false;
    setClaimErr(undefined); setClaimExplorerUrl(undefined);
    setAction({ kind: "buy", startedAt: Date.now(), done: false });
    const addr = payoutAddr.trim();
    try {
      const r = await buyPolicy(zone.id, mode, undefined, addr || undefined);
      setPolicy(r.policy); upsert(r.policy); setTrace(r.trace);
      if (r.policy.payoutAddress) setClaimAddr(r.policy.payoutAddress);
      else if (addr) setClaimAddr(addr);
      setAction((a) => a && { ...a, done: true });
      if (r.policy.isReplay) setTimeout(() => resolve(r.policy), 1200);
    } catch (e) { setAction((a) => a && { ...a, error: err(e) }); }
  }
  async function resolve(p = policy) {
    if (!p || resolving.current) return;
    resolving.current = true;
    setAction({ kind: "resolve", startedAt: Date.now(), done: false });
    try {
      const r = await resolvePolicy(p.id);
      setPolicy(r.policy); upsert(r.policy); setTrace((x) => [...x, ...r.trace]);
      setAction((a) => a && { ...a, done: true });
    } catch (e) {
      resolving.current = false;
      if (e instanceof ApiError && e.status === 409) { setAction((a) => a && { ...a, waiting: e.code === "WINDOW_OPEN" ? t("waitOpen") : t("waitBusy") }); return; }
      setAction((a) => a && { ...a, error: err(e) });
    }
  }
  // when a live window closes, ask once; the server's auto-resolver is the backstop
  useEffect(() => { if (policy && !final && endsAt && now >= endsAt + 2000 && !resolving.current && action?.kind !== "resolve") resolve(policy); });

  async function runRefusal() {
    setRefusal({ busy: true });
    try { setRefusal({ busy: false, err: await refusalDemo(zone?.id ?? "jkt-central") }); }
    catch (e) { setRefusal({ busy: false, err: e as ApiError }); }
  }

  if (loaded && offline) return <Offline what={t("whatZones")} />;
  const rBody = refusal?.err?.body as { rainfallMm?: number; thresholdMm?: number } | undefined;
  const rr = meta?.refusalReplay;
  const isReplayMode = mode === "replay_monsoon" || mode === "replay_dry";
  const premium = isReplayMode ? (meta?.premiumCkb ?? 7) : (zone?.premiumCkb ?? meta?.premiumCkb);

  return (
    <div className="pg-journey">
      <ol className="pg-stepper" aria-label={t("journey")}>
        {(["s1", "s2", "s3", "s4", "s5"] as const).map((k, i) => (
          <li key={k} className={i < step ? "is-done" : i === step ? "is-now" : ""}><span>{i + 1}</span>{t(k)}</li>
        ))}
      </ol>

      <section className="pg-card">
        <div className="pg-card__hero-h">
          <header className="pg-card__h"><h2>{t("pickZone")}</h2><p>{t("pickZoneP")}</p></header>
          <SeamlessArt src="/art/rider-instant-cover.webp" alt="Instant monsoon rider cover" coord="JAKARTA // 6 ZONES" size="sm" className="pg-cover-art" />
        </div>
        <div className="pg-zones">
          {zones.length === 0 && <p className="pg-empty">{loaded ? t("noZones") : t("readingRain")}</p>}
          {zones.map((z) => <ZoneCard key={z.id} z={z} selected={z.id === zoneId} onSelect={() => setZoneId(z.id)} />)}
        </div>
        <p className="pg-small pg-idr">{t("idrNote")} · {t("pricingNote", { payout: meta?.payoutCkb ?? 65 })}</p>
        <div className="pg-refusal">
          <div><strong>{t("refTitle")}</strong><span>{t("refDesc")}{rr ? " (" + fmtReplayHour(rr.hourLocal) + ", " + fmtMm(rr.rainfallMm) + ")." : "."} {t("refNoMoney")}</span></div>
          <button className="pg-btn pg-btn--ghost" onClick={runRefusal} disabled={refusal?.busy}><CloudLightning size={16} /> {t("refBtn")}</button>
          {refusal && !refusal.busy && (refusal.err?.code === "ZONE_ALREADY_RAINING"
            ? <div className="pg-refusal__res"><Stamp text={t("refStamp")} tone="bad" sub={"409 · " + fmtMm(rBody?.rainfallMm) + " ≥ " + fmtMm(rBody?.thresholdMm)} /><p><b>{t("refExpected")}</b> {rr ? t("refAt", { when: fmtReplayHour(rr.hourLocal) }) : ""}</p></div>
            : <p className="pg-warn">{t("refUnexpected", { m: refusal.err ? err(refusal.err) : t("refSold") })}</p>)}
        </div>
      </section>

      <div className="pg-split">
        <section className="pg-card">
          <header className="pg-card__h"><h2>{t("pickWindow")}</h2><p>{t("pickWindowP")}</p></header>
          <div className="pg-modes" role="radiogroup" aria-label={t("pickWindow")}>
            {MODES.map((m) => {
              const dis = !!zone?.suspended && m.live;
              return (
                <button key={m.id} role="radio" aria-checked={mode === m.id} disabled={dis} className={"pg-mode" + (mode === m.id ? " is-sel" : "") + (m.judge ? " is-judge" : "")} onClick={() => setMode(m.id)}>
                  <m.icon size={20} /><div><strong>{t(m.title)}</strong><span>{dis ? t("modeUnavail") : t(m.desc)}</span></div>
                </button>
              );
            })}
          </div>
          <details className="pg-wallet-box">
            <summary className="pg-wallet-box__sum">
              <Wallet size={15} />
              <span>{t("walletToggle")}</span>
              {payoutAddr.trim() && isValidCkt(payoutAddr) && <span className="pg-wallet-pill mono">{short(payoutAddr.trim(), 6)}</span>}
            </summary>
            <div className="pg-wallet-box__body">
              <p className="pg-wallet-box__sub">{t("walletSub")}</p>
              <div className="pg-wallet-row">
                <input
                  type="text"
                  className="pg-wallet-input mono"
                  value={payoutAddr}
                  onChange={(e) => { setPayoutAddr(e.target.value); setJoyNote(undefined); }}
                  placeholder={t("walletPlaceholder")}
                  spellCheck={false}
                  autoComplete="off"
                  aria-label={t("walletToggle")}
                />
                <button type="button" className="pg-btn pg-btn--ghost pg-btn--sm" onClick={() => fillWithJoyId("buy")} disabled={joyBusy}>
                  <Fingerprint size={15} /> {joyBusy ? t("walletJoyIdBusy") : t("walletJoyId")}
                </button>
                {payoutAddr && (
                  <button type="button" className="pg-btn pg-btn--ghost pg-btn--sm" onClick={() => { setPayoutAddr(""); setJoyNote(undefined); }} aria-label={t("walletClear")}>
                    <X size={14} />
                  </button>
                )}
              </div>
              {payoutAddr.trim() && (
                <p className={"pg-wallet-hint " + (isValidCkt(payoutAddr) ? "is-ok" : "is-bad")}>
                  {isValidCkt(payoutAddr) ? t("walletHintOk") : t("walletHintBad")}
                </p>
              )}
              {joyNote && <p className="pg-wallet-hint">{joyNote}</p>}
            </div>
          </details>
          <div className="pg-buy">
            <div className="pg-buy__sum">
              <span>{zone ? zone.name : t("pickZoneFirst")}{zone?.rainProbPct != null && " · " + t("probNext", { p: Math.round(zone.rainProbPct) })}</span>
              <strong>{fmtCkb(premium)} <ArrowRight size={16} /> {fmtCkb(zone?.payoutCkb ?? meta?.payoutCkb)}</strong>
            </div>
            <button className="pg-btn pg-btn--primary" disabled={!zone || blocked || (!!action && !action.done && !action.error && !action.waiting)} onClick={buy}>
              <ShieldCheck size={18} /> {t("lockBtn")}
            </button>
          </div>
          {blocked && <p className="pg-warn">{t("blockedRain")}</p>}
          <ActionTheatre stages={action?.kind === "resolve" ? RESOLVE : BUY} running={!!action && !action.done && !action.error && !action.waiting} done={!!action?.done} error={action?.error} startedAt={action?.startedAt} />
          {action?.waiting && <p className="pg-note">{action.waiting}. {t("waitAuto")}</p>}
          <RpcTrace trace={trace} />
        </section>

        <section className="pg-card pg-card--viz">
          <header className="pg-card__h"><h2>{t("inflight")}</h2><p>{t("inflightP")}</p></header>
          <HoldLockViz phase={phase} amount={fmtCkb(policy?.payoutCkb ?? zone?.payoutCkb ?? meta?.payoutCkb)} />
          {policy && (
            <dl className="pg-facts">
              <div><dt>{t("fPolicy")}</dt><dd className="mono">{policy.id}</dd></div>
              <div><dt>{t("fStatus")}</dt><dd className={"st st--" + policy.status}>{t(("status_" + policy.status) as Key)}</dd></div>
              <div><dt>{t("rcHash")}</dt><dd className="mono">{short(policy.paymentHash, 8)}</dd></div>
              <div><dt>{t("rcLock")}</dt><dd>{policy.lockLatencyMs !== undefined ? policy.lockLatencyMs + " ms" : "—"}</dd></div>
              <div><dt>{t("rcWindow")}</dt><dd>{policy.isReplay ? t("rcReplay") : fmtRange(policy.windowStart, policy.windowEnd)}</dd></div>
              {left !== undefined && !final && <div><dt>{t("fCloses")}</dt><dd className="mono">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</dd></div>}
              {policy.settleLatencyMs !== undefined && <div><dt>{t("fSettled")}</dt><dd className="mono">{policy.settleLatencyMs} ms</dd></div>}
            </dl>
          )}
        </section>
      </div>

      {policy && final && (
        <section className="pg-card pg-card--receipt">
          <header className="pg-card__h">
            <h2>{policy.status === "paid" ? t("fPaidH") : policy.status === "failed" ? t("fVoidH") : t("fDryH")}</h2>
            <p>{policy.status === "paid" ? t("fPaidP") + (policy.settleLatencyMs !== undefined ? " " + t("inMs", { ms: policy.settleLatencyMs }) : "")
              : policy.status === "failed" ? policy.note ?? t("fVoidP")
              : t("fDryP")}</p>
            <p>{t("fRainLine", { mm: fmtMm(policy.observedMm), th: fmtMm(policy.thresholdMm) })}{policy.reading?.replay ? ", " + t("fFromArchive", { when: fmtReplayHour(policy.reading.replay.hourLocal) }) : ""}.</p>
          </header>

          {policy.status === "paid" && (
            policy.claimTxHash ? (
              <div className="pg-claim-card is-claimed">
                <div className="pg-claim-card__top">
                  <span className="pg-claim-badge"><CheckCircle2 size={16} /> {t("claimDoneBadge")}</span>
                  {policy.payoutAddress && <span className="mono pg-claim-addr">{short(policy.payoutAddress, 8)}</span>}
                </div>
                <a className="pg-claim-link mono" href={claimExplorerUrl || txUrl(policy.claimTxHash)} target="_blank" rel="noreferrer">
                  {t("claimExplorer")} ({short(policy.claimTxHash, 8)}) <ExternalLink size={14} />
                </a>
              </div>
            ) : (
              <div className="pg-claim-card">
                <div className="pg-claim-card__h">
                  <strong>{t("claimTitle")}</strong>
                  <p>{t("claimSub")}</p>
                </div>
                <div className="pg-wallet-row">
                  <input
                    type="text"
                    className="pg-wallet-input mono"
                    value={claimAddr}
                    onChange={(e) => { setClaimAddr(e.target.value); setClaimErr(undefined); }}
                    placeholder={t("walletPlaceholder")}
                    spellCheck={false}
                    autoComplete="off"
                    aria-label={t("claimTitle")}
                  />
                  <button type="button" className="pg-btn pg-btn--ghost pg-btn--sm" onClick={() => fillWithJoyId("claim")} disabled={joyBusy || claimBusy}>
                    <Fingerprint size={15} /> {joyBusy ? t("walletJoyIdBusy") : t("walletJoyId")}
                  </button>
                  <button type="button" className="pg-btn pg-btn--primary" onClick={claimL1} disabled={claimBusy}>
                    {claimBusy ? t("claimBusy") : t("claimBtn")}
                  </button>
                </div>
                {claimErr && <p className="pg-warn">{claimErr}</p>}
                {joyNote && <p className="pg-wallet-hint">{joyNote}</p>}
              </div>
            )
          )}

          <PolicyReceipt policy={policy} action={<a className="pg-btn pg-btn--primary" href={"#/app/verify/" + encodeURIComponent(policy.id)}>{t("verifyThis")} <ArrowRight size={16} /></a>} />
        </section>
      )}
      <div className="pg-mobile-cta">
        <div>
          <small>{zone ? zone.name : t("pickZoneFirst")}</small>
          <strong>{fmtCkb(premium)} → {fmtCkb(zone?.payoutCkb ?? meta?.payoutCkb)}</strong>
        </div>
        <button className="pg-btn pg-btn--primary pg-btn--sm" disabled={!zone || blocked || (!!action && !action.done && !action.error && !action.waiting)} onClick={buy}>
          <ShieldCheck size={16} /> {t("lockBtn")}
        </button>
      </div>
    </div>
  );
}
