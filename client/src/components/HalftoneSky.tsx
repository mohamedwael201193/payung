import { useEffect, useRef } from "react";

/** Halftone Jakarta skyline (with the Monas obelisk), dotted rain-radar disc, slanted rain and
 *  barometric ripples. Static layer is rendered once per resize; only rain/ripples/sweep animate. */
type Props = { intensity?: number; className?: string };

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

export function HalftoneSky({ intensity = 1, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const intensityRef = useRef(intensity);
  intensityRef.current = intensity;

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, dpr = 1, raf = 0, visible = true;
    let layer: HTMLCanvasElement | null = null;
    let disc = { x: 0, y: 0, r: 0 };
    let ground = 0;
    type Drop = { x: number; y: number; v: number; l: number };
    type Ripple = { x: number; y: number; t: number };
    let drops: Drop[] = [];
    const ripples: Ripple[] = [];

    const build = () => {
      const rect = cv.getBoundingClientRect();
      W = Math.max(320, rect.width); H = Math.max(320, rect.height); dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = W * dpr; cv.height = H * dpr;
      // 1) silhouette mask at grid resolution
      const cell = W < 700 ? 6 : 7;
      const gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
      const m = document.createElement("canvas"); m.width = gw; m.height = gh;
      const mc = m.getContext("2d")!;
      const R = rng(7);
      ground = Math.round(gh * 0.86);
      // far towers
      mc.fillStyle = "rgba(0,0,0,0.34)";
      for (let x = 0; x < gw;) { const w = 3 + Math.floor(R() * 6), h = 8 + Math.floor(R() * gh * 0.2); mc.fillRect(x, ground - h, w, h); x += w + Math.floor(R() * 2); }
      // near towers with window rhythm
      for (let x = -2; x < gw;) {
        const w = 4 + Math.floor(R() * 8), h = 5 + Math.floor(R() * gh * (R() > 0.85 ? 0.3 : 0.16));
        mc.fillStyle = "rgba(0,0,0,0.92)"; mc.fillRect(x, ground - h, w, h);
        mc.fillStyle = "rgba(0,0,0,0.55)";
        for (let yy = ground - h + 2; yy < ground - 1; yy += 3) for (let xx = x + 1; xx < x + w - 1; xx += 2) mc.clearRect(xx, yy, 1, 1);
        x += w + 1 + Math.floor(R() * 4);
      }
      // Monas: platform, tapering obelisk, flame
      const mx = Math.round(gw * (W < 700 ? 0.82 : 0.6));
      mc.fillStyle = "rgba(0,0,0,1)";
      mc.fillRect(mx - 9, ground - 5, 19, 5); mc.fillRect(mx - 6, ground - 7, 13, 2);
      mc.beginPath(); mc.moveTo(mx - 2.5, ground - 7); mc.lineTo(mx + 3.5, ground - 7); mc.lineTo(mx + 1.6, ground - 7 - gh * 0.36); mc.lineTo(mx - 0.6, ground - 7 - gh * 0.36); mc.closePath(); mc.fill();
      const top = ground - 7 - gh * 0.36;
      mc.fillRect(mx - 2, top - 1, 5, 1.5);
      mc.beginPath(); mc.ellipse(mx + 0.5, top - 3.2, 1.6, 2.6, 0, 0, Math.PI * 2); mc.fill();
      // ground / water reflection band
      const g = mc.createLinearGradient(0, ground, 0, gh); g.addColorStop(0, "rgba(0,0,0,0.5)"); g.addColorStop(1, "rgba(0,0,0,0.04)");
      mc.fillStyle = g; mc.fillRect(0, ground, gw, gh - ground);
      // clouds (dotted cumulus like a halftone print)
      mc.fillStyle = "rgba(0,0,0,0.22)";
      for (let i = 0; i < 6; i++) { const cx = R() * gw, cy = gh * (0.08 + R() * 0.22), s = 4 + R() * 7; for (let k = 0; k < 5; k++) { mc.beginPath(); mc.ellipse(cx + (k - 2) * s * 0.9, cy + (k % 2) * s * 0.3, s * 1.2, s * 0.55, 0, 0, Math.PI * 2); mc.fill(); } }
      const data = mc.getImageData(0, 0, gw, gh).data;
      // 2) halftone dots
      layer = document.createElement("canvas"); layer.width = W * dpr; layer.height = H * dpr;
      const lc = layer.getContext("2d")!; lc.scale(dpr, dpr);
      lc.fillStyle = "#0B0C0E";
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const a = data[(y * gw + x) * 4 + 3] / 255;
        if (a < 0.03) continue;
        const r = (cell * 0.5) * Math.sqrt(a) * (0.82 + 0.18 * Math.sin(x * 0.7 + y));
        lc.globalAlpha = y > ground ? 0.5 : 0.86;
        lc.beginPath(); lc.arc(x * cell + cell / 2, y * cell + cell / 2, r, 0, Math.PI * 2); lc.fill();
      }
      // 3) dotted radar disc (top right)
      disc = { x: W * (W < 700 ? 0.8 : 0.86), y: H * 0.2, r: Math.min(W, H) * (W < 700 ? 0.1 : 0.12) };
      lc.globalAlpha = 0.75;
      for (let yy = -disc.r; yy <= disc.r; yy += 5) for (let xx = -disc.r; xx <= disc.r; xx += 5) {
        const d = Math.hypot(xx, yy); if (d > disc.r) continue;
        lc.beginPath(); lc.arc(disc.x + xx, disc.y + yy, 1.15, 0, Math.PI * 2); lc.fill();
      }
      lc.globalAlpha = 1; lc.strokeStyle = "rgba(11,12,14,0.35)"; lc.lineWidth = 1;
      for (const k of [1.25, 1.55]) { lc.beginPath(); lc.arc(disc.x, disc.y, disc.r * k, 0, Math.PI * 2); lc.stroke(); }
      ground = ground * cell;
      drops = Array.from({ length: Math.round((W * H) / 9000) }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 5 + Math.random() * 6, l: 8 + Math.random() * 14 }));
    };

    const frame = (t: number) => {
      if (!layer) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(layer, 0, 0, W, H);
      // radar sweep
      const a = (t / 2400) % (Math.PI * 2);
      const grad = ctx.createConicGradient(a, disc.x, disc.y);
      grad.addColorStop(0, "rgba(29,78,216,0.42)"); grad.addColorStop(0.12, "rgba(29,78,216,0)"); grad.addColorStop(1, "rgba(29,78,216,0)");
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(disc.x, disc.y, disc.r * 1.55, 0, Math.PI * 2); ctx.fill();
      // rain
      const k = Math.max(0.15, intensityRef.current);
      ctx.strokeStyle = "rgba(29,78,216,0.38)"; ctx.lineWidth = 1; ctx.beginPath();
      const n = Math.floor(drops.length * k);
      for (let i = 0; i < n; i++) {
        const d = drops[i];
        d.y += d.v; d.x -= d.v * 0.18;
        if (d.y > ground) { if (Math.random() < 0.08 && ripples.length < 40) ripples.push({ x: d.x, y: ground + 4 + Math.random() * (H - ground) * 0.6, t: 0 }); d.y = -d.l; d.x = Math.random() * (W + 80); }
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + d.l * 0.18, d.y - d.l);
      }
      ctx.stroke();
      // barometric ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i]; r.t += 1;
        const life = r.t / 60; if (life >= 1) { ripples.splice(i, 1); continue; }
        ctx.strokeStyle = "rgba(29,78,216," + (0.5 * (1 - life)).toFixed(3) + ")";
        ctx.beginPath(); ctx.ellipse(r.x, r.y, 3 + life * 22, (3 + life * 22) * 0.28, 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (!still && visible) raf = requestAnimationFrame(frame);
    };

    build(); frame(0);
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); build(); frame(performance.now()); });
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; cancelAnimationFrame(raf); if (visible && !still) raf = requestAnimationFrame(frame); });
    io.observe(cv);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden />;
}
