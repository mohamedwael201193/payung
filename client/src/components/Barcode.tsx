/** Code-128-looking barcode whose bar widths are derived from the payment hash bytes. */
export function Barcode({ seed, height = 44 }: { seed?: string; height?: number }) {
  const hex = (seed ?? "0000").replace(/^0x/, "").padEnd(64, "0");
  const bars: { x: number; w: number }[] = [];
  let x = 0;
  for (let i = 0; i < hex.length && x < 280; i++) {
    const n = parseInt(hex[i], 16);
    const w = 1 + (n & 3), gap = 1 + ((n >> 2) & 1) * 2;
    bars.push({ x, w }); x += w + gap;
  }
  return (
    <svg viewBox={"0 0 " + x + " " + height} preserveAspectRatio="none" className="pg-barcode" aria-hidden>
      {bars.map((b, i) => <rect key={i} x={b.x} y={0} width={b.w} height={height} fill="#0B0C0E" />)}
    </svg>
  );
}
