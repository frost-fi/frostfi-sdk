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

/** 02: dynamic fees. Volatility is heat: the thermometer rises with it and the fee follows. */
export function ThermoVisual() {
  const [pts, setPts] = useState<number[]>(() => Array.from({ length: 60 }, (_, i) => 50 + Math.sin(i / 5) * 4));
  const [heat, setHeat] = useState(0.1);
  useEffect(() => {
    let t = 0;
    const id = setInterval(() => {
      t += 1;
      // Calm for a while, then a storm, then calm again.
      const h = Math.max(0.05, Math.sin(t / 22) ** 8);
      setHeat((x) => x + (h - x) * 0.2);
      setPts((p) => {
        const last = p[p.length - 1];
        const next = Math.max(10, Math.min(90, last + (Math.random() - 0.5) * (2 + h * 26) + (50 - last) * 0.05));
        return [...p.slice(1), next];
      });
    }, 110);
    return () => clearInterval(id);
  }, []);
  const fee = 0.05 + heat * 0.95;
  const path = pts.map((v, i) => `${i ? 'L' : 'M'}${(i / (pts.length - 1)) * 300},${v}`).join('');
  return (
    <div className="viz viz-thermo">
      <div className="thermo">
        <div className="thermo-tube"><i style={{ height: `${12 + heat * 86}%` }} /></div>
        <span className="thermo-bulb" style={{ boxShadow: `0 0 ${10 + heat * 30}px rgba(255, ${180 - heat * 90}, ${120 - heat * 60}, ${0.3 + heat * 0.5})` }} />
      </div>
      <div className="thermo-body">
        <div className="viz-depth-head">
          <span className="tag">Volatility · SUI / USDC</span>
          <span className={`chip ${heat > 0.45 ? 'chip-warn' : 'chip-ice'}`}><span className="dot" /> {heat > 0.45 ? 'Market heating up' : 'Calm market'}</span>
        </div>
        <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="thermo-line">
          <path d={path} style={{ stroke: `rgb(${143 + heat * 112}, ${208 - heat * 40}, ${255 - heat * 150})` }} />
        </svg>
        <div className="viz-depth-foot">
          <div><span className="tag">Base fee</span><b className="mono">0.05%</b></div>
          <div><span className="tag">Live fee</span><b className="mono" style={{ color: heat > 0.45 ? 'var(--warn)' : 'var(--ice)' }}>{fee.toFixed(2)}%</b></div>
          <div><span className="tag">To LPs</span><b className="mono up">{heat > 0.45 ? 'Higher' : 'Steady'}</b></div>
        </div>
      </div>
    </div>
  );
}
