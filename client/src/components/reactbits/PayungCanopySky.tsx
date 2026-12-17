import { useEffect, useRef } from "react";
import type { SimScenario } from "../hairline/HairlineRainGauge";

interface Props {
  mode: SimScenario;
  className?: string;
}

interface Drop {
  x: number;
  y: number;
  z: number; // 0.35..1.0 depth
  len: number;
  speed: number;
  alpha: number;
}

interface Ripple {
  tNorm: number; // -1..1 position along canopy arc
  age: number;
  maxAge: number;
  strength: number;
}

interface Splash {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  r: number;
}

interface Pulse {
  u: number; // -1..1 along canopy arc
  speed: number;
  dir: 1 | -1;
  size: number;
}

interface ModePalette {
  rainDensity: number; // 0..1
  rainSpeed: number;
  windSlant: number;
  accent: [number, number, number];
  accentBright: [number, number, number];
  rayAlpha: number;
  canopyGlow: number;
  pulseSpeed: number;
}

const PALETTES: Record<SimScenario, ModePalette> = {
  monsoon: {
    rainDensity: 0.92,
    rainSpeed: 1.0,
    windSlant: -0.22,
    accent: [52, 211, 153],       // Emerald #34D399 (Fiber payout settled)
    accentBright: [167, 243, 208],
    rayAlpha: 0.085,
    canopyGlow: 0.42,
    pulseSpeed: 0.42,
  },
  dry: {
    rainDensity: 0.22,
    rainSpeed: 0.58,
    windSlant: -0.09,
    accent: [147, 197, 253],      // Ice-blue #93C5FD (Calm dry cancel)
    accentBright: [224, 242, 254],
    rayAlpha: 0.11,
    canopyGlow: 0.28,
    pulseSpeed: 0.24,
  },
  refusal: {
    rainDensity: 1.0,
    rainSpeed: 1.24,
    windSlant: -0.32,
    accent: [251, 191, 36],       // Amber #FBBF24 (409 guard active)
    accentBright: [254, 243, 199],
    rayAlpha: 0.065,
    canopyGlow: 0.48,
    pulseSpeed: 0.55,
  },
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rgba = (rgb: [number, number, number], a: number) =>
  `rgba(${Math.round(rgb[0])},${Math.round(rgb[1])},${Math.round(rgb[2])},${a.toFixed(4)})`;

export function PayungCanopySky({ mode, className = "" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef<SimScenario>(mode);
  modeRef.current = mode;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    let w = 1280;
    let h = 900;
    let dpr = 1;
    let raf = 0;
    let lastTime = performance.now();

    // Smooth pointer parallax (0..1)
    let targetMx = 0.5;
    let targetMy = 0.35;
    let mx = 0.5;
    let my = 0.35;

    // Smoothly interpolated atmospheric state
    const cur: ModePalette = {
      ...PALETTES[modeRef.current],
      accent: [...PALETTES[modeRef.current].accent] as [number, number, number],
      accentBright: [...PALETTES[modeRef.current].accentBright] as [number, number, number],
    };

    // Deterministic-feeling initial pool of 136 raindrops
    const MAX_DROPS = 136;
    const drops: Drop[] = Array.from({ length: MAX_DROPS }, (_, i) => {
      const z = 0.38 + ((i * 37) % 63) / 100;
      return {
        x: ((i * 0.6180339887) % 1) * 1.16 - 0.08,
        y: (i * 0.1371) % 1,
        z,
        len: 22 + z * 42,
        speed: (0.28 + z * 0.42),
        alpha: 0.12 + z * 0.24,
      };
    });

    const ripples: Ripple[] = [];
    const splashes: Splash[] = [];
    const pulses: Pulse[] = [
      { u: -0.82, speed: 0.36, dir: 1, size: 1.0 },
      { u: 0.15, speed: 0.29, dir: 1, size: 0.85 },
      { u: 0.68, speed: 0.33, dir: -1, size: 0.9 },
    ];

    const resize = () => {
      const parent = canvas.parentElement;
      const rect = parent ? parent.getBoundingClientRect() : canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(320, rect.width || window.innerWidth || 1280);
      h = Math.max(480, rect.height || 900);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);
    window.addEventListener("resize", resize);

    const onPointerMove = (e: PointerEvent) => {
      targetMx = Math.max(0, Math.min(1, e.clientX / (window.innerWidth || 1)));
      targetMy = Math.max(0, Math.min(1, e.clientY / (window.innerHeight || 1)));
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    // Canopy parabolic geometry: gracefully arches above the headline and cradles the simulator
    const getCanopy = () => {
      const isMobile = w < 640;
      const pxShift = (mx - 0.5) * (isMobile ? 10 : 28);
      const pyShift = (my - 0.35) * (isMobile ? 4 : 10);
      const cx = w * 0.5 + pxShift;
      const halfSpan = isMobile ? w * 0.56 : Math.min(w * 0.47, 680);
      const apexY = (isMobile ? 54 : 68) + pyShift;
      const dropH = isMobile ? Math.min(h * 0.2, 185) : Math.min(h * 0.34, 320);

      const yAt = (u: number) => apexY + dropH * u * u; // u in [-1, 1]
      const xAt = (u: number) => cx + u * halfSpan;
      const slopeAt = (u: number) => (2 * dropH * u) / halfSpan; // dy/dx
      return { cx, halfSpan, apexY, dropH, yAt, xAt, slopeAt, isMobile };
    };

    const drawFrame = (now: number, isStatic = false) => {
      const dt = isStatic ? 0 : Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const t = now * 0.001;

      // Smoothly lerp mode parameters & pointer
      const target = PALETTES[modeRef.current];
      const k = isStatic ? 1 : 1 - Math.exp(-4.5 * dt);
      cur.rainDensity = lerp(cur.rainDensity, target.rainDensity, k);
      cur.rainSpeed = lerp(cur.rainSpeed, target.rainSpeed, k);
      cur.windSlant = lerp(cur.windSlant, target.windSlant, k);
      cur.rayAlpha = lerp(cur.rayAlpha, target.rayAlpha, k);
      cur.canopyGlow = lerp(cur.canopyGlow, target.canopyGlow, k);
      cur.pulseSpeed = lerp(cur.pulseSpeed, target.pulseSpeed, k);
      for (let i = 0; i < 3; i++) {
        cur.accent[i] = lerp(cur.accent[i], target.accent[i], k);
        cur.accentBright[i] = lerp(cur.accentBright[i], target.accentBright[i], k);
      }
      mx = lerp(mx, targetMx, isStatic ? 1 : 1 - Math.exp(-3.5 * dt));
      my = lerp(my, targetMy, isStatic ? 1 : 1 - Math.exp(-3.5 * dt));

      ctx.clearRect(0, 0, w, h);

      // ── 1. Volumetric Deep Atmospheric Base Sky ─────────────────────────
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, "#051234");
      skyGrad.addColorStop(0.24, "#0A215D");
      skyGrad.addColorStop(0.54, "#143B96");
      skyGrad.addColorStop(0.80, "#2563EB");
      skyGrad.addColorStop(0.95, "#9FC2F8");
      skyGrad.addColorStop(1, "#DCE8FA");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // ── 2. Subtle Organic Aurora Atmospheric Cloud Veil ─────────────────
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const veil1X = w * (0.26 + Math.sin(t * 0.16) * 0.05 + (mx - 0.5) * 0.06);
      const veil1Y = h * (0.14 + Math.cos(t * 0.13) * 0.025);
      const g1 = ctx.createRadialGradient(veil1X, veil1Y, 0, veil1X, veil1Y, w * 0.44);
      g1.addColorStop(0, "rgba(56, 189, 248, 0.14)");
      g1.addColorStop(0.5, "rgba(37, 99, 235, 0.07)");
      g1.addColorStop(1, "rgba(37, 99, 235, 0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);

      const veil2X = w * (0.76 + Math.cos(t * 0.14) * 0.05 - (mx - 0.5) * 0.05);
      const veil2Y = h * (0.20 + Math.sin(t * 0.11) * 0.03);
      const g2 = ctx.createRadialGradient(veil2X, veil2Y, 0, veil2X, veil2Y, w * 0.40);
      g2.addColorStop(0, rgba(cur.accent, 0.11));
      g2.addColorStop(0.5, "rgba(96, 165, 250, 0.05)");
      g2.addColorStop(1, "rgba(37, 99, 235, 0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);

      // ── 3. Volumetric Diagonal Light Rays (React Bits LightRays spirit) ─
      const rayConfigs = [
        { ox: 0.14, spread: 0.12, angle: 0.24, phase: 0.0, weight: 0.9 },
        { ox: 0.30, spread: 0.15, angle: 0.20, phase: 1.4, weight: 1.0 },
        { ox: 0.48, spread: 0.14, angle: 0.15, phase: 2.7, weight: 0.72 },
        { ox: 0.66, spread: 0.16, angle: 0.12, phase: 4.1, weight: 0.85 },
        { ox: 0.84, spread: 0.13, angle: 0.08, phase: 5.3, weight: 0.7 },
      ];
      const rayShift = (mx - 0.5) * w * 0.065;
      for (const rc of rayConfigs) {
        const pulse = 0.72 + 0.28 * Math.sin(t * 0.45 + rc.phase);
        const topX = w * rc.ox + rayShift;
        const topHalf = w * rc.spread * 0.28;
        const botX = topX + h * rc.angle;
        const botHalf = w * rc.spread * 0.85;
        const rayGrad = ctx.createLinearGradient(topX, 0, botX, h * 0.82);
        const a = cur.rayAlpha * rc.weight * pulse;
        rayGrad.addColorStop(0, `rgba(186, 230, 253, ${(a * 1.35).toFixed(4)})`);
        rayGrad.addColorStop(0.45, `rgba(147, 197, 253, ${(a * 0.65).toFixed(4)})`);
        rayGrad.addColorStop(1, "rgba(147, 197, 253, 0)");

        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(topX - topHalf, -20);
        ctx.lineTo(topX + topHalf, -20);
        ctx.lineTo(botX + botHalf, h * 0.84);
        ctx.lineTo(botX - botHalf, h * 0.84);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // ── 4. Protected Headline Calm Vignette (WCAG AAA Contrast Lock) ───
      const canopy = getCanopy();
      const calmGrad = ctx.createRadialGradient(
        w * 0.5,
        canopy.apexY + 145,
        20,
        w * 0.5,
        canopy.apexY + 165,
        Math.min(w * 0.42, 520)
      );
      calmGrad.addColorStop(0, "rgba(5, 16, 48, 0.34)");
      calmGrad.addColorStop(0.65, "rgba(7, 22, 64, 0.16)");
      calmGrad.addColorStop(1, "rgba(7, 22, 64, 0)");
      ctx.fillStyle = calmGrad;
      ctx.fillRect(0, 0, w, h * 0.65);

      // ── 5. Signature Payung Architectural Umbrella Canopy ───────────────
      ctx.save();
      const steps = 64;

      // Subtle protected inner dome aura underneath the canopy arc
      const domeGrad = ctx.createLinearGradient(0, canopy.apexY, 0, canopy.apexY + canopy.dropH + 40);
      domeGrad.addColorStop(0, rgba(cur.accentBright, 0.095 * cur.canopyGlow * 2));
      domeGrad.addColorStop(0.4, rgba(cur.accent, 0.032));
      domeGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = domeGrad;
      ctx.beginPath();
      ctx.moveTo(canopy.xAt(-1), canopy.yAt(-1));
      for (let i = 1; i <= steps; i++) {
        const u = -1 + (2 * i) / steps;
        ctx.lineTo(canopy.xAt(u), canopy.yAt(u));
      }
      ctx.lineTo(canopy.xAt(1), canopy.yAt(1) + 90);
      ctx.lineTo(canopy.xAt(-1), canopy.yAt(-1) + 90);
      ctx.closePath();
      ctx.fill();

      // Secondary concentric hairline orbital ring (hairline.lucasmarkes.com/figures precision)
      ctx.strokeStyle = "rgba(191, 219, 254, 0.11)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = -1 + (2 * i) / steps;
        const x = canopy.xAt(u * 1.07);
        const y = canopy.yAt(u) - 18;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // 5 Delicate Radial Architectural Umbrella Ribs from Apex
      const ribAnchors = [-0.78, -0.4, 0, 0.4, 0.78];
      for (const u of ribAnchors) {
        const rx = canopy.xAt(u);
        const ry = canopy.yAt(u);
        const ribGrad = ctx.createLinearGradient(canopy.cx, canopy.apexY, rx, ry);
        ribGrad.addColorStop(0, "rgba(224, 242, 254, 0.22)");
        ribGrad.addColorStop(0.55, "rgba(191, 219, 254, 0.08)");
        ribGrad.addColorStop(1, "rgba(191, 219, 254, 0.02)");
        ctx.strokeStyle = ribGrad;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(canopy.cx, canopy.apexY);
        ctx.quadraticCurveTo(
          lerp(canopy.cx, rx, 0.52),
          lerp(canopy.apexY, ry, 0.36),
          rx,
          ry
        );
        ctx.stroke();

        // Hairline node crosshair at rib rim anchor
        ctx.strokeStyle = rgba(cur.accentBright, 0.38);
        ctx.beginPath();
        ctx.moveTo(rx - 4, ry);
        ctx.lineTo(rx + 4, ry);
        ctx.moveTo(rx, ry - 4);
        ctx.lineTo(rx, ry + 4);
        ctx.stroke();
      }

      // Fine Hairline Calibration Ticks along the Canopy Rim
      const tickCount = canopy.isMobile ? 20 : 38;
      ctx.strokeStyle = "rgba(224, 242, 254, 0.22)";
      ctx.lineWidth = 1;
      for (let i = 1; i < tickCount; i++) {
        const u = -0.96 + (1.92 * i) / tickCount;
        const x = canopy.xAt(u);
        const y = canopy.yAt(u);
        const m = canopy.slopeAt(u);
        const invLen = 1 / Math.hypot(1, m);
        // Outward normal (pointing upward from parabola)
        const nx = m * invLen;
        const ny = -invLen;
        const isMajor = i % 5 === 0;
        const tickLen = isMajor ? 7 : 3.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + nx * tickLen, y + ny * tickLen);
        ctx.stroke();
      }

      // Main Luminous Parabolic Canopy Arc (Soft Outer Bloom + Crisp Core Hairline)
      const arcGrad = ctx.createLinearGradient(canopy.xAt(-1), 0, canopy.xAt(1), 0);
      arcGrad.addColorStop(0, rgba(cur.accent, 0));
      arcGrad.addColorStop(0.14, rgba(cur.accent, 0.42 * cur.canopyGlow * 2));
      arcGrad.addColorStop(0.5, rgba(cur.accentBright, 0.88));
      arcGrad.addColorStop(0.86, rgba(cur.accent, 0.42 * cur.canopyGlow * 2));
      arcGrad.addColorStop(1, rgba(cur.accent, 0));

      // Outer atmospheric bloom stroke
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 9;
      ctx.globalAlpha = 0.22 * cur.canopyGlow * 2;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = -1 + (2 * i) / steps;
        const x = canopy.xAt(u);
        const y = canopy.yAt(u);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      // Core crisp architectural hairline
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = -1 + (2 * i) / steps;
        const x = canopy.xAt(u);
        const y = canopy.yAt(u);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Apex finial marker (Payung umbrella crown)
      ctx.fillStyle = rgba(cur.accentBright, 0.9);
      ctx.beginPath();
      ctx.arc(canopy.cx, canopy.apexY, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(cur.accent, 0.45);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(canopy.cx, canopy.apexY, 7.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // ── 6. Silky Monsoon Rain + Real Parabolic Canopy Deflection ────────
      const activeCount = Math.round(MAX_DROPS * cur.rainDensity);
      const slant = cur.windSlant + (mx - 0.5) * 0.06;

      for (let i = 0; i < activeCount; i++) {
        const d = drops[i];
        if (!isStatic) {
          const stepY = d.speed * cur.rainSpeed * dt;
          d.y += stepY;
          d.x += slant * stepY * (h / w);
        }

        let px = d.x * w;
        let py = d.y * h;

        // Check collision with Payung parabolic canopy arc
        const u = (px - canopy.cx) / canopy.halfSpan;
        if (Math.abs(u) <= 0.98) {
          const cy = canopy.yAt(u);
          if (py + d.len * 0.65 >= cy) {
            if (isStatic) {
              // Keep frozen raindrops gracefully above the canopy in reduced-motion mode
              if (py >= cy - 8) continue;
            } else {
              // Spawn luminous canopy deflection micro-ripple + tangential mist droplets
              if (ripples.length < 34) {
                ripples.push({ tNorm: u, age: 0, maxAge: 0.44 + d.z * 0.24, strength: 0.45 + d.z * 0.55 });
              }
              const slope = canopy.slopeAt(u);
              const dir = u >= 0 ? 1 : -1;
              const tx = dir / Math.hypot(1, slope);
              const ty = (dir * slope) / Math.hypot(1, slope);
              const splashCount = d.z > 0.68 ? 2 : 1;
              for (let s = 0; s < splashCount && splashes.length < 48; s++) {
                const spd = 48 + Math.random() * 68;
                splashes.push({
                  x: px,
                  y: cy - 1,
                  vx: tx * spd + (Math.random() - 0.5) * 24,
                  vy: ty * spd - 16 - Math.random() * 26,
                  age: 0,
                  maxAge: 0.24 + Math.random() * 0.18,
                  r: 1.0 + d.z * 1.1,
                });
              }
              // Respawn drop cleanly above the sky
              d.y = -0.06 - Math.random() * 0.22;
              d.x = Math.random() * 1.24 - 0.12;
              continue;
            }
          }
        }

        // Recycle drops that exit bottom or far sides
        if (!isStatic && (d.y > 1.05 || d.x < -0.18 || d.x > 1.18)) {
          d.y = -0.05 - Math.random() * 0.18;
          d.x = Math.random() * 1.24 - 0.12;
          px = d.x * w;
          py = d.y * h;
        }

        // Draw silky tapered raindrop streak
        const dx = slant * d.len;
        const dy = d.len;
        const rainGrad = ctx.createLinearGradient(px, py, px + dx, py + dy);
        rainGrad.addColorStop(0, "rgba(191, 219, 254, 0)");
        rainGrad.addColorStop(0.75, `rgba(219, 234, 254, ${(d.alpha * 0.85).toFixed(4)})`);
        rainGrad.addColorStop(1, `rgba(255, 255, 255, ${Math.min(0.65, d.alpha * 1.45).toFixed(4)})`);
        ctx.strokeStyle = rainGrad;
        ctx.lineWidth = 0.75 + d.z * 0.65;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + dx, py + dy);
        ctx.stroke();
      }

      // Static ripples for reduced-motion snapshot
      if (isStatic && ripples.length === 0) {
        for (const u of [-0.62, -0.34, -0.12, 0.18, 0.44, 0.68]) {
          ripples.push({ tNorm: u, age: 0.18, maxAge: 0.52, strength: 0.85 });
        }
      }

      // Render canopy deflection micro-ripples hugging the parabolic arc
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        if (!isStatic) rp.age += dt;
        const p = rp.age / rp.maxAge;
        if (p >= 1) {
          ripples.splice(i, 1);
          continue;
        }
        const fade = (1 - p) * (1 - p) * rp.strength;
        const spanU = 0.015 + p * 0.075;
        const u0 = Math.max(-0.98, rp.tNorm - spanU);
        const u1 = Math.min(0.98, rp.tNorm + spanU);
        const cxR = canopy.xAt(rp.tNorm);
        const cyR = canopy.yAt(rp.tNorm);

        // Luminous impact bloom
        const bloom = ctx.createRadialGradient(cxR, cyR, 0, cxR, cyR, 14 + p * 18);
        bloom.addColorStop(0, rgba(cur.accentBright, 0.48 * fade));
        bloom.addColorStop(0.5, rgba(cur.accent, 0.18 * fade));
        bloom.addColorStop(1, rgba(cur.accent, 0));
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(cxR, cyR, 14 + p * 18, 0, Math.PI * 2);
        ctx.fill();

        // Ripple wave traveling along the canopy curve
        ctx.strokeStyle = rgba(cur.accentBright, 0.72 * fade);
        ctx.lineWidth = 1.6 * (1 - p * 0.5);
        ctx.beginPath();
        for (let s = 0; s <= 10; s++) {
          const uu = lerp(u0, u1, s / 10);
          const x = canopy.xAt(uu);
          const y = canopy.yAt(uu);
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Render deflected mist droplets glancing off the umbrella
      for (let i = splashes.length - 1; i >= 0; i--) {
        const sp = splashes[i];
        if (!isStatic) {
          sp.age += dt;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vy += 190 * dt; // subtle gravity
        }
        const p = sp.age / sp.maxAge;
        if (p >= 1) {
          splashes.splice(i, 1);
          continue;
        }
        ctx.fillStyle = rgba(cur.accentBright, (1 - p) * 0.72);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r * (1 - p * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }

      // ── 7. Fiber Payment-Channel Light Pulses Along the Canopy Arc ──────
      for (const pl of pulses) {
        if (!isStatic) {
          pl.u += pl.dir * pl.speed * cur.pulseSpeed * dt;
          if (pl.u > 1.08) pl.u = -1.08;
          if (pl.u < -1.08) pl.u = 1.08;
        }
        if (Math.abs(pl.u) > 1.02) continue;

        const edgeFade = Math.max(0, Math.min(1, (1.0 - Math.abs(pl.u)) * 5));
        const tailLenU = 0.16 * pl.size;
        const segments = 14;

        // Tapered comet tail hugging the canopy curve
        for (let s = 0; s < segments; s++) {
          const frac0 = s / segments;
          const frac1 = (s + 1) / segments;
          const ua = pl.u - pl.dir * tailLenU * frac0;
          const ub = pl.u - pl.dir * tailLenU * frac1;
          if (Math.abs(ua) > 1 || Math.abs(ub) > 1) continue;
          const segAlpha = (1 - frac0) * (1 - frac0) * 0.85 * edgeFade;
          ctx.strokeStyle = rgba(cur.accentBright, segAlpha);
          ctx.lineWidth = (2.6 - frac0 * 1.8) * pl.size;
          ctx.beginPath();
          ctx.moveTo(canopy.xAt(ua), canopy.yAt(ua));
          ctx.lineTo(canopy.xAt(ub), canopy.yAt(ub));
          ctx.stroke();
        }

        // Crisp glowing Fiber signal packet head
        const hx = canopy.xAt(pl.u);
        const hy = canopy.yAt(pl.u);
        const halo = ctx.createRadialGradient(hx, hy, 0, hx, hy, 18 * pl.size);
        halo.addColorStop(0, rgba(cur.accentBright, 0.95 * edgeFade));
        halo.addColorStop(0.35, rgba(cur.accent, 0.45 * edgeFade));
        halo.addColorStop(1, rgba(cur.accent, 0));
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(hx, hy, 18 * pl.size, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(255,255,255,${(0.96 * edgeFade).toFixed(4)})`;
        ctx.beginPath();
        ctx.arc(hx, hy, 2.3 * pl.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (!isStatic) {
        raf = requestAnimationFrame((ts) => drawFrame(ts, false));
      }
    };

    if (reduced) {
      drawFrame(performance.now(), true);
    } else {
      raf = requestAnimationFrame((ts) => drawFrame(ts, false));
    }

    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  return <canvas ref={canvasRef} className={"rb-sky-canvas " + className} aria-hidden />;
}
