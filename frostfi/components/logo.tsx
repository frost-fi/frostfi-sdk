// The FrostFi mark: a six-armed ice crystal on a frosted tile.

export function FrostMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="frost-mark">
      <defs>
        <linearGradient id="fm-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c8f4ff" />
          <stop offset="0.55" stopColor="#7cc8ff" />
          <stop offset="1" stopColor="#4a7dff" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#fm-tile)" />
      <g fill="none" stroke="#06101f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {[0, 60, 120].map((r) => (
          <g key={r} transform={`rotate(${r} 16 16)`}>
            <path d="M16 6.5v19" />
            <path d="M13.2 8.6 16 10.6l2.8-2M13.2 23.4l2.8-2 2.8 2" />
          </g>
        ))}
      </g>
    </svg>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="brand">
      <FrostMark size={size} />
      <span className="brand-name">FrostFi</span>
    </span>
  );
}
