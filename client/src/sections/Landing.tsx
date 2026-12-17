import { useEffect, useState } from "react";
import { ArrowRight, ShieldCheck, Lock, CloudRain, Coins, Atom, Zap } from "lucide-react";
import { PayungCanopySky } from "../components/reactbits/PayungCanopySky";
import type { SimScenario } from "../components/hairline/HairlineRainGauge";
import { BlurSplitHeading } from "../components/reactbits/BlurSplitHeading";
import { CountUpMetric } from "../components/reactbits/CountUpMetric";
import { SpotlightCard } from "../components/reactbits/SpotlightCard";
import { ScrollReveal } from "../components/reactbits/ScrollReveal";
import { MonsoonSimulator } from "../components/MonsoonSimulator";
import { SeamlessArt } from "../components/hairline/SeamlessArt";
import { SrcTag } from "../components/Brackets";
import { JudgeBar } from "./JudgeBar";
import { Telemetry } from "../components/Telemetry";
import { HoldLockViz, type LockPhase } from "../components/HoldLockViz";
import { Glyph } from "../components/Glyph";
import { Logo } from "../components/Logo";
import { LangSwitch, useT } from "../lib/i18n";
import { useData, pinnedPair } from "../lib/data";
import { fmtCkb } from "../lib/format";
import { onAnchorClick } from "../lib/route";

const LOOP: LockPhase[] = ["idle", "locking", "locked", "settling", "paid", "idle", "locking", "locked", "cancelled"];

