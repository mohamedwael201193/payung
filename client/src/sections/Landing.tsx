import { useEffect, useState } from "react";
import { ArrowRight, ShieldCheck, Atom, Zap, Terminal, CheckCircle2 } from "lucide-react";
import { PayungCanopySky } from "../components/reactbits/PayungCanopySky";
import { PayungFooterHorizon } from "../components/reactbits/PayungFooterHorizon";
import type { SimScenario } from "../components/hairline/HairlineRainGauge";
import { BlurSplitHeading } from "../components/reactbits/BlurSplitHeading";
import { CountUpMetric } from "../components/reactbits/CountUpMetric";
import { ScrollReveal } from "../components/reactbits/ScrollReveal";
import { MonsoonSimulator } from "../components/MonsoonSimulator";
import { SeamlessArt } from "../components/hairline/SeamlessArt";
import {
  BLUEPRINT_STAGES,
  HairlineProtocolBlueprint,
  useBlueprintStage,
} from "../components/hairline/HairlineProtocolBlueprint";
import { HairlineEconomicsChart } from "../components/hairline/HairlineEconomicsChart";
import { HairlineDualProofFigure } from "../components/hairline/HairlineDualProofFigure";
import { SrcTag } from "../components/Brackets";
import { JudgeBar } from "./JudgeBar";
import { Telemetry } from "../components/Telemetry";
import { Glyph } from "../components/Glyph";
import { Logo } from "../components/Logo";
import { LangSwitch, useT } from "../lib/i18n";
import { useData, pinnedPair } from "../lib/data";
import { getStats, type ProtocolStats } from "../lib/api";
import { fmtCkb } from "../lib/format";
import { onAnchorClick } from "../lib/route";

