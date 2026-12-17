export function SeamlessArt({
  src,
  alt,
  caption,
  coord,
  size = "md",
  className = "",
}: {
  src: string;
  alt: string;
  caption?: string;
  coord?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <figure className={"hl-art hl-art--" + size + " " + className}>
      <svg className="hl-art__frame" viewBox="0 0 320 260" fill="none" aria-hidden>
        {/* Corner hairline crosshairs */}
        <path d="M12 20V8H24M296 8H308V20M12 240V252H24M296 252H308V240" className="hl-stroke-muted" />
        {/* Calibrated architectural orbital rings */}
        <circle cx="160" cy="130" r="106" className="hl-stroke-dashed" />
        <circle cx="160" cy="130" r="82" className="hl-stroke-faint" />
        {/* Precision tick marks around top arc */}
        <path d="M160 18V26M110 31L114 38M210 31L206 38M68 68L75 73M252 68L245 73" className="hl-stroke-accent" />
        {/* Subtle animated orbital beacon dot */}
        <circle cx="160" cy="24" r="3" className="hl-dot-accent" />
      </svg>
      <img src={src} alt={alt} loading="eager" decoding="async" className="hl-art__img" />
      {(caption || coord) && (
        <figcaption className="hl-art__cap">
          {coord && <span className="mono">{coord}</span>}
          {caption && <span>{caption}</span>}
        </figcaption>
      )}
    </figure>
  );
}
