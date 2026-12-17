import { useEffect, useRef, useState } from "react";

export function CountUpMetric({ value, prefix = "", suffix = "", decimals = 0 }: { value: number; prefix?: string; suffix?: string; decimals?: number }) {
  const [cur, setCur] = useState(value);
  const ref = useRef<HTMLSpanElement>(null);
  const ran = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setCur(value);
      return;
    }
    const el = ref.current;
    const start = () => {
      if (ran.current) return;
      ran.current = true;
      const t0 = performance.now();
      const dur = 680;
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        setCur(value * eased);
        if (p < 1) requestAnimationFrame(step);
        else setCur(value);
      };
      requestAnimationFrame(step);
    };
    if (!el || typeof IntersectionObserver === "undefined") { start(); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { start(); io.disconnect(); }
    }, { threshold: 0.1 });
    io.observe(el);
    const fb = setTimeout(start, 900);
    return () => { io.disconnect(); clearTimeout(fb); };
  }, [value]);

  const formatted = decimals > 0 ? cur.toFixed(decimals) : Math.round(cur).toLocaleString("en-US");
  return <span ref={ref} className="rb-count">{prefix}{formatted}{suffix}</span>;
}
