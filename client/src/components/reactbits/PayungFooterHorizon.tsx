import { useEffect, useRef } from "react";
import { ArrowRight, ExternalLink, ShieldCheck } from "lucide-react";
import { Logo } from "../Logo";
import { useT } from "../../lib/i18n";
import { RECORDED, short, txUrl } from "../../lib/recorded";

/**
 * PayungFooterHorizon
 * Architectural dark-monsoon footer canvas echoing PayungCanopySky:
 * - Luminous cobalt/emerald umbrella canopy horizon arc along the lower third
 * - Subtle diagonal volumetric mist beams
 * - Slow Fiber settlement comet pulses gliding across the horizon arc
 */
function PayungFooterHorizonCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let w = 1200;
    let h = 420;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();

    const pulses = [
      { u: -0.9, speed: 0.16, dir: 1 as const, color: [52, 211, 153] as const },
      { u: 0.65, speed: 0.12, dir: -1 as const, color: [96, 165, 250] as const },
      { u: -0.25, speed: 0.2, dir: 1 as const, color: [167, 243, 208] as const },
    ];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(320, rect.width);
      h = Math.max(260, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      // Deep monsoon cobalt-to-midnight horizon base
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#07173D");
      bg.addColorStop(0.55, "#0D2B6E");
      bg.addColorStop(1, "#153D94");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle diagonal monsoon volumetric rays
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const bx = w * (0.14 + i * 0.25);
        const ray = ctx.createLinearGradient(bx, 0, bx + 120, h);
        ray.addColorStop(0, "rgba(147, 197, 253, 0.06)");
        ray.addColorStop(0.6, "rgba(52, 211, 153, 0.025)");
        ray.addColorStop(1, "rgba(7, 23, 61, 0)");
        ctx.fillStyle = ray;
        ctx.beginPath();
        ctx.moveTo(bx - 40, 0);
        ctx.lineTo(bx + 70, 0);
        ctx.lineTo(bx + 210, h);
        ctx.lineTo(bx + 40, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Umbrella canopy horizon arc along lower edge
      const cx = w * 0.5;
      const rx = Math.max(w * 0.62, 540);
      const ry = Math.max(h * 0.52, 190);
      const cy = h + ry * 0.54;

      const arcPoint = (u: number) => {
        const angle = -Math.PI / 2 + u * 1.15;
        return {
          x: cx + Math.cos(angle) * rx,
          y: cy + Math.sin(angle) * ry,
        };
      };

      // Soft emerald-cobalt aura behind canopy arc
      const glow = ctx.createRadialGradient(cx, cy - ry * 0.95, 20, cx, cy - ry * 0.6, rx * 0.72);
      glow.addColorStop(0, "rgba(52, 211, 153, 0.16)");
      glow.addColorStop(0.45, "rgba(59, 130, 246, 0.10)");
      glow.addColorStop(1, "rgba(7, 23, 61, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // Hairline canopy arc + secondary dashed calibration arc
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= 72; i++) {
        const u = -1 + (2 * i) / 72;
        const p = arcPoint(u);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = "rgba(147, 197, 253, 0.34)";
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.beginPath();
      ctx.setLineDash([4, 7]);
      for (let i = 0; i <= 60; i++) {
        const u = -1 + (2 * i) / 60;
        const p = arcPoint(u);
        if (i === 0) ctx.moveTo(p.x, p.y + 14);
        else ctx.lineTo(p.x, p.y + 14);
      }
      ctx.strokeStyle = "rgba(147, 197, 253, 0.15)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);

      // Micro-tick marks along the canopy horizon
      for (let i = -8; i <= 8; i++) {
        const p = arcPoint(i / 8);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 4);
        ctx.lineTo(p.x, p.y + 4);
        ctx.strokeStyle = i === 0 ? "rgba(52, 211, 153, 0.7)" : "rgba(191, 219, 254, 0.28)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Gliding Fiber settlement pulses along the arc
      for (const pulse of pulses) {
        if (!reduced) {
          pulse.u += pulse.dir * pulse.speed * dt;
          if (pulse.u > 1.02) pulse.u = -1.02;
          if (pulse.u < -1.02) pulse.u = 1.02;
        }
        const p = arcPoint(pulse.u);
        const [r, g, b] = pulse.color;
        const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 18);
        halo.addColorStop(0, `rgba(${r},${g},${b},0.85)`);
        halo.addColorStop(0.35, `rgba(${r},${g},${b},0.28)`);
        halo.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 18, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (!reduced) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="pg-foot-hz__canvas" aria-hidden="true" />;
}

export function PayungFooterHorizon({
  paidPolicyId,
  online,
}: {
  paidPolicyId?: string;
  online: boolean;
}) {
  const { lang, setLang, t } = useT();
  const isId = lang === "id";

  return (
    <footer className="pg-foot-wrap">
      <div className="pg-foot-hz">
        <PayungFooterHorizonCanvas />

        <div className="pg-foot-hz__in">
          {/* Top Closing CTA Band */}
          <div className="pg-foot-hz__cta">
            <div>
              <p className="pg-foot-hz__eyebrow mono">
                PAYUNG // NERVOS CKB L1 + FIBER NETWORK
              </p>
              <h2>
                {isId
                  ? "Saksikan pencairan Fiber nyata terbuka dalam milidetik."
                  : "Watch real Fiber settlement unlock in milliseconds."}
              </h2>
            </div>
            <div className="pg-foot-hz__btns">
              <a className="pg-btn pg-btn--lg pg-foot-hz__primary" href="#/app">
                {isId ? "Buka Proteksi Langsung" : "Open Live Cover"} <ArrowRight size={17} />
              </a>
              <a className="pg-btn pg-btn--lg pg-foot-hz__glass" href="#/app/inspector">
                {isId ? "Inspeksi Dua Node" : "Inspect Dual Nodes"}
              </a>
            </div>
          </div>

          {/* Middle 4-Column Architectural Grid */}
          <div className="pg-foot-hz__grid">
            <div className="pg-foot-hz__brand">
              <div className="pg-foot-hz__logo">
                <Logo size={24} />
                <span>Payung</span>
              </div>
              <p>
                {isId
                  ? "Asuransi mikro hujan parametrik untuk kurir Jakarta. Santunan 65 CKB dikunci di hold-invoice Fiber sebelum tetes hujan pertama turun."
                  : "Parametric monsoon micro-insurance for Jakarta delivery riders. 65 CKB payout locked in a Fiber hold-invoice before the first drop falls."}
              </p>
              <div className="pg-foot-hz__status mono">
                <i className={online ? "is-on" : ""} />
                <span>Dual fnn {RECORDED.fiberVersion} · CKB Testnet</span>
              </div>
            </div>

            <div className="pg-foot-hz__col">
              <h3 className="mono">{isId ? "NAVIGASI" : "NAVIGATION"}</h3>
              <ul>
                <li><a href="#top">{isId ? "Ringkasan" : "Overview"}</a></li>
                <li><a href="#/app">{t("navCover")}</a></li>
                <li><a href={"#/app/verify/" + encodeURIComponent(paidPolicyId ?? "")}>{t("navVerify")}</a></li>
                <li><a href="#/app/inspector">{t("navInspector")}</a></li>
                <li><a href="#/app/vault">{t("navVault")}</a></li>
              </ul>
            </div>

            <div className="pg-foot-hz__col">
              <h3 className="mono">{isId ? "BUKTI ON-CHAIN" : "VERIFIED ON-CHAIN PROOFS"}</h3>
              <ul className="pg-foot-hz__txs mono">
                <li>
                  <a href={txUrl(RECORDED.oracleAnchorTx)} target="_blank" rel="noreferrer">
                    <span>Oracle Merkle Anchor</span>
                    <code>{short(RECORDED.oracleAnchorTx, 4)}</code>
                    <ExternalLink size={11} />
                  </a>
                </li>
                <li>
                  <a href={txUrl(RECORDED.sphincs.sweepTx)} target="_blank" rel="noreferrer">
                    <span>SPHINCS+ Vault Sweep</span>
                    <code>{short(RECORDED.sphincs.sweepTx, 4)}</code>
                    <ExternalLink size={11} />
                  </a>
                </li>
                <li>
                  <a href={txUrl(RECORDED.sphincs.closeTx)} target="_blank" rel="noreferrer">
                    <span>Fiber Close → SPHINCS+</span>
                    <code>{short(RECORDED.sphincs.closeTx, 4)}</code>
                    <ExternalLink size={11} />
                  </a>
                </li>
                <li>
                  <a href={txUrl(RECORDED.channelFundingTx)} target="_blank" rel="noreferrer">
                    <span>Fiber Channel Funding</span>
                    <code>{short(RECORDED.channelFundingTx, 4)}</code>
                    <ExternalLink size={11} />
                  </a>
                </li>
              </ul>
            </div>

            <div className="pg-foot-hz__col">
              <h3 className="mono">{isId ? "SPESIFIKASI PROTOKOL" : "PROTOCOL SPEC"}</h3>
              <ul className="pg-foot-hz__specs mono">
                <li><ShieldCheck size={13} /> Open-Meteo 15m Oracle</li>
                <li><ShieldCheck size={13} /> HTLC Hold-Invoices</li>
                <li><ShieldCheck size={13} /> 64-Leaf CKB L1 Merkle</li>
                <li><ShieldCheck size={13} /> NIST SLH-DSA-SHA2-128s</li>
              </ul>
            </div>
          </div>

          {/* Bottom Hairline Bar */}
          <div className="pg-foot-hz__bar">
            <span>
              Payung · {isId ? "Asuransi Mikro Parametrik di Nervos CKB & Fiber Network" : "Parametric Micro-Insurance on Nervos CKB & Fiber Network"}
            </span>
            <div className="pg-foot-hz__bar-r">
              <span className="mono">CKB TESTNET</span>
              <div className="pg-lang" role="group" aria-label="Language">
                <button type="button" className={lang === "en" ? "is-on" : ""} onClick={() => setLang("en")}>EN</button>
                <button type="button" className={lang === "id" ? "is-on" : ""} onClick={() => setLang("id")}>ID</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
