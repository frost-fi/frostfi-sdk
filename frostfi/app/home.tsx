'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDailyStats, usePools, useStats } from '@yetiswap/react';
import { AreaChart } from '@/components/area-chart';
import { ArrowDown, ChevronRight } from '@/components/icons';
import { Snow } from '@/components/snow';
import { PairIcons } from '@/components/token-icon';
import { feePct, num, pct, usd } from '@/lib/format';

const ARM = 'M50 44V9M50 30l-8.5-8.5M50 30l8.5-8.5M50 19.5l-6-6M50 19.5l6-6';

function HeroFlake() {
  return (
    <svg className="hero-flake" viewBox="0 0 100 100" aria-hidden="true">
      <g fill="none" stroke="var(--ice)" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round">
        {[0, 60, 120, 180, 240, 300].map((r, i) => (
          <path key={r} d={ARM} pathLength={1} transform={`rotate(${r} 50 50)`} style={{ animationDelay: `${0.15 + i * 0.09}s` }} />
        ))}
        <path d="M50 42.5l6.5 3.75v7.5L50 57.5l-6.5-3.75v-7.5z" pathLength={1} style={{ animationDelay: '0.05s' }} />
        <circle cx="50" cy="50" r="46" pathLength={1} strokeOpacity="0.14" strokeDasharray="0.003 0.013" style={{ animation: 'none' }} />
      </g>
    </svg>
  );
}

function Stat({ label, value, loading }: { label: string; value: string; loading: boolean }) {
  return (
    <div className="hero-stat">
      <span className="label">{label}</span>
      <span className={`mono${loading ? ' skeleton' : ''}`}>{loading ? '$000,000' : value}</span>
    </div>
  );
}

