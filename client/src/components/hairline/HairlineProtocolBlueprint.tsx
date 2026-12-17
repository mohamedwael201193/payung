import { useEffect, useState } from "react";
import { useT } from "../../lib/i18n";
import { RECORDED, short } from "../../lib/recorded";

export type BlueprintStage = 0 | 1 | 2 | 3;

export interface StageMeta {
  id: BlueprintStage;
  code: string;
  rpc: string;
  timing: string;
  titleEn: string;
  titleId: string;
  summaryEn: string;
  summaryId: string;
  payload: string;
  accent: "cobalt" | "emerald" | "amber";
}

export const BLUEPRINT_STAGES: StageMeta[] = [
  {
    id: 0,
    code: "01",
    rpc: "ckb.commit_merkle_root()",
    timing: "T-0 · PRE-SALE",
    titleEn: "Pre-Commit 64 Hashes on CKB L1",
    titleId: "Pra-Komitmen 64 Hash di CKB L1",
    summaryEn:
      "Before any policy is sold, the oracle anchors a 64-leaf Merkle root of payment hashes plus its Ed25519 public key into a CKB L1 cell. Nobody can swap hashes later.",
    summaryId:
      "Sebelum polis dijual, oracle mencatat akar Merkle 64 hash pembayaran beserta kunci publik Ed25519 ke sel CKB L1. Hash tidak bisa diganti setelahnya.",
    payload: `{ "epoch": 1, "leaves": 64, "anchor_tx": "${short(RECORDED.oracleAnchorTx, 5)}" }`,
    accent: "cobalt",
  },
  {
    id: 1,
    code: "02",
    rpc: "new_invoice() → send_payment()",
    timing: "T+120 ms · HTLC LOCKED",
    titleEn: "Lock 65 CKB Hold-Invoice Up Front",
    titleId: "Kunci Hold-Invoice 65 CKB di Awal",
    summaryEn:
      "Hub Node A (:8227) opens a 65 CKB hold invoice keyed to leaf hash H. Insurer Node B (:8229) pays it immediately — the payout sits in flight before the rider pays 5–28 CKB.",
    summaryId:
      "Node Hub A (:8227) membuat hold-invoice 65 CKB untuk hash H. Node Penjamin B (:8229) langsung membayarnya — santunan sudah terkunci sebelum kurir membayar premi 5–28 CKB.",
    payload: `{ "amount": "65 CKB", "payment_hash": "${short(RECORDED.settled.paymentHash, 5)}", "status": "RECEIVED" }`,
    accent: "cobalt",
  },
  {
    id: 2,
    code: "03",
    rpc: "oracle.evaluate_open_meteo()",
    timing: "WINDOW CLOSE / ≥2.0 MM",
    titleEn: "Open-Meteo Weather Verdict",
    titleId: "Putusan Cuaca Open-Meteo",
    summaryEn:
      "When the 30-minute shift closes (or early once cumulative precipitation hits ≥ 2.0 mm), the oracle evaluates Open-Meteo 15-min model data and signs an Ed25519 attestation.",
    summaryId:
      "Saat jendela 30 menit berakhir (atau lebih cepat jika hujan mencapai ≥ 2,0 mm), oracle mengevaluasi data 15-menit Open-Meteo dan menandatangani putusan Ed25519.",
    payload: `{ "zone": "jakarta-selatan", "rain_mm": 14.2, "threshold_mm": 2.0, "sig": "ed25519:valid" }`,
    accent: "amber",
  },
  {
    id: 3,
    code: "04",
    rpc: "settle_invoice(s) | cancel_invoice()",
    timing: "<1 s · ATOMIC FINALITY",
    titleEn: "Preimage Release or Auto-Cancel",
    titleId: "Rilis Preimage atau Batal Otomatis",
    summaryEn:
      "Rain ≥ 2.0 mm: Hub reveals preimage s and Fiber unlocks 65 CKB (≈ Rp 42.250) to the rider in milliseconds. Dry < 2.0 mm: cancel_invoice() returns collateral to Insurer Node B.",
    summaryId:
      "Hujan ≥ 2,0 mm: Hub merilis preimage s dan Fiber mencairkan 65 CKB (≈ Rp 42.250) ke kurir dalam milidetik. Kering < 2,0 mm: cancel_invoice() mengembalikan kolateral ke Penjamin.",
    payload: `{ "preimage": "${short(RECORDED.settled.preimage, 5)}", "payout": "65 CKB", "claim_form": false }`,
    accent: "emerald",
  },
];

