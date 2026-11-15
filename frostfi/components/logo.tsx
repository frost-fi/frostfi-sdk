// The FrostFi mark: a six-armed snowflake, each arm with two pairs of branches around a small hexagonal core.

const ARM = 'M50 44V9M50 30l-8.5-8.5M50 30l8.5-8.5M50 19.5l-6-6M50 19.5l6-6';

export function Snowflake({ size = 28, stroke = 6.5, className, color = 'var(--ice)' }: { size?: number; stroke?: number; className?: string; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden="true">
      <g fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
        {[0, 60, 120, 180, 240, 300].map((r) => (
          <path key={r} d={ARM} transform={`rotate(${r} 50 50)`} />
        ))}
        <path d="M50 42.5l6.5 3.75v7.5L50 57.5l-6.5-3.75v-7.5z" />
      </g>
    </svg>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="brand">
      <Snowflake size={size} />
      <span>FrostFi</span>
    </span>
  );
}
