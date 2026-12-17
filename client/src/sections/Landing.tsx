import { ArrowRight, ShieldCheck, Lock, CloudRain, Coins } from "lucide-react";
import { HalftoneSky } from "../components/HalftoneSky";
import { Brackets, SrcTag } from "../components/Brackets";
import { JudgeBar } from "./JudgeBar";
import { Telemetry } from "../components/Telemetry";
import { HoldLockViz, type LockPhase } from "../components/HoldLockViz";
import { PolicyReceipt, RecordedReceipt } from "../components/Receipt";
import { Glyph } from "../components/Glyph";
import { Logo } from "../components/Logo";
import { LangSwitch, useT } from "../lib/i18n";
import { useData, pinnedPair } from "../lib/data";
import { fmtCkb } from "../lib/format";
import { useEffect, useState } from "react";
import { onAnchorClick } from "../lib/route";

const LOOP: LockPhase[] = ["idle", "locking", "locked", "settling", "paid", "idle", "locking", "locked", "cancelled"];

export function Landing() {
  const { t } = useT();
  const { health, zones, policies, offline } = useData();
  const { paid } = pinnedPair(policies);
  const [i, setI] = useState(0);
  useEffect(() => { if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setI(4); return; } const x = setInterval(() => setI((n) => (n + 1) % LOOP.length), 1700); return () => clearInterval(x); }, []);
  const rainNow = zones.length ? zones.reduce((m, z) => Math.max(m, z.rainMmH ?? 0), 0) : 0;

  return (
    <div className="pg-landing">
      <header className="pg-top">
        <a href="#/" className="pg-brand"><Logo /> <span>Payung</span></a>
        <nav aria-label={t("navSite")}>
          {([["how", "navHow"], ["zones", "navZones"], ["proof", "navProof"], ["truth", "navTruth"]] as const).map(([id, k]) => <a key={id} href={"#" + id} onClick={(e) => onAnchorClick(e, id)}>{t(k)}</a>)}
        </nav>
        <div className="pg-top__r"><LangSwitch /><a className="pg-btn pg-btn--primary pg-btn--sm" href="#/app">{t("ctaCover")}</a></div>
      </header>

      <section className="pg-hero">
        <HalftoneSky className="pg-hero__sky" intensity={0.5 + Math.min(1, rainNow / 4)} />
        <Brackets className="pg-hero__frame">
          <div className="pg-hero__copy">
            <p className="pg-eyebrow">{t("eyebrow")}</p>
            <h1><span>{t("h1a")}</span> <em>{t("h1b")}</em></h1>
            <p className="pg-lead">{t("sub")}</p>
            <div className="pg-hero__cta">
              <a className="pg-btn pg-btn--primary pg-btn--lg" href="#/app">{t("ctaCover")} <ArrowRight size={18} /></a>
              <a className="pg-btn pg-btn--bracket pg-btn--lg" href={"#/app/verify/" + encodeURIComponent(paid?.id ?? "")}><ShieldCheck size={18} /> {t("ctaVerify")}</a>
            </div>
          </div>
          <div className="pg-hero__receipt">
            {paid ? <PolicyReceipt policy={paid} /> : <RecordedReceipt />}
            <div className="pg-hero__tag">{paid ? (paid.isReplay ? <SrcTag kind="replay" label={t(paid.mode === "replay_dry" ? "replayDryTag" : "replayMonsoonTag")} /> : <SrcTag kind="live" />) : <SrcTag kind="recorded" />}</div>
          </div>
        </Brackets>
      </section>
      <Telemetry health={health} offline={offline} zones={zones.length} />
      <div className="pg-judge-wrap"><JudgeBar /></div>

      <section id="how" className="pg-sec">
        <div className="pg-sec__h"><p className="pg-eyebrow">01 · {t("how")}</p><h2>{t("lH2how")}</h2></div>
        <div className="pg-card pg-card--wide"><HoldLockViz phase={LOOP[i]} amount="65 CKB" idleDemo={false} /></div>
        <div className="pg-steps3">
          <article><Lock size={22} /><h3>{t("lLockedH")}</h3><p>{t("lLockedP")}</p></article>
          <article><CloudRain size={22} /><h3>{t("lRainH")}</h3><p>{t("lRainP")}</p></article>
          <article><Coins size={22} /><h3>{t("lSettleH")}</h3><p>{t("lSettleP")}</p></article>
        </div>
      </section>

      <section id="zones" className="pg-sec">
        <div className="pg-sec__h"><p className="pg-eyebrow">02 · {t("lMatrix")}</p><h2>{t("lH2zones")}</h2></div>
        <div className="pg-card pg-card--wide pg-matrix">
          {offline && <p className="pg-empty">{t("lOffline")}</p>}
          {zones.slice(0, 6).map((z) => (
            <a key={z.id} href="#/app" className={"pg-matrix__row" + (z.suspended ? " is-susp" : "")}>
              <strong>{z.name}</strong><span>{[z.city, z.country].filter(Boolean).join(", ")}</span>
              <span className="mono">{z.rainMmH !== undefined ? z.rainMmH.toFixed(1) : "—"} mm · {t("lastHour")}</span>
              <span>{fmtCkb(z.premiumCkb)} → {fmtCkb(z.payoutCkb)}{z.rainProbPct != null && <small className="pg-prob">{t("probNext", { p: Math.round(z.rainProbPct) })}</small>}</span>
              {z.suspended ? <span className="sus">{t("suspended")}</span> : <SrcTag kind="live" />}
            </a>
          ))}
        </div>
      </section>

      <section id="proof" className="pg-sec">
        <div className="pg-sec__h"><p className="pg-eyebrow">03 · {t("proof")}</p><h2>{t("lH2proof")}</h2></div>
        <div className="pg-proof4">
          {[[t("chk1"), t("lp1")], [t("chk2"), t("lp2")], [t("chk3"), t("lp3")], [t("chk4"), t("lp4")]].map(([a, b]) => (
            <div key={a} className="pg-card"><Glyph state="ok" /><strong>{a}</strong><span>{b}</span></div>
          ))}
        </div>
        <a className="pg-btn pg-btn--primary pg-btn--lg" href={"#/app/verify/" + encodeURIComponent(paid?.id ?? "")}>{t("lRunThem")} <ArrowRight size={18} /></a>
      </section>

      <section id="truth" className="pg-sec">
        <div className="pg-sec__h"><p className="pg-eyebrow">04 · {t("navTruth")}</p><h2>{t("lH2truth")}</h2></div>
        <div className="pg-card pg-card--wide pg-truth">
          <p><b className="tag tag--real">{t("tagReal")}</b> {t("lReal")}</p>
          <p><b className="tag tag--disc">{t("tagDisc")}</b> {t("lDisc")}</p>
          <a href="#/app/inspector" className="pg-link">{t("lSeeList")} →</a>
        </div>
      </section>

      <footer className="pg-foot"><Logo size={22} /><span>{t("lFoot")}</span></footer>
    </div>
  );
}