export function HairlineProtocolBlueprint({
  stage,
  onSelect,
  autoPlay,
  onToggleAuto,
}: {
  stage: BlueprintStage;
  onSelect: (s: BlueprintStage) => void;
  autoPlay: boolean;
  onToggleAuto: () => void;
}) {
  const { lang } = useT();
  const isId = lang === "id";
  const cur = BLUEPRINT_STAGES[stage];

  // Coordinates for the 4 architectural nodes inside viewBox 0 0 680 370
  // CKB L1 (top-center: 340, 68), Insurer B (left: 112, 206), Hub A (center: 340, 206), Rider (right: 568, 206)
  const accentColor =
    cur.accent === "emerald" ? "#059669" : cur.accent === "amber" ? "#D97706" : "#2563EB";

  return (
    <div className="hl-bp">
      <div className="hl-bp__head">
        <div className="hl-bp__meta mono">
          <span className="hl-fig-tag">FIG. 01</span>
          <span>HOLD-INVOICE HTLC SETTLEMENT RAIL</span>
        </div>
        <button
          type="button"
          className="hl-bp__auto mono"
          onClick={onToggleAuto}
          aria-pressed={autoPlay}
        >
          <i className={"hl-bp__dot" + (autoPlay ? " is-on" : "")} />
          {autoPlay ? (isId ? "OTOMATIS" : "AUTO-STEP") : (isId ? "JEDA" : "PAUSED")}
        </button>
      </div>

      <svg
        className="hl-bp__svg"
        viewBox="0 0 680 358"
        fill="none"
        role="img"
        aria-label="Hairline architectural blueprint of Payung Fiber Hold-Invoice HTLC settlement across CKB L1, Insurer Node B, Hub Node A, and Rider wallet"
      >
        <defs>
          <pattern id="bp-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" stroke="#EEF2F6" strokeWidth="0.75" />
          </pattern>
          <marker id="bp-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M1 1 L7 4 L1 7" stroke="#2563EB" strokeWidth="1.25" fill="none" />
          </marker>
          <marker id="bp-arrow-em" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M1 1 L7 4 L1 7" stroke="#059669" strokeWidth="1.25" fill="none" />
          </marker>
          <marker id="bp-arrow-am" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M1 1 L7 4 L1 7" stroke="#D97706" strokeWidth="1.25" fill="none" />
          </marker>
        </defs>

        {/* Subtle drafting grid */}
        <rect x="0.5" y="0.5" width="679" height="357" rx="12" fill="#FFFFFF" stroke="#E4E4E8" />
        <rect x="12" y="12" width="656" height="334" rx="8" fill="url(#bp-grid)" />

        {/* Corner registration crosshairs */}
        <path d="M16 26V16H26 M654 16H664V26 M16 332V342H26 M654 342H664V332" stroke="#94A3B8" strokeWidth="1" />

        {/* Top coordinate ruler */}
        <line x1="36" y1="26" x2="644" y2="26" stroke="#E2E8F0" strokeWidth="1" />
        {[36, 158, 280, 340, 400, 522, 644].map((x, idx) => (
          <g key={x}>
            <line x1={x} y1="22" x2={x} y2="30" stroke={idx === 3 ? "#2563EB" : "#CBD5E1"} strokeWidth="1" />
          </g>
        ))}
        <text x="42" y="21" className="hl-mono-xs">X:00 · L1 ANCHOR</text>
        <text x="340" y="21" textAnchor="middle" className="hl-mono-xs" fill="#2563EB">DUAL FNN v0.11.0-rc2</text>
        <text x="638" y="21" textAnchor="end" className="hl-mono-xs">SCALE 1:1 // TESTNET</text>

        {/* Vertical dashed projection line from CKB L1 to Hub A */}
        <line
          x1="340"
          y1="108"
          x2="340"
          y2="164"
          stroke={stage === 0 ? "#2563EB" : "#CBD5E1"}
          strokeWidth={stage === 0 ? "1.6" : "1"}
          strokeDasharray="4 4"
        />
        {stage === 0 && (
          <line
            x1="340"
            y1="108"
            x2="340"
            y2="160"
            stroke="#2563EB"
            strokeWidth="2"
            strokeDasharray="6 10"
            className="hl-bp__flow"
            markerEnd="url(#bp-arrow)"
          />
        )}

        {/* Horizontal Fiber Channel Rail: Insurer B <-> Hub A <-> Rider */}
        {/* Dimension callout line above channel */}
        <line x1="186" y1="150" x2="262" y2="150" stroke="#CBD5E1" strokeWidth="1" />
        <line x1="186" y1="146" x2="186" y2="154" stroke="#CBD5E1" strokeWidth="1" />
        <line x1="262" y1="146" x2="262" y2="154" stroke="#CBD5E1" strokeWidth="1" />
        <text x="224" y="144" textAnchor="middle" className="hl-mono-xs">3,000 CKB CH</text>

        {/* Rail B -> A (Insurer to Hub) */}
        <line x1="186" y1="204" x2="266" y2="204" stroke="#CBD5E1" strokeWidth="1.25" />
        <line x1="186" y1="212" x2="266" y2="212" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="3 3" />
        {(stage === 1 || stage === 3) && (
          <line
            x1="186"
            y1="204"
            x2="264"
            y2="204"
            stroke={stage === 3 ? "#059669" : "#2563EB"}
            strokeWidth="2.2"
            strokeDasharray="7 9"
            className="hl-bp__flow"
            markerEnd={stage === 3 ? "url(#bp-arrow-em)" : "url(#bp-arrow)"}
          />
        )}
        <text x="226" y="196" textAnchor="middle" className="hl-mono-xs" fill={stage === 1 ? "#2563EB" : "#475066"}>
          {stage === 1 ? "HTLC 65 CKB" : "COLLATERAL"}
        </text>

        {/* Rail A -> Rider (Hub to Rider) */}
        <line x1="414" y1="204" x2="494" y2="204" stroke="#CBD5E1" strokeWidth="1.25" />
        <line x1="414" y1="212" x2="494" y2="212" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="3 3" />
        {stage === 3 && (
          <line
            x1="414"
            y1="204"
            x2="492"
            y2="204"
            stroke="#059669"
            strokeWidth="2.2"
            strokeDasharray="7 9"
            className="hl-bp__flow"
            markerEnd="url(#bp-arrow-em)"
          />
        )}
        <text x="454" y="196" textAnchor="middle" className="hl-mono-xs" fill={stage === 3 ? "#059669" : "#475066"}>
          {stage === 3 ? "PREIMAGE s" : "PAYOUT RAIL"}
        </text>

        {/* Oracle dashed telemetry arc from Open-Meteo (top-right) to Hub A */}
        <path
          d="M 568 108 L 568 134 L 382 134 L 382 164"
          stroke={stage === 2 ? "#D97706" : "#CBD5E1"}
          strokeWidth={stage === 2 ? "1.8" : "1"}
          strokeDasharray="4 4"
          fill="none"
          markerEnd={stage === 2 ? "url(#bp-arrow-am)" : undefined}
        />

        {/* NODE 1: CKB L1 ANCHOR (top center) */}
        <g
          className="hl-bp__node"
          onClick={() => onSelect(0)}
          style={{ cursor: "pointer" }}
        >
          <rect
            x="236"
            y="44"
            width="208"
            height="64"
            rx="8"
            fill={stage === 0 ? "#EFF6FF" : "#FFFFFF"}
            stroke={stage === 0 ? "#2563EB" : "#CBD5E1"}
            strokeWidth={stage === 0 ? "1.5" : "1"}
          />
          <circle cx="250" cy="58" r="3" fill={stage === 0 ? "#2563EB" : "#94A3B8"} />
          <text x="260" y="61" className="hl-mono-xs" fill={stage === 0 ? "#1D4ED8" : "#475066"}>
            01 · CKB L1 ANCHOR CELL
          </text>
          <text x="250" y="80" className="hl-mono-strong">64-Leaf Merkle Root</text>
          <text x="250" y="96" className="hl-mono-xs">tx {short(RECORDED.oracleAnchorTx, 5)} · Ep.1</text>
        </g>

        {/* NODE 2: OPEN-METEO ORACLE (top right) */}
        <g
          className="hl-bp__node"
          onClick={() => onSelect(2)}
          style={{ cursor: "pointer" }}
        >
          <rect
            x="484"
            y="44"
            width="164"
            height="64"
            rx="8"
            fill={stage === 2 ? "#FFFBEB" : "#FFFFFF"}
            stroke={stage === 2 ? "#D97706" : "#CBD5E1"}
            strokeWidth={stage === 2 ? "1.5" : "1"}
          />
          <circle cx="498" cy="58" r="3" fill={stage === 2 ? "#D97706" : "#94A3B8"} />
          <text x="508" y="61" className="hl-mono-xs" fill={stage === 2 ? "#B45309" : "#475066"}>
            03 · WEATHER ORACLE
          </text>
          <text x="498" y="80" className="hl-mono-strong">Open-Meteo 15m</text>
          <text x="498" y="96" className="hl-mono-xs">Ed25519 · ≥ 2.0 mm</text>
        </g>

        {/* NODE 3: INSURER NODE B (middle left) */}
        <g
          className="hl-bp__node"
          onClick={() => onSelect(1)}
          style={{ cursor: "pointer" }}
        >
          <rect
            x="36"
            y="164"
            width="150"
            height="86"
            rx="8"
            fill={stage === 1 ? "#EFF6FF" : "#FFFFFF"}
            stroke={stage === 1 ? "#2563EB" : "#CBD5E1"}
            strokeWidth={stage === 1 ? "1.5" : "1"}
          />
          <circle cx="50" cy="180" r="3" fill={stage === 1 ? "#2563EB" : "#94A3B8"} />
          <text x="60" y="183" className="hl-mono-xs">NODE B · :8229</text>
          <text x="50" y="205" className="hl-mono-strong">Insurer Pool</text>
          <text x="50" y="222" className="hl-mono-xs">Locks 65 CKB HTLC</text>
          <text x="50" y="238" className="hl-mono-xs" fill="#2563EB">send_payment()</text>
        </g>

        {/* NODE 4: HUB NODE A (middle center) */}
        <g
          className="hl-bp__node"
          onClick={() => onSelect(1)}
          style={{ cursor: "pointer" }}
        >
          <rect
            x="266"
            y="164"
            width="148"
            height="86"
            rx="8"
            fill={stage === 1 || stage === 2 ? "#EFF6FF" : stage === 3 ? "#ECFDF5" : "#FFFFFF"}
            stroke={stage === 3 ? "#059669" : stage === 1 || stage === 2 ? "#2563EB" : "#0E1219"}
            strokeWidth="1.5"
          />
          <circle cx="280" cy="180" r="3.5" fill={accentColor} />
          <text x="290" y="183" className="hl-mono-xs">NODE A · :8227</text>
          <text x="280" y="205" className="hl-mono-strong">Payung Hub</text>
          <text x="280" y="222" className="hl-mono-xs">Hold-Invoice Router</text>
          <text x="280" y="238" className="hl-mono-xs" fill={accentColor}>
            {stage === 3 ? "settle_invoice(s)" : "H = sha256(s)"}
          </text>
        </g>

        {/* NODE 5: RIDER SUB-ACCT (middle right) */}
        <g
          className="hl-bp__node"
          onClick={() => onSelect(3)}
          style={{ cursor: "pointer" }}
        >
          <rect
            x="494"
            y="164"
            width="154"
            height="86"
            rx="8"
            fill={stage === 3 ? "#ECFDF5" : "#FFFFFF"}
            stroke={stage === 3 ? "#059669" : "#CBD5E1"}
            strokeWidth={stage === 3 ? "1.5" : "1"}
          />
          <circle cx="508" cy="180" r="3" fill={stage === 3 ? "#059669" : "#94A3B8"} />
          <text x="518" y="183" className="hl-mono-xs">04 · RIDER WALLET</text>
          <text x="508" y="205" className="hl-mono-strong">Jakarta Rider</text>
          <text x="508" y="222" className="hl-mono-xs">65 CKB ≈ Rp 42.250</text>
          <text x="508" y="238" className="hl-mono-xs" fill="#059669">0 claim forms</text>
        </g>

        {/* Bottom calibrated millisecond timeline */}
        <line x1="36" y1="292" x2="644" y2="292" stroke="#CBD5E1" strokeWidth="1" />
        {[0, 1, 2, 3].map((idx) => {
          const cx = 112 + idx * 152;
          const active = stage === idx;
          const done = stage > idx;
          return (
            <g
              key={idx}
              onClick={() => onSelect(idx as BlueprintStage)}
              style={{ cursor: "pointer" }}
            >
              <line x1={cx} y1="286" x2={cx} y2="298" stroke={active ? accentColor : "#94A3B8"} strokeWidth="1.2" />
              <circle
                cx={cx}
                cy="292"
                r={active ? 5 : 3.5}
                fill={active ? accentColor : done ? "#059669" : "#FFFFFF"}
                stroke={active ? accentColor : done ? "#059669" : "#94A3B8"}
                strokeWidth="1.5"
              />
              <text
                x={cx}
                y="314"
                textAnchor="middle"
                className="hl-mono-xs"
                fill={active ? "#0E1219" : "#64748B"}
              >
                {BLUEPRINT_STAGES[idx].code} · {BLUEPRINT_STAGES[idx].timing.split(" · ")[0]}
              </text>
              <text
                x={cx}
                y="328"
                textAnchor="middle"
                className="hl-mono-xs"
                fill={active ? accentColor : "#94A3B8"}
              >
                {idx === 0 ? "PRE-COMMIT" : idx === 1 ? "LOCK HTLC" : idx === 2 ? "ORACLE" : "SETTLE"}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Interactive Stage Pill Selector */}
      <div className="hl-bp__tabs" role="tablist" aria-label="Protocol stages">
        {BLUEPRINT_STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={stage === s.id}
            className={"hl-bp__tab" + (stage === s.id ? " is-active" : "")}
            onClick={() => onSelect(s.id)}
          >
            <span className="mono">{s.code}</span>
            <strong>{
              s.id === 0 ? (isId ? "Pra-Komitmen L1" : "Pre-Commit L1") :
              s.id === 1 ? (isId ? "Kunci 65 CKB" : "Lock 65 CKB") :
              s.id === 2 ? (isId ? "Oracle Cuaca" : "Weather Oracle") :
              (isId ? "Cairkan / Batal" : "Settle / Cancel")
            }</strong>
          </button>
        ))}
      </div>
    </div>
  );
}

export function useBlueprintStage() {
  const [stage, setStage] = useState<BlueprintStage>(1);
  const [autoPlay, setAutoPlay] = useState(true);

  useEffect(() => {
    if (!autoPlay) return;
    const id = window.setInterval(() => {
      setStage((s) => ((s + 1) % 4) as BlueprintStage);
    }, 3600);
    return () => window.clearInterval(id);
  }, [autoPlay]);

  return {
    stage,
    autoPlay,
    select: (s: BlueprintStage) => {
      setAutoPlay(false);
      setStage(s);
    },
    toggleAuto: () => setAutoPlay((a) => !a),
  };
}
