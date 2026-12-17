import { useState } from "react";
import { useT } from "../../lib/i18n";

const MAX_MM = 20;
const TRIGGER_MM = 2.0;
const PAYOUT_CKB = 65;
const PAYOUT_IDR = "Rp 42.250";
const REPLAY_PREM = 7;

export function HairlineEconomicsChart() {
  const { lang } = useT();
  const isId = lang === "id";
  const [rainMm, setRainMm] = useState<number>(14.2);
  const [preRainGuard, setPreRainGuard] = useState<boolean>(false);

  const triggered = !preRainGuard && rainMm >= TRIGGER_MM;
  const payoutCkb = triggered ? PAYOUT_CKB : 0;

  // Plot geometry inside 0 0 620 278
  const x0 = 56;
  const x1 = 584;
  const yTop = 44;
  const yBot = 216;
  const mmToX = (mm: number) => x0 + (Math.min(MAX_MM, Math.max(0, mm)) / MAX_MM) * (x1 - x0);
  const trigX = mmToX(TRIGGER_MM);
  const curX = mmToX(rainMm);
  const curY = triggered ? yTop + 18 : yBot;

  const statusColor = preRainGuard ? "#D97706" : triggered ? "#059669" : "#2563EB";
  const statusLabel = preRainGuard
    ? "HTTP 409 · ZONE_ALREADY_RAINING"
    : triggered
      ? "SETTLE_INVOICE() · 65 CKB UNLOCKED"
      : "CANCEL_INVOICE() · COLLATERAL RETURNED";

  return (
    <div className="hl-econ">
      <div className="hl-econ__head">
        <div className="hl-bp__meta mono">
          <span className="hl-fig-tag">FIG. 03</span>
          <span>{isId ? "KURVA PEMBAYARAN PARAMETRIK JAKARTA" : "JAKARTA MONSOON PAYOUT CURVE"}</span>
        </div>
        <span className="hl-econ__badge mono" style={{ color: statusColor, borderColor: statusColor }}>
          {statusLabel}
        </span>
      </div>

      <svg
        className="hl-econ__svg"
        viewBox="0 0 620 270"
        fill="none"
        role="img"
        aria-label="Interactive hairline payout curve showing 2.0 mm rainfall trigger and 65 CKB instant Fiber settlement"
      >
        <defs>
          <pattern id="econ-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#F59E0B" strokeWidth="1" opacity="0.35" />
          </pattern>
        </defs>

        <rect x="0.5" y="0.5" width="619" height="269" rx="10" fill="#FFFFFF" stroke="#E4E4E8" />

        {/* Horizontal gridlines */}
        <line x1={x0} y1={yTop + 18} x2={x1} y2={yTop + 18} stroke="#EEF2F6" strokeWidth="1" />
        <line x1={x0} y1={(yTop + 18 + yBot) / 2} x2={x1} y2={(yTop + 18 + yBot) / 2} stroke="#F1F5F9" strokeWidth="1" strokeDasharray="3 4" />
        <line x1={x0} y1={yBot} x2={x1} y2={yBot} stroke="#CBD5E1" strokeWidth="1" />
        <line x1={x0} y1={yTop} x2={x0} y2={yBot} stroke="#CBD5E1" strokeWidth="1" />

        {/* Active triggered zone tint or 409 guard hatch */}
        {preRainGuard ? (
          <rect x={trigX} y={yTop + 18} width={x1 - trigX} height={yBot - (yTop + 18)} fill="url(#econ-hatch)" />
        ) : (
          <rect
            x={trigX}
            y={yTop + 18}
            width={x1 - trigX}
            height={yBot - (yTop + 18)}
            fill="#ECFDF5"
            opacity="0.55"
          />
        )}

        {/* Y-axis labels */}
        <text x={x0 - 8} y={yTop + 22} textAnchor="end" className="hl-mono-xs" fill="#0E1219">65 CKB</text>
        <text x={x0 - 8} y={yTop + 34} textAnchor="end" className="hl-mono-xs" fill="#059669">Rp 42k</text>
        <text x={x0 - 8} y={yBot + 4} textAnchor="end" className="hl-mono-xs">0 CKB</text>

        {/* X-axis ticks (0..20 mm) */}
        {[0, 2, 5, 10, 14.2, 20].map((mm) => {
          const tx = mmToX(mm);
          return (
            <g key={mm}>
              <line x1={tx} y1={yBot} x2={tx} y2={yBot + 6} stroke={mm === 2 ? "#D97706" : "#94A3B8"} strokeWidth="1" />
              <text
                x={tx}
                y={yBot + 20}
                textAnchor="middle"
                className="hl-mono-xs"
                fill={mm === 2 ? "#B45309" : "#64748B"}
              >
                {mm === 14.2 ? "14.2" : mm.toFixed(0)} mm
              </text>
            </g>
          );
        })}

        {/* 2.0 mm Trigger Hairline */}
        <line x1={trigX} y1={yTop - 4} x2={trigX} y2={yBot} stroke="#D97706" strokeWidth="1.25" strokeDasharray="4 4" />
        <text x={trigX + 6} y={yTop + 8} className="hl-mono-xs" fill="#B45309">
          TRIGGER = 2.0 MM
        </text>

        {/* Step-Function Payout Curve */}
        <path
          d={`M ${x0} ${yBot} L ${trigX} ${yBot} L ${trigX} ${yTop + 18} L ${x1} ${yTop + 18}`}
          stroke={preRainGuard ? "#D97706" : "#059669"}
          strokeWidth="2"
          strokeDasharray={preRainGuard ? "5 5" : undefined}
          fill="none"
        />

        {/* Dynamic Crosshair for current rainMm */}
        <line x1={curX} y1={yTop + 18} x2={curX} y2={yBot} stroke={statusColor} strokeWidth="1.2" strokeDasharray="3 3" />
        <circle cx={curX} cy={curY} r="6" fill="#FFFFFF" stroke={statusColor} strokeWidth="2.2" />
        <circle cx={curX} cy={curY} r="2.2" fill={statusColor} />

        {/* Coordinate Callout Box */}
        <g transform={`translate(${Math.min(x1 - 168, Math.max(x0 + 8, curX - 80))}, ${triggered ? yTop + 34 : yBot - 58})`}>
          <rect width="160" height="44" rx="6" fill="#FFFFFF" stroke={statusColor} strokeWidth="1" />
          <text x="10" y="18" className="hl-mono-strong" fill="#0E1219">
            {rainMm.toFixed(1)} mm → {preRainGuard ? "409 REFUSED" : `${payoutCkb} CKB`}
          </text>
          <text x="10" y="34" className="hl-mono-xs" fill={statusColor}>
            {preRainGuard ? "MORAL-HAZARD GUARD" : triggered ? `≈ ${PAYOUT_IDR} · INSTANT` : "DRY · 0 CKB PAYOUT"}
          </text>
        </g>

        {/* Bottom axis title */}
        <text x={x1} y={258} textAnchor="end" className="hl-mono-xs">
          OPEN-METEO CUMULATIVE RAINFALL (30-MIN SHIFT WINDOW)
        </text>
      </svg>

      {/* Interactive Slider + Quick Presets */}
      <div className="hl-econ__ctrl">
        <div className="hl-econ__slider-row">
          <label htmlFor="rain-slider" className="mono">
            {isId ? "SIMULASI HUJAN" : "DRAG RAINFALL"}: <strong>{rainMm.toFixed(1)} mm</strong>
          </label>
          <input
            id="rain-slider"
            type="range"
            min="0"
            max="20"
            step="0.2"
            value={rainMm}
            onChange={(e) => {
              setPreRainGuard(false);
              setRainMm(parseFloat(e.target.value));
            }}
          />
        </div>

        <div className="hl-econ__presets">
          <button
            type="button"
            className={"hl-chip" + (!preRainGuard && rainMm < TRIGGER_MM ? " is-on" : "")}
            onClick={() => { setPreRainGuard(false); setRainMm(0.4); }}
          >
            0.4 mm · {isId ? "Kering" : "Dry"}
          </button>
          <button
            type="button"
            className={"hl-chip" + (!preRainGuard && Math.abs(rainMm - 2.0) < 0.05 ? " is-on" : "")}
            onClick={() => { setPreRainGuard(false); setRainMm(2.0); }}
          >
            2.0 mm · {isId ? "Ambang" : "Trigger"}
          </button>
          <button
            type="button"
            className={"hl-chip" + (!preRainGuard && rainMm > 10 ? " is-on" : "")}
            onClick={() => { setPreRainGuard(false); setRainMm(14.2); }}
          >
            14.2 mm · Monsoon
          </button>
          <button
            type="button"
            className={"hl-chip hl-chip--warn" + (preRainGuard ? " is-on" : "")}
            onClick={() => { setPreRainGuard(true); setRainMm(8.6); }}
          >
            HTTP 409 · {isId ? "Sudah Hujan" : "Already Raining"}
          </button>
        </div>

        <div className="hl-econ__stats mono">
          <div>
            <span>{isId ? "PREMI REPLAY" : "REPLAY PREMIUM"}</span>
            <strong>{REPLAY_PREM} CKB (≈ Rp 4.550)</strong>
          </div>
          <div>
            <span>{isId ? "SANTUNAN TERKUNCI" : "LOCKED PAYOUT"}</span>
            <strong>{PAYOUT_CKB} CKB ({PAYOUT_IDR})</strong>
          </div>
          <div>
            <span>{isId ? "RASIO PROTEKSI" : "COVER MULTIPLE"}</span>
            <strong>9.3× · {isId ? "0 FORMULIR" : "0 CLAIM FORMS"}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
