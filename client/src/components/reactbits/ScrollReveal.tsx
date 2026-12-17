import { useEffect, useRef, useState, type ReactNode } from "react";

export function ScrollReveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setShown(true);
      return;
    }
    const el = ref.current;
    if (!el) { setShown(true); return; }
    if (el.getBoundingClientRect().top < window.innerHeight * 0.96) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) { setShown(true); io.disconnect(); } },
      { threshold: 0.08 }
    );
    io.observe(el);
    const fb = setTimeout(() => setShown(true), 1200);
    return () => { io.disconnect(); clearTimeout(fb); };
  }, []);

  return (
    <div ref={ref} className={"rb-reveal " + (shown ? "is-in " : "") + className} style={{ transitionDelay: delay + "ms" }}>
      {children}
    </div>
  );
}
