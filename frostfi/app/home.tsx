'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDailyStats, usePools, useStats } from '@yetiswap/react';
import { AreaChart } from '@/components/area-chart';
import { ChevronRight, Layers, Paw, Shield } from '@/components/icons';
import { PairIcons } from '@/components/token-icon';
import { feePct, num, pct, usd } from '@/lib/format';

function Stat({ label, value, loading }: { label: string; value: string; loading: boolean }) {
  return (
    <div className="hero-stat">
      <span className={`mono${loading ? ' skeleton' : ''}`}>{loading ? '$000,000' : value}</span>
      <span className="label">{label}</span>
    </div>
  );
}

const FEATURES = [
  {
    href: '/swap',
    icon: Paw,
    title: 'Swap with YetiSwap',
    body: 'The router checks every direct and two-hop path and fills your trade in a single transaction, with slippage protection on both sides.',
    cta: 'Swap',
  },
  {
    href: '/pools',
    icon: Layers,
    title: 'Concentrated liquidity',
    body: 'Put capital where trades happen. Choose a range or go full range. Dynamic fees rise with volatility, so LPs earn more when markets move.',
    cta: 'Explore pools',
  },
  {
    href: '/portfolio',
    icon: Shield,
    title: 'Self-custody, always',
    body: 'Every position, fee and reward in one view. Your wallet signs every transaction and FrostFi never holds your funds.',
    cta: 'Open portfolio',
  },
];

export function Home() {
  const router = useRouter();
  const stats = useStats();
  const days = useDailyStats(30);
  const pools = usePools({ sort: 'tvl', limit: 6 });
  const s = stats.data;
  return (
    <main className="home">
      <section className="hero">
        <div className="aurora" aria-hidden="true" />
        <div className="hero-grid" aria-hidden="true" />
        <div className="hero-inner">
          <span className="hero-chip">
            <span className="dot" /> Live on Sui
          </span>
          <h1>
            Trade on <span className="frost-text">ice-cold</span>
            <br />
            liquidity.
          </h1>
          <p>Swap at the best on-chain price, earn fees from concentrated liquidity, and track every position in one place.</p>
          <div className="hero-cta">
            <Link href="/swap" className="btn btn-ice btn-xl">Launch app <ChevronRight size={18} /></Link>
            <Link href="/pools" className="btn btn-xl">Explore pools</Link>
          </div>
        </div>
        <div className="hero-stats">
          <Stat label="Total value locked" value={usd(s?.tvl_usd)} loading={!s} />
          <Stat label="24h volume" value={usd(s?.volume_24h_usd)} loading={!s} />
          <Stat label="24h fees" value={usd(s?.fees_24h_usd)} loading={!s} />
          <Stat label="24h trades" value={s ? num(s.swaps_24h) : ''} loading={!s} />
        </div>
      </section>

      <section className="page home-markets">
        <div className="section-head">
          <div>
            <h2>Top pools</h2>
            <p className="dim">The deepest markets on FrostFi right now.</p>
          </div>
          <Link href="/pools" className="btn btn-sm">
            All pools <ChevronRight size={14} />
          </Link>
        </div>
        <div className="home-grid">
          <div className="card">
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
                    Array.from({ length: 5 }, (_, i) => (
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
                          <PairIcons a={p.token_a} b={p.token_b} size={28} />
                          <span className="pool-name">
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
              label="Volume"
              kind="bars"
              height={170}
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
        </div>
      </section>

      <section className="page features">
        {FEATURES.map((f) => (
          <Link key={f.href} href={f.href} className="feature card">
            <span className="feature-icon"><f.icon size={20} /></span>
            <h3>{f.title}</h3>
            <p>{f.body}</p>
            <span className="feature-link">
              {f.cta} <ChevronRight size={15} />
            </span>
          </Link>
        ))}
      </section>

      <section className="page outro-wrap">
        <div className="outro">
          <div className="aurora" aria-hidden="true" />
          <h2>Start trading in seconds.</h2>
          <p className="dim">Connect a Sui wallet and swap. No sign-up, no deposits.</p>
          <Link href="/swap" className="btn btn-ice btn-xl">Launch app <ChevronRight size={18} /></Link>
        </div>
      </section>
    </main>
  );
}
