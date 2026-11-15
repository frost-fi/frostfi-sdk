'use client';

import { useId, useMemo, useState } from 'react';

export interface Point { t: number; v: number }

/** A small area or bar chart with a hover readout. For overviews: no axes, just the shape and the value under the cursor. */
export function AreaChart({
  points, height = 160, format, kind = 'area', color = 'var(--ice)', label,
}: { points: Point[]; height?: number; format: (v: number) => string; kind?: 'area' | 'bars'; color?: string; label?: string }) {
  const id = useId().replace(/:/g, '');
  const [hover, setHover] = useState<number>();
  const W = 600;
  const H = height;
  const { path, line, max } = useMemo(() => {
    const max = (Math.max(...points.map((p) => p.v), 0) || 1) * (points.length < 2 ? 2 : 1);
    // One point draws as a flat line across, not a spike.
    const pts = points.length === 1 ? [points[0], points[0]] : points;
    const x = (i: number) => (i / (pts.length - 1)) * W;
    const y = (v: number) => H - 6 - (v / max) * (H - 18);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
    return { line, path: `${line}L${W},${H}L0,${H}Z`, max };
  }, [points, H]);
  const shown = hover != null ? points[hover] : points[points.length - 1];
  if (points.length === 0) return <div className="chart-empty" style={{ height }}>No data yet</div>;
  const barW = Math.min(W / points.length, 36);
  const barX0 = W - barW * points.length;
  return (
    <div className="mini-chart">
      <div className="mini-chart-read">
        {label && <span className="label">{label}</span>}
        <span className="mono" style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em' }}>{shown ? format(shown.v) : '—'}</span>
        <span className="mute mono" style={{ fontSize: 12 }}>
          {shown ? new Date(shown.t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        width="100%"
        height={H}
        onMouseLeave={() => setHover(undefined)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const f = (e.clientX - r.left) / r.width;
          const i = kind === 'bars' ? Math.floor(((f * W - barX0) / barW)) : Math.round(f * (points.length - 1));
          setHover(Math.max(0, Math.min(points.length - 1, i)));
        }}
        style={{ display: 'block', overflow: 'visible' }}
      >
        <defs>
          <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.32" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {kind === 'area' ? (
          <>
            <path d={path} fill={`url(#g${id})`} />
            <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
            {hover != null && (
              <line x1={(hover / Math.max(1, points.length - 1)) * W} x2={(hover / Math.max(1, points.length - 1)) * W} y1="0" y2={H} stroke="var(--line-3)" vectorEffect="non-scaling-stroke" strokeDasharray="3 3" />
            )}
          </>
        ) : (
          points.map((p, i) => {
            const h = Math.max(2, (p.v / max) * (H - 18));
            return <rect key={p.t} x={barX0 + i * barW + barW * 0.14} width={barW * 0.72} y={H - h} height={h} rx={Math.min(3, barW * 0.2)} fill={color} opacity={hover == null || hover === i ? 0.85 : 0.3} />;
          })
        )}
      </svg>
    </div>
  );
}
