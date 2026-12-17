import React, { useEffect, useState } from "react";
import { motion } from "motion/react";

interface Props {
  text: string;
  accent?: string;
  as?: "h1" | "h2";
  className?: string;
}

export function BlurSplitHeading({ text, accent, as = "h1", className = "" }: Props) {
  const [forceShow, setForceShow] = useState(false);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const id = setTimeout(() => setForceShow(true), 1400);
    return () => clearTimeout(id);
  }, []);

  const words = text.trim().split(/\s+/);
  const accentWords = accent ? accent.trim().split(/\s+/) : [];
  const Tag = as;

  if (reduced) {
    return (
      <Tag className={className}>
        {text}{accent ? <> <em>{accent}</em></> : null}
      </Tag>
    );
  }

  return (
    <Tag className={className} aria-label={accent ? text + " " + accent : text}>
      {words.map((w, idx) => (
        <span key={"w-" + idx} className="rb-word-mask">
          <motion.span
            className="rb-word"
            initial={{ y: "100%", opacity: 0, filter: "blur(6px)" }}
            animate={forceShow ? { y: "0%", opacity: 1, filter: "blur(0px)" } : { y: "0%", opacity: 1, filter: "blur(0px)" }}
            transition={{ duration: 0.52, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
          >
            {w}
          </motion.span>
        </span>
      )).reduce<React.ReactNode[]>((acc, el, i) => (i === 0 ? [el] : [...acc, " ", el]), [])}
      {accentWords.length > 0 ? " " : null}
      {accentWords.map((w, idx) => (
        <span key={"a-" + idx} className="rb-word-mask">
          <motion.em
            className="rb-word"
            initial={{ y: "100%", opacity: 0, filter: "blur(6px)" }}
            animate={{ y: "0%", opacity: 1, filter: "blur(0px)" }}
            transition={{ duration: 0.54, delay: (words.length + idx) * 0.045, ease: [0.16, 1, 0.3, 1] }}
          >
            {w}
          </motion.em>
        </span>
      )).reduce<React.ReactNode[]>((acc, el, i) => (i === 0 ? [el] : [...acc, " ", el]), [])}
    </Tag>
  );
}
