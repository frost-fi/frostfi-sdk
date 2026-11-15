// The FrostFi mark: a six-armed ice crystal around a Sui-blue core.

export function FrostMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="frost-mark">
      <g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square">
        {[0, 60, 120].map((r) => (
          <g key={r} transform={`rotate(${r} 16 16)`}>
            <path d="M16 2.5v27" />
            <path d="M11.8 5.8 16 9.4l4.2-3.6M11.8 26.2l4.2-3.6 4.2 3.6" />
          </g>
        ))}
      </g>
      <path d="M16 12.6 18.95 14.3v3.4L16 19.4l-2.95-1.7v-3.4z" fill="#298dff" />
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