export function Home() {
  const router = useRouter();
  const stats = useStats();
  const days = useDailyStats(30);
  const pools = usePools({ sort: 'tvl', limit: 6 });
  const s = stats.data;
  return (
    <main>
      <section className="hero">
        <Snow density={0.7} />
        <div className="hero-glow" />
        <HeroFlake />
        <div className="hero-inner">
          <span className="chip chip-ice hero-chip">
            <span className="dot" /> Live on Sui
          </span>
          <h1 className="hero-title display">
            Trade on
            <br />
            clear ice.
          </h1>
          <p className="hero-sub">
            Swap at the best on-chain price, provide concentrated liquidity and keep every position in view. Fees rise with
            volatility, so liquidity providers earn most when markets move.
          </p>
          <div className="hero-cta">
            <Link href="/swap" className="btn btn-ice" style={{ height: 50, padding: '0 22px', fontSize: 16, borderRadius: 14 }}>
              Open YetiSwap
            </Link>
            <Link href="/pools" className="btn" style={{ height: 50, padding: '0 22px', fontSize: 16, borderRadius: 14 }}>
              Explore pools
            </Link>
          </div>
          <div className="hero-stats">
            <Stat label="Value locked" value={usd(s?.tvl_usd)} loading={!s} />
            <Stat label="24h volume" value={usd(s?.volume_24h_usd)} loading={!s} />
            <Stat label="24h fees" value={usd(s?.fees_24h_usd)} loading={!s} />
            <Stat label="Trades today" value={s ? num(s.swaps_24h) : ''} loading={!s} />
          </div>
        </div>
        <a href="#markets" className="hero-scroll" aria-label="Scroll to markets">
          <ArrowDown size={16} />
        </a>
      </section>

      <section id="markets" className="page home-markets">
        <div className="card">
          <div className="card-head">
            <h2>Top pools</h2>
            <Link href="/pools" className="btn btn-ghost btn-sm">
              All pools <ChevronRight size={14} />
            </Link>
          </div>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Pool</th>
                  <th>TVL</th>
                  <th className="hide-sm">Volume 24h</th>
                  <th>APR</th>
                </tr>
              </thead>
              <tbody>
                {pools.isPending &&
                  Array.from({ length: 4 }, (_, i) => (
                    <tr key={i}>
                      <td><span className="skeleton">XXXX / XXXX 0.25%</span></td>
                      <td><span className="skeleton">$00,000</span></td>
                      <td className="hide-sm"><span className="skeleton">$0,000</span></td>
                      <td><span className="skeleton">00.0%</span></td>
                    </tr>
                  ))}
                {pools.data?.map((p) => (
                  <tr key={p.id} className="row-link" onClick={() => router.push(`/pools/${p.id}`)}>
                    <td>
                      <Link href={`/pools/${p.id}`} className="pool-cell" onClick={(e) => e.stopPropagation()}>
                        <PairIcons a={p.token_a} b={p.token_b} size={26} />
                        <span style={{ fontWeight: 600 }}>
                          {p.token_a.symbol} / {p.token_b.symbol}
                        </span>
                        <span className="chip">{feePct(p.fee_rate)}</span>
                      </Link>
                    </td>
                    <td className="mono">{usd(p.tvl_usd)}</td>
                    <td className="mono hide-sm">{usd(p.volume_24h_usd)}</td>
                    <td className="mono up">{pct(p.total_apr, 1)}</td>
                  </tr>
                ))}
                {pools.data?.length === 0 && (
                  <tr>
                    <td colSpan={4} className="dim" style={{ textAlign: 'center', padding: 32 }}>
                      No pools yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card card-pad home-chart">
          <AreaChart
            label="Daily volume"
            kind="bars"
            height={190}
            format={(v) => usd(v)}
            points={(days.data ?? []).map((d) => ({ t: d.day, v: d.volume_usd }))}
          />
          <div className="home-chart-split">
            <AreaChart
              label="TVL"
              height={90}
              format={(v) => usd(v)}
              points={(days.data ?? []).filter((d) => d.tvl_usd != null).map((d) => ({ t: d.day, v: d.tvl_usd! }))}
            />
          </div>
        </div>
      </section>

      <section className="page features">
        <Link href="/swap" className="feature feature-lofi">
          <div className="feature-art lofi-art">
            <div className="lofi-moon" />
            <svg viewBox="0 0 300 120" preserveAspectRatio="none" className="lofi-hills" aria-hidden="true">
              <path d="M0 120V70l40-28 34 20 46-40 52 38 30-18 50 34 48-22v66z" fill="#0c1628" />
              <path d="M0 120V92l60-22 50 18 70-26 60 22 60-14v50z" fill="#122038" />
            </svg>
            <span className="lofi-tag mono">♪ snowfall beats · 72 bpm</span>
          </div>
          <h3>YetiSwap</h3>
          <p>Swaps routed through the best pool or a two-hop path, with a slow, snowy room to do it in. Music optional.</p>
          <span className="feature-link">Start swapping <ChevronRight size={14} /></span>
        </Link>
        <Link href="/pools" className="feature">
          <div className="feature-art range-art" aria-hidden="true">
            {Array.from({ length: 28 }, (_, i) => {
              const d = Math.abs(i - 13.5);
              const h = Math.max(8, 92 - d * d * 0.9);
              const inside = i >= 8 && i <= 19;
              return <span key={i} style={{ height: `${h}%`, opacity: inside ? 0.95 : 0.28 }} />;
            })}
            <i style={{ left: '28%' }} />
            <i style={{ left: '71%' }} />
          </div>
          <h3>Concentrated liquidity</h3>
          <p>Put your capital where trades happen. Pick a range, or go full range and forget about it.</p>
          <span className="feature-link">Provide liquidity <ChevronRight size={14} /></span>
        </Link>
        <Link href="/portfolio" className="feature">
          <div className="feature-art fee-art" aria-hidden="true">
            <svg viewBox="0 0 300 120" preserveAspectRatio="none">
              <path d="M0 96 C40 94 60 90 80 92 S120 40 150 46 S190 92 220 88 S270 70 300 74" fill="none" stroke="var(--ice)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              <path d="M0 106 C60 104 90 100 120 98 S200 96 300 92" fill="none" stroke="var(--mute)" strokeWidth="1.5" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="mono fee-art-label">fee follows volatility</span>
          </div>
          <h3>Fees that move with the market</h3>
          <p>Pool fees rise when prices swing and settle back when they calm, within limits set on chain.</p>
          <span className="feature-link">See your positions <ChevronRight size={14} /></span>
        </Link>
      </section>
    </main>
  );
}