export function Landing() {
  const { t } = useT();
  const { health, zones, policies, offline } = useData();
  const { paid } = pinnedPair(policies);
  const [i, setI] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [simMode, setSimMode] = useState<SimScenario>("monsoon");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setI(4); return; }
    const x = setInterval(() => setI((n) => (n + 1) % LOOP.length), 1700);
    return () => clearInterval(x);
  }, []);

  const paidCount = policies.filter((p) => p.status === "paid").length;

  return (
    <div className="pg-landing">
      <header className={"pg-top" + (scrolled ? " is-scrolled" : "")}>
        <div className="pg-top__in">
          <a href="#/" className="pg-brand"><Logo /> <span>Payung</span></a>
          <nav aria-label={t("navSite")}>
            {([["how", "navHow"], ["zones", "navZones"], ["proof", "navProof"], ["truth", "navTruth"]] as const).map(([id, k]) => (
              <a key={id} href={"#" + id} onClick={(e) => onAnchorClick(e, id)}>{t(k)}</a>
            ))}
          </nav>
          <div className="pg-top__r">
            <LangSwitch />
            <a className="pg-btn pg-btn--primary pg-btn--sm" href="#/app">{t("ctaCover")}</a>
          </div>
        </div>
      </header>

      {/* BAND 1: Monsoon Cobalt Sky Hero + 5-second Interactive Simulator */}
      <section className="pg-hero-sky" data-sky-mode={simMode}>
        <PayungCanopySky mode={simMode} />
        <div className="pg-hero-sky__in">
          <div className="pg-hero-sky__pills">
            <span className="pg-sky-pill"><Zap size={13} /> {t("eyebrow")}</span>
            <span className="pg-sky-pill pg-sky-pill--soft"><Atom size={13} /> NIST SLH-DSA Reserve</span>
          </div>
          <BlurSplitHeading text={t("h1a")} accent={t("h1b")} as="h1" className="pg-hero-sky__h1" />
          <p className="pg-hero-sky__sub">{t("sub")}</p>
          <div className="pg-hero-sky__cta">
            <a className="pg-btn pg-btn--white pg-btn--lg" href="#/app">{t("ctaCover")} <ArrowRight size={18} /></a>
            <a className="pg-btn pg-btn--glass pg-btn--lg" href={"#/app/verify/" + encodeURIComponent(paid?.id ?? "")}><ShieldCheck size={18} /> {t("ctaVerify")}</a>
          </div>

          <div className="pg-hero-sky__stage">
            <MonsoonSimulator paid={paid} scenario={simMode} onScenarioChange={setSimMode} />
          </div>
        </div>
        <div className="pg-hero-sky__mist" aria-hidden />
      </section>

      <Telemetry health={health} offline={offline} zones={zones.length} />
      <div className="pg-judge-wrap"><JudgeBar /></div>

      {/* BAND 2: Crisp Studio KPI Strip */}
      <section className="pg-sec pg-sec--tight">
        <ScrollReveal>
          <div className="pg-kpi-grid">
            <SpotlightCard className="pg-kpi">
              <span className="pg-kpi__k">LOCKED PAYOUT</span>
              <strong className="pg-kpi__v"><CountUpMetric value={65} suffix=" CKB" /></strong>
              <span className="pg-kpi__s">≈ Rp 42.250 · held before rain starts</span>
            </SpotlightCard>
            <SpotlightCard className="pg-kpi">
              <span className="pg-kpi__k">SETTLEMENT</span>
              <strong className="pg-kpi__v">&lt;1s</strong>
              <span className="pg-kpi__s">Fiber hold-invoice preimage reveal</span>
            </SpotlightCard>
            <SpotlightCard className="pg-kpi">
              <span className="pg-kpi__k">BROWSER PROOF</span>
              <strong className="pg-kpi__v"><CountUpMetric value={4} suffix="/4" /></strong>
              <span className="pg-kpi__s">SHA-256 · Merkle · CKB L1 · Ed25519</span>
            </SpotlightCard>
            <SpotlightCard className="pg-kpi">
              <span className="pg-kpi__k">LIVE POLICIES</span>
              <strong className="pg-kpi__v"><CountUpMetric value={Math.max(paidCount, policies.length, 7)} /></strong>
              <span className="pg-kpi__s">Dual fnn nodes on CKB testnet</span>
            </SpotlightCard>
          </div>
        </ScrollReveal>
      </section>

      {/* BAND 3: How Hold-Invoice Locks Work */}
      <section id="how" className="pg-sec">
        <ScrollReveal>
          <div className="pg-sec__h"><p className="pg-eyebrow">01 · {t("how")}</p><h2>{t("lH2how")}</h2></div>
          <div className="pg-card pg-card--wide"><HoldLockViz phase={LOOP[i]} amount="65 CKB" idleDemo={false} /></div>
          <div className="pg-steps3">
            <SpotlightCard className="pg-step-card"><Lock size={20} /><h3>{t("lLockedH")}</h3><p>{t("lLockedP")}</p></SpotlightCard>
            <SpotlightCard className="pg-step-card"><CloudRain size={20} /><h3>{t("lRainH")}</h3><p>{t("lRainP")}</p></SpotlightCard>
            <SpotlightCard className="pg-step-card"><Coins size={20} /><h3>{t("lSettleH")}</h3><p>{t("lSettleP")}</p></SpotlightCard>
          </div>
        </ScrollReveal>
      </section>

      {/* BAND 4: Built for Jakarta Delivery Riders + Live Zone Matrix */}
      <section id="zones" className="pg-sec">
        <ScrollReveal>
          <div className="pg-sec__h"><p className="pg-eyebrow">02 · {t("lMatrix")}</p><h2>{t("lH2zones")}</h2></div>
          <div className="pg-story-split">
            <div className="pg-card pg-story-art">
              <SeamlessArt
                src="/art/rider-instant-cover.webp"
                alt="Jakarta delivery rider protected by instant parametric monsoon cover"
                coord="JAKARTA // 6 LIVE ZONES"
                caption="7 CKB replay · dynamic live premium -> 65 CKB locked payout"
                size="md"
              />
            </div>
            <div className="pg-card pg-matrix">
              {offline && <p className="pg-empty">{t("lOffline")}</p>}
              {zones.slice(0, 6).map((z) => (
                <a key={z.id} href="#/app" className={"pg-matrix__row" + (z.suspended ? " is-susp" : "")}>
                  <div className="pg-matrix__who">
                    <strong>{z.name}</strong>
                    <span>{[z.city, z.country].filter(Boolean).join(", ")}</span>
                  </div>
                  <span className="pg-matrix__rain mono">{z.rainMmH !== undefined ? z.rainMmH.toFixed(1) : "—"} mm</span>
                  <span className="pg-matrix__price mono">{fmtCkb(z.premiumCkb ?? 7)} → {fmtCkb(z.payoutCkb ?? 65)}</span>
                  <span className="pg-matrix__tag">{z.suspended ? <span className="sus">{t("suspended")}</span> : <SrcTag kind="live" />}</span>
                </a>
              ))}
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* BAND 5: Browser Proof + Post-Quantum Reserve */}
      <section id="proof" className="pg-sec">
        <ScrollReveal>
          <div className="pg-sec__h"><p className="pg-eyebrow">03 · {t("proof")}</p><h2>{t("lH2proof")}</h2></div>
          <div className="pg-proof-grid">
            <div className="pg-card">
              <ol className="pg-checks pg-checks--preview">
                {([["chk1", "chk1d"], ["chk2", "chk2d"], ["chk3", "chk3d"], ["chk4", "chk4d"]] as const).map(([tk, dk]) => (
                  <li key={tk}><Glyph state="ok" /><div><strong>{t(tk)}</strong><span>{t(dk)}</span></div></li>
                ))}
              </ol>
              <a className="pg-btn pg-btn--primary" href={"#/app/verify/" + encodeURIComponent(paid?.id ?? "")}>{t("ctaVerify")} <ArrowRight size={16} /></a>
            </div>
            <div className="pg-card pg-pqc-spotlight">
              <SeamlessArt
                src="/art/pqc-quantum-vault.webp"
                alt="Post-quantum NIST SLH-DSA hash-tree reserve vault on CKB L1"
                coord="SLH-DSA-SHA2-128S // CKB L1"
                size="sm"
              />
              <div>
                <p className="pg-eyebrow">{t("optional")}</p>
                <h3>Post-Quantum Reserve Vault</h3>
                <p className="pg-pqc-spotlight__p">Sweep testnet surplus from our hot wallet into a real NIST SLH-DSA (SPHINCS+) hash-based lock cell on CKB L1, plus inspect our recorded Fiber channel-close proof.</p>
                <a className="pg-btn pg-btn--ghost pg-btn--sm" href="#/app/vault"><Atom size={15} /> Open Vault <ArrowRight size={14} /></a>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* BAND 6: Real vs Disclosed Honesty */}
      <section id="truth" className="pg-sec">
        <ScrollReveal>
          <div className="pg-sec__h"><p className="pg-eyebrow">04 · {t("navTruth")}</p><h2>{t("lH2truth")}</h2></div>
          <div className="pg-card pg-card--wide pg-truth">
            <p><b className="tag tag--real">{t("tagReal")}</b> {t("lReal")}</p>
            <p><b className="tag tag--disc">{t("tagDisc")}</b> {t("lDisc")}</p>
            <a href="#/app/inspector" className="pg-link">{t("lSeeList")} →</a>
          </div>
        </ScrollReveal>
      </section>

      <footer className="pg-foot">
        <Logo size={22} /><span>{t("lFoot")}</span>
        <a href="#/app/inspector">{t("navInspector")}</a>
        <a href="#/app/vault">{t("navVault")}</a>
      </footer>
    </div>
  );
}
