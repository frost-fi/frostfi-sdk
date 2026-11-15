'use client';

import { useEffect, useState } from 'react';
import { Paw } from './icons';

function useTicker(start: number, step: number, ms = 900) {
  const [v, setV] = useState(start);
  useEffect(() => {
    const id = setInterval(() => setV((x) => x + step * (0.4 + Math.random())), ms);
    return () => clearInterval(id);
  }, [step, ms]);
  return v;
}

/** 01: the router fanning a trade across paths, with the quote ticking. */
export function RouteVisual() {
  const out = useTicker(3412.55, 0.37, 700);
  return (
    <div className="viz viz-route">
      <svg viewBox="0 0 520 300" className="viz-svg">
        <defs>
          <linearGradient id="rv-line" x1="0" x2="1">
            <stop offset="0" stopColor="#2a8bff" stopOpacity="0.2" />
            <stop offset="0.5" stopColor="#9fd0ff" />
            <stop offset="1" stopColor="#2a8bff" stopOpacity="0.2" />
          </linearGradient>
        </defs>
        <path className="rv-path" d="M70 150 C 170 150, 170 70, 260 70 S 350 150, 450 150" />
        <path className="rv-path" d="M70 150 L 450 150" />
        <path className="rv-path" d="M70 150 C 170 150, 170 230, 260 230 S 350 150, 450 150" />
        <path className="rv-flow" d="M70 150 C 170 150, 170 70, 260 70 S 350 150, 450 150" />
        <path className="rv-flow f2" d="M70 150 L 450 150" />
        <path className="rv-flow f3" d="M70 150 C 170 150, 170 230, 260 230 S 350 150, 450 150" />
        {[
          { x: 70, y: 150, t: 'SUI', big: true },
          { x: 260, y: 70, t: 'DEEP' },
          { x: 260, y: 230, t: 'WAL' },
          { x: 450, y: 150, t: 'USDC', big: true },
        ].map((n) => (
          <g key={n.t} transform={`translate(${n.x} ${n.y})`}>
            <rect x={n.big ? -34 : -28} y={-15} width={n.big ? 68 : 56} height={30} className={n.big ? 'rv-node big' : 'rv-node'} />
            <text textAnchor="middle" dy="5">{n.t}</text>
          </g>
        ))}
      </svg>
      <div className="viz-quote">
        <div><span className="tag">You pay</span><b className="mono">1,000.00 SUI</b></div>
        <div><span className="tag">You receive</span><b className="mono">{out.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC</b></div>
        <div className="viz-quote-foot"><Paw size={12} /> YetiSwap picked the best of 3 routes</div>
      </div>
    </div>
  );
}

const BARS = Array.from({ length: 44 }, (_, i) => {
  const x = (i - 22) / 7;
  return Math.round((Math.exp(-x * x) * 0.85 + 0.08 + Math.sin(i * 1.7) * 0.04) * 1000) / 10;
});

/** 02: liquidity bunched around the price, with a range that breathes. */
export function DepthVisual() {
  return (
    <div className="viz viz-depth">
      <div className="viz-depth-head">
        <span className="tag">Liquidity · SUI / USDC</span>
        <span className="chip chip-up"><span className="dot" /> In range</span>
      </div>
      <div className="depth-bars">
        {BARS.map((v, i) => (
          <span key={i} className={i >= 15 && i <= 28 ? 'on' : undefined} style={{ height: `${v}%`, animationDelay: `${(i % 11) * 120}ms` }} />
        ))}
        <i className="depth-range" />
        <i className="depth-now" />
      </div>
      <div className="viz-depth-foot">
        <div><span className="tag">Min</span><b className="mono">3.21</b></div>
        <div><span className="tag">Fee now</span><b className="mono up">0.31%</b></div>
        <div><span className="tag">Max</span><b className="mono">3.64</b></div>
      </div>
    </div>
  );
}

/** 03: positions earning while you watch. */
export function PortfolioVisual() {
  const fees = useTicker(184.21, 0.07, 600);
  const value = useTicker(24810.4, 1.9, 1100);
  return (
    <div className="viz viz-port">
      <div className="viz-port-top">
        <span className="tag">Net worth</span>
        <b className="mono">${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
      </div>
      {[
        { pair: 'SUI / USDC', fee: '0.25%', range: 'In range', val: '$18,402.10' },
        { pair: 'DEEP / SUI', fee: '1%', range: 'In range', val: '$6,408.30' },
      ].map((p, i) => (
        <div key={p.pair} className="viz-pos" style={{ animationDelay: `${i * 140}ms` }}>
          <div>
            <b>{p.pair}</b> <span className="chip">{p.fee}</span>
          </div>
          <span className="chip chip-up"><span className="dot" /> {p.range}</span>
          <span className="mono">{p.val}</span>
        </div>
      ))}
      <div className="viz-port-fees">
        <span className="tag">Unclaimed fees</span>
        <b className="mono up">+${fees.toFixed(2)}</b>
        <span className="viz-btn">Collect</span>
      </div>
    </div>
  );
}
