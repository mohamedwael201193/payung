// Thermal paper-feed sound made from filtered noise. Muted by default.
let ctx: AudioContext | null = null;
export function paperFeed(ms = 1300) {
  try {
    ctx ??= new AudioContext();
    const len = Math.floor(ctx.sampleRate * (ms / 1000));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const step = Math.floor(i / (ctx.sampleRate * 0.018)) % 2; // stepper-motor ticks
      d[i] = (Math.random() * 2 - 1) * (step ? 0.5 : 0.18) * Math.min(1, (len - i) / 2000);
    }
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 0.9;
    const g = ctx.createGain(); g.gain.value = 0.16;
    src.connect(bp).connect(g).connect(ctx.destination); src.start();
  } catch { /* audio unavailable */ }
}
export function tear() {
  try {
    ctx ??= new AudioContext();
    const len = Math.floor(ctx.sampleRate * 0.22);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) * 0.6;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1800;
    const g = ctx.createGain(); g.gain.value = 0.2;
    src.connect(hp).connect(g).connect(ctx.destination); src.start();
  } catch { /* audio unavailable */ }
}