export function Landing() {
  const { t, lang } = useT();
  const isId = lang === "id";
  const { health, zones, policies, offline } = useData();
  const { paid } = pinnedPair(policies);
  const [scrolled, setScrolled] = useState(false);
  const [simMode, setSimMode] = useState<SimScenario>("monsoon");
  const [stats, setStats] = useState<ProtocolStats | null>(null);
  const bp = useBlueprintStage();
  const activeStage = BLUEPRINT_STAGES[bp.stage];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () => {
      getStats().then((s) => { if (alive) setStats(s); }).catch(() => { /* graceful fallback */ });
    };
    load();
    const id = setInterval(load, 15000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const verifyHref = paid?.id ? "#/app/verify/" + encodeURIComponent(paid.id) : "#/app/verify";

  return (
    <div id="top" className="pg-landing">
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

      {/* BAND 1: Monsoon Cobalt Sky Hero + 5-second Interactive Simulator (INTACT) */}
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
            <a className="pg-btn pg-btn--white pg-btn--lg" href="#/app">{t("ctaHeroCover")} <ArrowRight size={18} /></a>
            <a className="pg-btn pg-btn--glass pg-btn--lg" href={verifyHref}><ShieldCheck size={18} /> {t("ctaHeroVerify")}</a>
          </div>

          <div className="pg-hero-sky__stage">
            <MonsoonSimulator paid={paid} scenario={simMode} onScenarioChange={setSimMode} />
          </div>
        </div>
        <div className="pg-hero-sky__mist" aria-hidden />
      </section>

      <Telemetry health={health} offline={offline} zones={zones.length} />
      <div className="pg-judge-wrap"><JudgeBar /></div>

      {/* BAND 2: Live Protocol Telemetry Band (Hairline 4-Cell Spec Strip) */}
      <section className="pg-sec pg-sec--tight" aria-label="Protocol specifications">
        <ScrollReveal>
          <div className="hl-spec-strip">
            <div className="hl-spec-cell">
              <span className="hl-spec-cell__tag mono">SPEC 01 · HTLC SETTLEMENT</span>
              <strong className="hl-spec-cell__val">
                {stats?.p50SettleMs != null ? <CountUpMetric value={Math.round(stats.p50SettleMs)} suffix=" ms" /> : "<1 s"}
              </strong>
              <span className="hl-spec-cell__sub">
                {stats?.p50SettleMs != null
                  ? (isId
                    ? `Median p50 Fiber${stats.p95SettleMs != null ? ` · p95 ${Math.round(stats.p95SettleMs)} ms` : ""} · fnn v0.11.0-rc2`
                    : `Live p50 settle${stats.p95SettleMs != null ? ` · p95 ${Math.round(stats.p95SettleMs)} ms` : ""} · fnn v0.11.0-rc2`)
                  : (isId ? "Pencairan preimage Fiber · fnn v0.11.0-rc2" : "Real Fiber hold-invoice reveal · fnn v0.11.0-rc2")}
              </span>
            </div>
            <div className="hl-spec-cell">
              <span className="hl-spec-cell__tag mono">{stats ? "SPEC 02 · TOTAL SETTLED" : "SPEC 02 · JAKARTA PAYOUT"}</span>
              <strong className="hl-spec-cell__val">
                <CountUpMetric value={stats && stats.totalSettledCkb > 0 ? stats.totalSettledCkb : 65} suffix=" CKB" />
              </strong>
              <span className="hl-spec-cell__sub">
                {stats
                  ? (isId
                    ? `${stats.paidPolicies} cair · ${stats.cancelledPolicies} batal · 65 CKB/polis`
                    : `${stats.paidPolicies} paid · ${stats.cancelledPolicies} cancelled · 65 CKB/policy`)
                  : (isId ? "≈ Rp 42.250 · terkunci sebelum hujan turun" : "≈ Rp 42.250 · locked in-flight before rain")}
              </span>
            </div>
            <div className="hl-spec-cell">
              <span className="hl-spec-cell__tag mono">{stats ? "SPEC 03 · LIVE VS REPLAY" : "SPEC 03 · CKB L1 ORACLE"}</span>
              <strong className="hl-spec-cell__val">
                {stats ? `${stats.livePolicies} / ${stats.replayPolicies}` : <CountUpMetric value={64} suffix="-leaf" />}
              </strong>
              <span className="hl-spec-cell__sub">
                {stats
                  ? (isId
                    ? `${stats.livePolicies} langsung · ${stats.replayPolicies} replay · ${stats.anchorSlotsUsed}/${stats.anchorSlotsTotal} slot L1`
                    : `${stats.livePolicies} live · ${stats.replayPolicies} replay · ${stats.anchorSlotsUsed}/${stats.anchorSlotsTotal} L1 slots`)
                  : (isId ? "Akar Merkle Ed25519 · Epoch 1 di CKB L1" : "Ed25519 Merkle root · Epoch 1 on CKB L1")}
              </span>
            </div>
            <div className="hl-spec-cell">
              <span className="hl-spec-cell__tag mono">{stats ? "SPEC 04 · L1 CLAIMS & PQC" : "SPEC 04 · QUANTUM VAULT"}</span>
              <strong className="hl-spec-cell__val">
                {stats ? <CountUpMetric value={stats.l1ClaimsCount} suffix={stats.l1ClaimsCount === 1 ? " L1 tx" : " L1 txs"} /> : <CountUpMetric value={128} suffix="-bit" />}
              </strong>
              <span className="hl-spec-cell__sub">
                {stats
                  ? (isId ? "Klaim L1 nyata · Vault NIST SLH-DSA-128s" : "Real CKB L1 claims · NIST SLH-DSA-128s vault")
                  : (isId ? "Cadangan NIST SLH-DSA (SPHINCS+) di L1" : "NIST SLH-DSA-SHA2-128s SPHINCS+ L1 lock")}
              </span>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* BAND 3: Section 1 — Interactive Hairline Protocol Blueprint (7/5 Asymmetric Showcase) */}
      <section id="how" className="pg-sec">
        <ScrollReveal>
          <div className="pg-sec__h pg-sec__h--split">
            <div>
              <p className="pg-eyebrow">01 · {t("how")}</p>
              <h2>{t("lH2how")}</h2>
            </div>
            <p className="pg-sec__lead">
              {isId
                ? "Klik tahapan pada cetak biru arsitektur untuk melihat panggilan RPC Fiber nyata dan bagaimana santunan terkunci sebelum premi dibayar."
                : "Click any stage on the architectural blueprint to inspect the exact Fiber RPC call and why no claim adjuster is ever needed."}
            </p>
          </div>

          <div className="hl-bento-75">
            <div className="pg-card hl-panel-pad">
              <HairlineProtocolBlueprint
                stage={bp.stage}
                onSelect={bp.select}
                autoPlay={bp.autoPlay}
                onToggleAuto={bp.toggleAuto}
              />
            </div>

            <aside className="pg-card hl-inspector-card" aria-live="polite">
              <div className="hl-inspector-card__top">
                <div className="hl-bp__meta mono">
                  <span className="hl-fig-tag">FIG. 02</span>
                  <span>STAGE {activeStage.code} // {activeStage.timing}</span>
                </div>
                <h3>{isId ? activeStage.titleId : activeStage.titleEn}</h3>
                <p>{isId ? activeStage.summaryId : activeStage.summaryEn}</p>
              </div>

              <div className="hl-rpc-box">
                <div className="hl-rpc-box__h mono">
                  <Terminal size={13} />
                  <span>{activeStage.rpc}</span>
                </div>
                <pre className="mono">{activeStage.payload}</pre>
              </div>

              <div className="hl-why-micro">
                <span className="hl-why-micro__k mono">
                  {isId ? "MENGAPA ASURANSI LAMA GAGAL DI MIKRO" : "WHY LEGACY INSURANCE FAILS MICRO-RIDERS"}
                </span>
                <ul>
                  <li>
                    <CheckCircle2 size={14} />
                    <span>
                      {isId
                        ? "Premi Rp 4.550–18.200 (5–28 CKB): mustahil diproses secara manual."
                        : "5–28 CKB micro-premium: human claims review costs more than the policy."}
                    </span>
                  </li>
                  <li>
                    <CheckCircle2 size={14} />
                    <span>
                      {isId
                        ? "Hold-invoice Fiber mengunci dana penjamin di awal tanpa risiko gagal bayar."
                        : "Fiber hold-invoices lock insurer collateral up front — zero counterparty risk."}
                    </span>
                  </li>
                </ul>
              </div>
            </aside>
          </div>
        </ScrollReveal>
      </section>

      {/* BAND 4: Section 2 — Asymmetric Bento Grid: Jakarta Monsoon Economics + Seamless Art + Live 6-Zone Matrix */}
      <section id="zones" className="pg-sec">
        <ScrollReveal>
          <div className="pg-sec__h pg-sec__h--split">
            <div>
              <p className="pg-eyebrow">02 · {t("lMatrix")}</p>
              <h2>{t("lH2zones")}</h2>
            </div>
            <p className="pg-sec__lead">
              {isId
                ? "Geser curah hujan untuk menguji ambang 2,0 mm, pembayaran instan Rp 42.250, dan pagar anti-moral-hazard HTTP 409."
                : "Drag the rainfall threshold to inspect the 2.0 mm parametric step curve, instant 65 CKB settlement, and HTTP 409 moral-hazard guard."}
            </p>
          </div>

          <div className="hl-bento-75">
            <div className="pg-card hl-panel-pad">
              <HairlineEconomicsChart />
            </div>

            <div className="pg-card hl-rider-card">
              <SeamlessArt
                src="/art/rider-instant-cover.webp"
                alt="Jakarta delivery rider protected by instant parametric monsoon cover"
                coord="JAKARTA // 30-MIN SHIFT COVER"
                caption={isId ? "Premi 7 CKB replay → santunan 65 CKB terkunci" : "7 CKB replay · dynamic live premium → 65 CKB payout"}
                size="md"
              />
              <div className="hl-rider-card__copy">
                <span className="hl-fig-tag mono">GOJEK &amp; GRAB SHIFT ECONOMICS</span>
                <h3>
                  {isId
                    ? "Hujan deras di Kemang memotong pesanan kurir dalam hitungan menit."
                    : "A sudden Jakarta downpour cuts rider earnings in minutes."}
                </h3>
                <p>
                  {isId
                    ? "Alih-alih mengunggah foto jalan banjir dan menunggu berminggu-minggu, Payung mencairkan 65 CKB (≈ Rp 42.250) otomatis begitu data Open-Meteo melewati 2,0 mm."
                    : "Instead of filing photos and waiting weeks for an adjuster, Payung unlocks 65 CKB (≈ Rp 42.250) automatically the moment Open-Meteo crosses 2.0 mm."}
                </p>
                <a className="pg-btn pg-btn--primary" href="#/app">
                  {isId ? "Lindungi Shift 30 Menit Sekarang" : "Protect a 30-Min Shift Now"} <ArrowRight size={16} />
                </a>
              </div>
            </div>
          </div>

          {/* Live 6-Zone Weather Matrix integrated below the Bento */}
          <div className="pg-card hl-zones-card">
            <div className="hl-zones-card__h">
              <div className="hl-bp__meta mono">
                <span className="hl-fig-tag">LIVE FEED</span>
                <span>{isId ? "6 ZONA PENGIRIMAN · OPEN-METEO" : "6 LIVE DELIVERY ZONES · OPEN-METEO"}</span>
              </div>
              <a href="#/app" className="pg-link mono">
                {isId ? "Buka semua zona →" : "Open cover calculator →"}
              </a>
            </div>
            <div className="pg-matrix hl-zones-grid">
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

      {/* BAND 5: Section 3 — Cryptographic Trust & Post-Quantum L1 Vault Showcase */}
      <section id="proof" className="pg-sec">
        <ScrollReveal>
          <div className="pg-sec__h pg-sec__h--split">
            <div>
              <p className="pg-eyebrow">03 · {t("proof")}</p>
              <h2>{t("lH2proof")}</h2>
            </div>
            <p className="pg-sec__lead">
              {isId
                ? "Setiap putusan dapat diverifikasi ulang langsung di browser terhadap sel CKB L1 — dan surplus cadangan disapu ke vault pasca-kuantum NIST SLH-DSA."
                : "Every payout is independently re-checked in your browser against CKB L1 — and reserve surplus sweeps into a real NIST SLH-DSA post-quantum lock."}
            </p>
          </div>

          <div className="hl-bento-75">
            <div className="pg-card hl-panel-pad hl-proof-main">
              <HairlineDualProofFigure />

              <div className="hl-checks-bar">
                {([["chk1", "lp1"], ["chk2", "lp2"], ["chk3", "lp3"], ["chk4", "lp4"], ["chk5", "lp5"], ["chk6", "lp6"]] as const).map(([tk, dk]) => (
                  <div key={tk} className="hl-check-mini">
                    <Glyph state="ok" />
                    <div>
                      <strong>{t(tk)}</strong>
                      <span>{t(dk)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hl-proof-actions">
                <a className="pg-btn pg-btn--primary" href={verifyHref}>
                  <ShieldCheck size={16} /> {t("ctaVerify")} <ArrowRight size={15} />
                </a>
                <a className="pg-btn pg-btn--ghost" href="#/app/inspector">
                  {t("navInspector")}
                </a>
              </div>
            </div>

            <div className="pg-card hl-vault-card">
              <SeamlessArt
                src="/art/pqc-quantum-vault.webp"
                alt="Post-quantum NIST SLH-DSA hash-tree reserve vault on CKB L1"
                coord="SLH-DSA-SHA2-128S // CKB L1"
                caption={isId ? "Kunci berbasis hash · 0 kurva eliptis" : "Hash-based RISC-V lock · 0 elliptic curves"}
                size="md"
              />
              <div className="hl-vault-card__copy">
                <span className="hl-fig-tag mono">POST-QUANTUM TREASURY</span>
                <h3>{isId ? "Vault Cadangan Pasca-Kuantum" : "Post-Quantum Reserve Vault"}</h3>
                <p>
                  {isId
                    ? "Sapu surplus testnet dari dompet panas ke sel kunci NIST SLH-DSA (SPHINCS+) nyata di CKB L1, lengkap dengan bukti penutupan kanal Fiber langsung ke alamat SPHINCS+."
                    : "Sweep testnet surplus from our hot wallet into a real NIST SLH-DSA (SPHINCS+) lock cell on CKB L1 — backed by a verified Fiber cooperative channel close paid directly to the quantum lock."}
                </p>
                <a className="pg-btn pg-btn--ghost" href="#/app/vault">
                  <Atom size={15} /> {isId ? "Buka Quantum Vault" : "Open Quantum Vault"} <ArrowRight size={14} />
                </a>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* BAND 6: Compact Architectural Honesty / Disclosure Strip */}
      <section id="truth" className="pg-sec pg-sec--compact">
        <ScrollReveal>
          <div className="pg-card hl-truth-bar">
            <div className="hl-truth-bar__h">
              <p className="pg-eyebrow">04 · {t("navTruth")}</p>
              <h2>{t("lH2truth")}</h2>
              <a href="#/app/inspector" className="pg-link mono">{t("lSeeList")} →</a>
            </div>
            <div className="hl-truth-bar__cols">
              <p><b className="tag tag--real">{t("tagReal")}</b> {t("lReal")}</p>
              <p><b className="tag tag--disc">{t("tagDisc")}</b> {t("lDisc")}</p>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* BAND 7: Showstopping Atmospheric Architectural Footer */}
      <PayungFooterHorizon paidPolicyId={paid?.id} online={!offline} />
    </div>
  );
}
