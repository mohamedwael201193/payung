import { motion, useReducedMotion } from "motion/react";
export type GlyphState = "idle" | "run" | "ok" | "no" | "na";
/** Self-drawing verification glyph inside a hairline ring. */
export function Glyph({ state }: { state: GlyphState }) {
  const still = useReducedMotion();
  const drawn = state === "ok" || state === "no" || state === "na";
  return (
    <svg viewBox="0 0 40 40" className={"pg-glyph pg-glyph--" + state} aria-hidden>
      <circle cx="20" cy="20" r="17" className="track" />
      {state === "run" && <circle cx="20" cy="20" r="17" className="spin" pathLength={1} strokeDasharray="0.25 0.75" />}
      <motion.circle cx="20" cy="20" r="17" className="ring" pathLength={1} strokeDasharray="1 1"
        initial={{ strokeDashoffset: still ? 0 : 1 }} animate={{ strokeDashoffset: drawn ? 0 : 1 }} transition={{ duration: still ? 0 : 0.6 }}
        style={{ rotate: -90, transformOrigin: "50% 50%" }} />
      {state === "ok" && <motion.path d="M12.5 20.5 18 26l10-11" className="mark" pathLength={1} strokeDasharray="1 1" initial={{ strokeDashoffset: still ? 0 : 1 }} animate={{ strokeDashoffset: 0 }} transition={{ delay: still ? 0 : 0.45, duration: 0.35 }} />}
      {state === "no" && <motion.path d="M14 14l12 12M26 14 14 26" className="mark" pathLength={1} strokeDasharray="1 1" initial={{ strokeDashoffset: still ? 0 : 1 }} animate={{ strokeDashoffset: 0 }} transition={{ delay: still ? 0 : 0.45, duration: 0.35 }} />}
      {state === "na" && <path d="M13 20h14" className="mark" />}
    </svg>
  );
}
