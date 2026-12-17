export function HairlineMerkleFigure({
  passed,
  proofLen = 6,
  block,
}: {
  passed: number;
  proofLen?: number;
  block?: number;
}) {
  const c1 = passed >= 1;
  const c2 = passed >= 2;
  const c3 = passed >= 3;
  const c4 = passed >= 4;

  return (
    <svg className="hl-fig hl-merkle" viewBox="0 0 560 124" role="img" aria-label="Hairline Merkle verification tree from preimage to CKB L1 block anchor">
      <path d="M6 14V6H14M546 6H554V14M6 110V118H14M546 118H554V110" className="hl-stroke-muted" />
      <text x="18" y="16" className="hl-mono-xs">FIG.02 // CLIENT-SIDE CRYPTOGRAPHIC PROOF PIPELINE</text>
      <text x="542" y="16" textAnchor="end" className="hl-mono-xs">{block ? "CKB L1 #" + block.toLocaleString("en-US") : "CKB TESTNET L1"}</text>

      {/* Connecting hairline bus */}
      <line x1="124" y1="66" x2="156" y2="66" className={c1 ? "hl-bus is-ok" : "hl-bus"} />
      <line x1="264" y1="66" x2="296" y2="66" className={c2 ? "hl-bus is-ok" : "hl-bus"} />
      <line x1="404" y1="66" x2="436" y2="66" className={c3 ? "hl-bus is-ok" : "hl-bus"} />

      {/* Node 1: Preimage -> Payment Hash */}
      <g transform="translate(18, 34)" className={c1 ? "hl-node is-ok" : "hl-node"}>
        <rect width="106" height="64" rx="8" />
        <text x="53" y="24" textAnchor="middle" className="hl-mono-xs">01 · HASHLOCK</text>
        <text x="53" y="44" textAnchor="middle" className="hl-mono-strong">SHA256(s)=H</text>
        <circle cx="94" cy="14" r="3.5" className="hl-dot" />
      </g>

      {/* Node 2: Merkle Fold */}
      <g transform="translate(156, 34)" className={c2 ? "hl-node is-ok" : "hl-node"}>
        <rect width="108" height="64" rx="8" />
        <text x="54" y="24" textAnchor="middle" className="hl-mono-xs">02 · MERKLE</text>
        <text x="54" y="44" textAnchor="middle" className="hl-mono-strong">{proofLen}-STEP FOLD</text>
        <circle cx="96" cy="14" r="3.5" className="hl-dot" />
      </g>

      {/* Node 3: CKB L1 Anchor */}
      <g transform="translate(296, 34)" className={c3 ? "hl-node is-ok" : "hl-node"}>
        <rect width="108" height="64" rx="8" />
        <text x="54" y="24" textAnchor="middle" className="hl-mono-xs">03 · CKB L1</text>
        <text x="54" y="44" textAnchor="middle" className="hl-mono-strong">PYG1 CELL</text>
        <circle cx="96" cy="14" r="3.5" className="hl-dot" />
      </g>

      {/* Node 4: Ed25519 Oracle */}
      <g transform="translate(436, 34)" className={c4 ? "hl-node is-ok" : "hl-node"}>
        <rect width="106" height="64" rx="8" />
        <text x="53" y="24" textAnchor="middle" className="hl-mono-xs">04 · ORACLE</text>
        <text x="53" y="44" textAnchor="middle" className="hl-mono-strong">ED25519 SIG</text>
        <circle cx="94" cy="14" r="3.5" className="hl-dot" />
      </g>
    </svg>
  );
}
