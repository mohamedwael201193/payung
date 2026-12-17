export type SimScenario = "monsoon" | "dry" | "refusal";

export function HairlineRainGauge({ scenario }: { scenario: SimScenario }) {
  const isMonsoon = scenario === "monsoon";
  const isDry = scenario === "dry";
  const isRefusal = scenario === "refusal";

  const mmText = isMonsoon ? "14.2 mm/h" : isDry ? "0.4 mm/h" : "18.6 mm/h";
  const fillH = isMonsoon ? 96 : isDry ? 14 : 108;
  const fillY = 148 - fillH;
  const tone = isMonsoon ? "ok" : isDry ? "dry" : "bad";

  return (
    <svg className={"hl-fig hl-gauge is-" + tone} viewBox="0 0 460 184" role="img" aria-label={"Rain gauge and Fiber hold-invoice simulation: " + scenario}>
      {/* Registration crosshairs & coordinate header */}
      <g className="hl-stroke-muted">
        <path d="M8 16V8H16M444 8H452V16M8 168V176H16M444 176H452V168" />
        <line x1="20" y1="22" x2="440" y2="22" strokeDasharray="2 4" opacity="0.5" />
      </g>
      <text x="20" y="16" className="hl-mono-xs">FIG.01 // RAINFALL TELEMETRY · 6.2088°S 106.8456°E</text>
      <text x="440" y="16" textAnchor="end" className="hl-mono-xs">THRESHOLD 2.0 MM</text>

      {/* Left: Calibrated Rain Cylinder */}
      <g transform="translate(26, 36)">
        <rect x="0" y="0" width="84" height="118" rx="6" className="hl-box" />
        {/* Millimeter ruler ticks */}
        {[0, 20, 40, 60, 80, 100].map((y, i) => (
          <g key={y}>
            <line x1="0" y1={112 - y} x2={i % 2 === 0 ? 10 : 6} y2={112 - y} className="hl-stroke-muted" />
            <line x1="74" y1={112 - y} x2="84" y2={112 - y} className="hl-stroke-muted" />
          </g>
        ))}
        {/* Liquid column */}
        <rect x="12" y={fillY - 36} width="60" height={fillH} rx="3" className="hl-fill" />
        {/* 2.0 mm Trigger hairline */}
        <line x1="-6" y1="86" x2="90" y2="86" className="hl-thresh" strokeDasharray="3 3" />
        <text x="42" y="132" textAnchor="middle" className="hl-mono-val">{mmText}</text>
      </g>

      {/* Center: Hairline HTLC Hold-Lock Bus */}
      <g transform="translate(124, 58)">
        <line x1="0" y1="36" x2="184" y2="36" className="hl-wire" />
        <line x1="0" y1="36" x2="184" y2="36" className="hl-wire-pulse" />
        {/* Center HTLC Lock Gate */}
        <rect x="52" y="12" width="80" height="48" rx="8" className="hl-gate" />
        <text x="92" y="33" textAnchor="middle" className="hl-mono-xs">{isRefusal ? "HTTP 409" : "FIBER HTLC"}</text>
        <text x="92" y="49" textAnchor="middle" className="hl-mono-strong">
          {isMonsoon ? "SETTLED" : isDry ? "CANCELLED" : "REFUSED"}
        </text>
        {/* Top annotation */}
        <text x="92" y="-4" textAnchor="middle" className="hl-mono-xs">
          {isMonsoon ? "PREIMAGE REVEALED · 380MS" : isDry ? "PREIMAGE WITHHELD · 0 CKB" : "ALREADY RAINING · BLOCKED"}
        </text>
        <text x="92" y="78" textAnchor="middle" className="hl-mono-xs">
          {isMonsoon ? "SHA256(S) == H" : isDry ? "CANCEL_INVOICE()" : "NO FUNDS LOCKED"}
        </text>
      </g>

      {/* Right: Rider / Outcome Terminal */}
      <g transform="translate(322, 42)">
        <rect x="0" y="0" width="116" height="104" rx="8" className="hl-box hl-outcome" />
        <text x="58" y="24" textAnchor="middle" className="hl-mono-xs">RIDER PAYOUT</text>
        <text x="58" y="56" textAnchor="middle" className="hl-big-num">
          {isMonsoon ? "65 CKB" : isDry ? "0 CKB" : "409"}
        </text>
        <text x="58" y="74" textAnchor="middle" className="hl-mono-xs">
          {isMonsoon ? "≈ Rp 42.250" : isDry ? "INSURER REFUNDED" : "POLICY REFUSED"}
        </text>
        <circle cx="98" cy="18" r="4" className="hl-led" />
      </g>
    </svg>
  );
}
