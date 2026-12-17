import { motion, useReducedMotion } from "motion/react";
export function Stamp({ text, tone = "ok", sub }: { text: string; tone?: "ok" | "warn" | "bad" | "info"; sub?: string }) {
  const still = useReducedMotion();
  return (
    <motion.div className={"pg-stamp pg-stamp--" + tone} role="status"
      initial={still ? false : { scale: 1.6, opacity: 0, rotate: -14 }} animate={{ scale: 1, opacity: 1, rotate: -6 }}
      transition={{ type: "spring", stiffness: 420, damping: 18 }}>
      <span className="pg-stamp__t">{text}</span>{sub && <span className="pg-stamp__s">{sub}</span>}
    </motion.div>
  );
}
