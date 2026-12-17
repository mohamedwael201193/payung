/** Payung mark: an umbrella canopy drawn as a hold-invoice arc, with a hashlock hook for a handle. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="Payung">
      <rect x="0.5" y="0.5" width="31" height="31" rx="8" fill="#0B0C0E" />
      <path d="M5 16.5a11 11 0 0 1 22 0" fill="none" stroke="#F9F8F5" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M5 16.5c1.8-1.6 3.7-1.6 5.5 0 1.8-1.6 3.7-1.6 5.5 0 1.8-1.6 3.7-1.6 5.5 0 1.8-1.6 3.7-1.6 5.5 0" fill="none" stroke="#F9F8F5" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M16 16.5v7.2a2.3 2.3 0 0 1-4.6 0" fill="none" stroke="#3B82F6" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="16" cy="5" r="1.2" fill="#F9F8F5" />
    </svg>
  );
}
