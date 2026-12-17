import { useEffect, useRef } from "react";

export function MonsoonSkyCanvas({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let w = 0;
    let h = 0;
    let mx = 0.5;

    const drops = Array.from({ length: 26 }, (_, i) => ({
      x: (i * 0.039 + 0.02) % 1,
      y: (i * 0.173) % 1,
      len: 28 + (i % 5) * 14,
      speed: 0.0022 + (i % 4) * 0.0009,
      alpha: 0.09 + (i % 4) * 0.04,
    }));

    const resize = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width || 1200;
      h = r.height || 700;
      c.width = w * dpr;
      c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const onMove = (e: PointerEvent) => {
      mx = Math.max(0, Math.min(1, e.clientX / (window.innerWidth || 1)));
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      // Concentric architectural orbital arcs
      const cx = w * (0.5 + (mx - 0.5) * 0.02);
      const cy = h * 0.88;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
      ctx.lineWidth = 1;
      for (let i = 1; i <= 4; i++) {
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(w, h) * (0.28 + i * 0.17), Math.PI, Math.PI * 2);
        ctx.stroke();
      }
      // Subtle slanted monsoon streaks
      const drift = -0.18 + (mx - 0.5) * 0.08;
      ctx.lineWidth = 1;
      for (const d of drops) {
        if (!reduced) {
          d.y += d.speed;
          d.x += drift * d.speed * 0.6;
          if (d.y > 1.08) { d.y = -0.08; d.x = (d.x + 1.13) % 1; }
          if (d.x < -0.05) d.x += 1.1;
        }
        const px = d.x * w;
        const py = d.y * h;
        const grad = ctx.createLinearGradient(px, py, px + drift * d.len, py + d.len);
        grad.addColorStop(0, "rgba(191, 219, 254, 0)");
        grad.addColorStop(1, `rgba(219, 234, 254, ${d.alpha})`);
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + drift * d.len, py + d.len);
        ctx.stroke();
      }
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={ref} className={"rb-sky-canvas " + className} aria-hidden />;
}
