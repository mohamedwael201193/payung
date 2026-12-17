import type { Health } from "../../lib/api";
import { short } from "../../lib/recorded";

export function HairlineChannelFigure({
  ch,
  channelId,
  label,
  heldLabel,
  localLabel,
}: {
  ch: Health["channel"];
  channelId: string | null;
  label: string;
  heldLabel: string;
  localLabel: string;
}) {
  const num = (v?: number) => (v === undefined ? "—" : Math.round(v).toLocaleString("en-US"));
  const state = ch ? ch.state.replace(/^Channel/, "").toUpperCase() : "OFFLINE";

  return (
    <svg className="hl-fig hl-topo" viewBox="0 0 460 156" role="img" aria-label={label}>
      <path d="M6 14V6H14M446 6H454V14M6 142V150H14M446 150H454V142" className="hl-stroke-muted" />
      <text x="18" y="16" className="hl-mono-xs">FIG.03 // DUAL-NODE FIBER PAYOUT CHANNEL</text>
      <text x="442" y="16" textAnchor="end" className="hl-mono-xs">STATE · {state}</text>

      {/* Directional animated HTLC wires */}
      <line x1="138" y1="84" x2="174" y2="84" className="hl-wire" />
      <line x1="286" y1="84" x2="322" y2="84" className="hl-wire" />
      <line x1="138" y1="84" x2="322" y2="84" className="hl-wire-pulse" />

      {/* Left: Insurer Node B */}
      <g transform="translate(18, 40)" className="hl-node is-ok">
        <rect width="120" height="88" rx="10" />
        <text x="60" y="22" textAnchor="middle" className="hl-mono-xs">INSURER · NODE B</text>
        <text x="60" y="54" textAnchor="middle" className="hl-big-num">{num(ch?.insurerLocalCkb)}</text>
        <text x="60" y="74" textAnchor="middle" className="hl-mono-xs">CKB {localLabel}</text>
      </g>

      {/* Center: Channel Pill */}
      <g transform="translate(174, 58)">
        <rect width="112" height="52" rx="26" className="hl-gate" />
        <text x="56" y="24" textAnchor="middle" className="hl-mono-xs">CHANNEL</text>
        <text x="56" y="40" textAnchor="middle" className="hl-mono-strong">{channelId ? short(channelId, 3) : "—"}</text>
        <circle cx="102" cy="8" r="11" className="hl-badge-bg" />
        <text x="102" y="12" textAnchor="middle" className="hl-badge-txt">{ch?.pendingTlcs ?? 0}</text>
      </g>
      <text x="230" y="132" textAnchor="middle" className="hl-mono-xs">{heldLabel}</text>

      {/* Right: Hub Node A */}
      <g transform="translate(322, 40)" className="hl-node is-ok">
        <rect width="120" height="88" rx="10" />
        <text x="60" y="22" textAnchor="middle" className="hl-mono-xs">HUB · NODE A</text>
        <text x="60" y="54" textAnchor="middle" className="hl-big-num">{num(ch?.hubLocalCkb)}</text>
        <text x="60" y="74" textAnchor="middle" className="hl-mono-xs">CKB {localLabel}</text>
      </g>
    </svg>
  );
}
