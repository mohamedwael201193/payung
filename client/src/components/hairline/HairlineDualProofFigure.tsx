import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { RECORDED, short, txUrl } from "../../lib/recorded";
import { useT } from "../../lib/i18n";

export function HairlineDualProofFigure() {
  const { lang } = useT();
  const isId = lang === "id";
  const [focus, setFocus] = useState<"merkle" | "pqc">("merkle");

  return (
    <div className="hl-dual">
      <div className="hl-bp__head">
        <div className="hl-bp__meta mono">
          <span className="hl-fig-tag">FIG. 04</span>
          <span>{isId ? "ARSITEKTUR BUKTI GANDA CKB L1" : "DUAL-LAYER CKB L1 PROOF ARCHITECTURE"}</span>
        </div>
        <div className="hl-dual__toggle mono">
          <button
            type="button"
            className={focus === "merkle" ? "is-on" : ""}
            onClick={() => setFocus("merkle")}
          >
            64-LEAF MERKLE
          </button>
          <button
            type="button"
            className={focus === "pqc" ? "is-on" : ""}
            onClick={() => setFocus("pqc")}
          >
            NIST SLH-DSA
          </button>
        </div>
      </div>

      <svg
        className="hl-dual__svg"
        viewBox="0 0 640 318"
        fill="none"
        role="img"
        aria-label="Dual-layer CKB L1 proof architecture linking 64-leaf Ed25519 Oracle Merkle Root and NIST SLH-DSA SPHINCS+ Quantum Reserve Vault"
      >
        <rect x="0.5" y="0.5" width="639" height="317" rx="10" fill="#FFFFFF" stroke="#E4E4E8" />
        <path d="M14 24V14H24 M616 14H626V24 M14 294V304H24 M616 304H626V294" stroke="#94A3B8" strokeWidth="1" />

        {/* LEFT COLUMN: 64-Leaf Merkle Oracle Anchor */}
        <g onClick={() => setFocus("merkle")} style={{ cursor: "pointer" }}>
          <rect
            x="24"
            y="26"
            width="284"
            height="196"
            rx="8"
            fill={focus === "merkle" ? "#F8FAFC" : "#FFFFFF"}
            stroke={focus === "merkle" ? "#2563EB" : "#E2E8F0"}
            strokeWidth={focus === "merkle" ? "1.4" : "1"}
          />
          <text x="38" y="46" className="hl-mono-xs" fill="#2563EB">LAYER A · ORACLE MERKLE ANCHOR</text>

          {/* Mini 6-level binary Merkle Tree drawing */}
          {/* 8 representative leaf ticks */}
          {[48, 78, 108, 138, 168, 198, 228, 258].map((lx, i) => (
            <g key={lx}>
              <rect
                x={lx}
                y="62"
                width="16"
                height="12"
                rx="2"
                fill={i === 2 ? "#2563EB" : "#FFFFFF"}
                stroke={i === 2 ? "#2563EB" : "#CBD5E1"}
                strokeWidth="1"
              />
              <line x1={lx + 8} y1="74" x2={lx + 8} y2="88" stroke={i === 2 ? "#2563EB" : "#CBD5E1"} strokeWidth="1" />
            </g>
          ))}
          {/* Level 2 joins */}
          {[56, 116, 176, 236].map((jx, i) => (
            <g key={jx}>
              <line x1={jx} y1="88" x2={jx + 30} y2="88" stroke={i === 1 ? "#2563EB" : "#CBD5E1"} strokeWidth="1" />
              <line x1={jx + 15} y1="88" x2={jx + 15} y2="108" stroke={i === 1 ? "#2563EB" : "#CBD5E1"} strokeWidth="1" />
            </g>
          ))}
          {/* Level 3 joins */}
          <line x1="71" y1="108" x2="131" y2="108" stroke="#2563EB" strokeWidth="1.2" />
          <line x1="191" y1="108" x2="251" y2="108" stroke="#CBD5E1" strokeWidth="1" />
          <line x1="101" y1="108" x2="101" y2="128" stroke="#2563EB" strokeWidth="1.2" />
          <line x1="221" y1="108" x2="221" y2="128" stroke="#CBD5E1" strokeWidth="1" />
          <line x1="101" y1="128" x2="221" y2="128" stroke="#2563EB" strokeWidth="1.2" />
          <line x1="161" y1="128" x2="161" y2="146" stroke="#2563EB" strokeWidth="1.4" />

          {/* Root Box */}
          <rect x="42" y="146" width="248" height="60" rx="6" fill="#FFFFFF" stroke="#2563EB" strokeWidth="1.2" />
          <text x="54" y="165" className="hl-mono-strong">64 Leaves + Ed25519 Pubkey</text>
          <text x="54" y="181" className="hl-mono-xs" fill="#2563EB">TX {short(RECORDED.oracleAnchorTx, 6)}</text>
          <text x="54" y="196" className="hl-mono-xs">Epoch 1 · 6/6 Browser Checks</text>
        </g>

        {/* RIGHT COLUMN: NIST SLH-DSA Quantum Reserve Vault */}
        <g onClick={() => setFocus("pqc")} style={{ cursor: "pointer" }}>
          <rect
            x="332"
            y="26"
            width="284"
            height="196"
            rx="8"
            fill={focus === "pqc" ? "#F8FAFC" : "#FFFFFF"}
            stroke={focus === "pqc" ? "#059669" : "#E2E8F0"}
            strokeWidth={focus === "pqc" ? "1.4" : "1"}
          />
          <text x="346" y="46" className="hl-mono-xs" fill="#059669">LAYER B · POST-QUANTUM RESERVE</text>

          {/* Hash-based SLH-DSA lattice/hypertree diagram */}
          <rect x="350" y="62" width="112" height="52" rx="6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
          <text x="360" y="80" className="hl-mono-xs">SURPLUS SWEEP</text>
          <text x="360" y="96" className="hl-mono-strong">100 CKB Cell</text>
          <text x="360" y="108" className="hl-mono-xs" fill="#059669">{short(RECORDED.sphincs.sweepTx, 4)}</text>

          <line x1="462" y1="88" x2="486" y2="88" stroke="#059669" strokeWidth="1.4" strokeDasharray="3 3" />

          <rect x="486" y="62" width="112" height="52" rx="6" fill="#ECFDF5" stroke="#059669" strokeWidth="1.2" />
          <text x="496" y="80" className="hl-mono-xs" fill="#047857">FIBER CLOSE</text>
          <text x="496" y="96" className="hl-mono-strong">Blk 23,420,452</text>
          <text x="496" y="108" className="hl-mono-xs" fill="#047857">{short(RECORDED.sphincs.closeTx, 4)}</text>

          <line x1="406" y1="114" x2="406" y2="146" stroke="#059669" strokeWidth="1.2" />
          <line x1="542" y1="114" x2="542" y2="146" stroke="#059669" strokeWidth="1.2" />

          {/* SPHINCS+ Lock Box */}
          <rect x="350" y="146" width="248" height="60" rx="6" fill="#FFFFFF" stroke="#059669" strokeWidth="1.2" />
          <text x="362" y="165" className="hl-mono-strong">NIST SLH-DSA-SHA2-128s</text>
          <text x="362" y="181" className="hl-mono-xs" fill="#059669">CODE {short(RECORDED.sphincs.codeHash, 6)}</text>
          <text x="362" y="196" className="hl-mono-xs">Hash-Based · 0 Elliptic Curves</text>
        </g>

        {/* Connectors down to shared CKB L1 Testnet Bus */}
        <line x1="166" y1="222" x2="166" y2="254" stroke="#2563EB" strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1="474" y1="222" x2="474" y2="254" stroke="#059669" strokeWidth="1.5" strokeDasharray="4 4" />

        {/* Shared CKB L1 Testnet Settlement Bus */}
        <rect x="24" y="254" width="592" height="40" rx="8" fill="#0E1219" />
        <circle cx="44" cy="274" r="4" fill="#34D399" />
        <text x="58" y="278" className="hl-mono-xs" style={{ fill: "#F1F5F9" }}>
          NERVOS CKB L1 TESTNET · RISC-V CELL MODEL · VERIFIABLE IN BROWSER WITHOUT OUR SERVER
        </text>
      </svg>

      {/* Direct Clickable Explorer Links */}
      <div className="hl-dual__links mono">
        <a href={txUrl(RECORDED.oracleAnchorTx)} target="_blank" rel="noreferrer">
          <span>{isId ? "Jangkar Merkle L1" : "Oracle Merkle Anchor"}</span>
          <div><code>{short(RECORDED.oracleAnchorTx, 4)}</code><ExternalLink size={11} /></div>
        </a>
        <a href={txUrl(RECORDED.sphincs.sweepTx)} target="_blank" rel="noreferrer">
          <span>{isId ? "Sweep Vault SPHINCS+" : "SPHINCS+ Vault Sweep"}</span>
          <div><code>{short(RECORDED.sphincs.sweepTx, 4)}</code><ExternalLink size={11} /></div>
        </a>
        <a href={txUrl(RECORDED.sphincs.closeTx)} target="_blank" rel="noreferrer">
          <span>{isId ? "Tutup Kanal → SPHINCS+" : "Fiber Close → SPHINCS+"}</span>
          <div><code>{short(RECORDED.sphincs.closeTx, 4)}</code><ExternalLink size={11} /></div>
        </a>
      </div>
    </div>
  );
}
