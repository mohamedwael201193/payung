import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useT } from "../lib/i18n";

export type LockPhase = "idle" | "locking" | "locked" | "settling" | "paid" | "cancelled";
/** Insurer node -> hold invoice HTLC -> hub node -> rider, as a hairline figure that follows the live state. */
const DEMO: LockPhase[] = ["locking", "locked", "settling", "paid"];
export function HoldLockViz({ phase: livePhase, amount = "65 CKB", compact = false, idleDemo = true }: { phase: LockPhase; amount?: string; compact?: boolean; idleDemo?: boolean }) {
  const still = useReducedMotion();
  const { t } = useT();
  const [d, setD] = useState(0);
  const demo = livePhase === "idle" && idleDemo && !still;
  useEffect(() => { if (!demo) { setD(0); return; } const x = setInterval(() => setD((n) => (n + 1) % (DEMO.length + 1)), 1800); return () => clearInterval(x); }, [demo]);
  // idle: loop a subtle example so first-time visitors see the whole flow
  const phase: LockPhase = demo && d > 0 ? DEMO[d - 1] : livePhase;
  const example = demo && d > 0;
  const P = { insurer: 70, hub: 330, rider: 590 };
  const pos = { idle: P.insurer, locking: (P.insurer + P.hub) / 2, locked: (P.insurer + P.hub) / 2, settling: P.hub, paid: P.rider, cancelled: P.insurer }[phase];
  const tone = phase === "paid" ? "ok" : phase === "cancelled" ? "warn" : phase === "idle" ? "mute" : "live";
  const base = {
    idle: t("hlIdle"), locking: t("hlLocking"), locked: t("hlLocked", { a: amount }),
    settling: t("hlSettling"), paid: t("hlPaid", { a: amount }), cancelled: t("hlCancelled"),
  }[phase];
  const label = example ? t("hlExample") + " · " + base : base;
  const Node = ({ x, title, role, active }: { x: number; title: string; role: string; active: boolean }) => (
    <g transform={"translate(" + x + ",70)"}>
      <rect x={-46} y={-26} width={92} height={52} rx={6} className={"n" + (active ? " n--on" : "")} />
      <path d="M-46 -14v-12h12M46 -14v-12h-12M-46 14v12h12M46 14v12h-12" className="br" />
      <text y={-3} textAnchor="middle" className="t1">{title}</text>
      <text y={15} textAnchor="middle" className="t2">{role}</text>
    </g>
  );
  return (
    <figure className={"pg-lock pg-lock--" + tone + (compact ? " pg-lock--compact" : "") + (example ? " is-example" : "")} aria-label={label}>
      <svg viewBox="0 0 660 150" role="img">
        <line x1={P.insurer + 46} y1={70} x2={P.hub - 46} y2={70} className="wire" />
        <line x1={P.hub + 46} y1={70} x2={P.rider - 46} y2={70} className="wire" />
        {(phase === "locking" || phase === "locked") && !still && (
          <line x1={P.insurer + 46} y1={70} x2={P.hub - 46} y2={70} className="flow" />
        )}
        {(phase === "settling" || phase === "paid") && !still && <line x1={P.hub + 46} y1={70} x2={P.rider - 46} y2={70} className="flow flow--ok" />}
        <Node x={P.insurer} title={t("hlInsurer")} role="node B" active={phase === "locking" || phase === "cancelled"} />
        <Node x={P.hub} title="Hub" role="node A" active={phase === "locked" || phase === "settling"} />
        <Node x={P.rider} title={t("hlRider")} role={t("hlRiderRole")} active={phase === "paid"} />
        {phase !== "idle" && (
          <motion.g initial={false} animate={{ x: pos }} transition={{ duration: still ? 0 : 0.9, ease: [0.65, 0, 0.35, 1] }}>
            <g transform="translate(0,70)">
              {(phase === "locked" || phase === "locking") && !still && <circle r={22} className="halo" />}
              <rect x={-38} y={-13} width={76} height={26} rx={13} className="pkt" />
              <text y={5} textAnchor="middle" className="pkt-t">{amount}</text>
            </g>
          </motion.g>
        )}
        <text x={330} y={138} textAnchor="middle" className="cap">{label}</text>
      </svg>
    </figure>
  );
}
