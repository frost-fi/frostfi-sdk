'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDailyStats, usePools, useStats } from '@yetiswap/react';
import { AreaChart } from '@/components/area-chart';
import { ChevronRight } from '@/components/icons';
import { Snow } from '@/components/snow';
import { PairIcons } from '@/components/token-icon';
import { feePct, num, pct, usd } from '@/lib/format';

function Stat({ label, value, loading }: { label: string; value: string; loading: boolean }) {
  return (
    <div className="hero-stat">
      <span className="label">{label}</span>
      <span className={`mono${loading ? ' skeleton' : ''}`}>{loading ? '$000,000' : value}</span>
    </div>
  );
}

const BAND = ['Swap', 'Pool', 'Earn', 'Stay lofi'];

function Band() {
  const row = (
    <span>
      {Array.from({ length: 4 }, () => BAND).flat().map((w, i) => (
        <span key={i}>
          {w}
          <img src="/brand/lofi-head.webp" alt="" width={34} height={34} />
        </span>
      ))}
    </span>
  );
  return (
    <div className="band" aria-hidden="true">
      <div className="band-track">
        {row}
        {row}
      </div>
    </div>
  );
}

const FEATURES = [
  {
    href: '/swap',
    art: '/brand/yeti-meditate.webp',
    pos: 'center 38%',
    title: 'YetiSwap',
    body: 'The best price across direct and two-hop routes, in one transaction. Put YetiFM on while you trade.',
    cta: 'Start swapping',
  },
  {
    href: '/pools',
    art: '/brand/yeti-penthouse.webp',
    pos: 'center 30%',
    title: 'Pools',
    body: 'Put liquidity where the trades happen. Pick a range, or go full range and forget about it. Fees rise when markets move.',
    cta: 'Provide liquidity',
  },
  {
    href: '/portfolio',
    art: '/brand/yeti-phone.webp',
    pos: 'center 20%',
    title: 'Portfolio',
    body: 'Every position, fee and reward in one place. Collect, add or close in a tap.',
    cta: 'See your positions',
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
        <img className="hero-bg" src="/brand/sky.webp" alt="" />
        <h1 className="hero-word inked">FrostFi</h1>
        <img className="hero-yeti" src="/brand/yeti-flag.webp" alt="Lofi the Yeti planting a Sui flag on the ice" />
        <Snow density={0.5} wind={0.2} />
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="chip chip-ice">
              <span className="dot" /> Live on Sui
            </span>
            <p>
              The yeti&apos;s DEX on Sui. Swap at the best on-chain price, put liquidity to work in a range, and keep every
              position in view.
            </p>
            <div className="hero-cta">
              <Link href="/swap" className="btn btn-ice">Open YetiSwap</Link>
              <Link href="/pools" className="btn">Explore pools</Link>
            </div>
          </div>
          <div className="hero-stats">
            <Stat label="Value locked" value={usd(s?.tvl_usd)} loading={!s} />
            <Stat label="24h volume" value={usd(s?.volume_24h_usd)} loading={!s} />
            <Stat label="24h fees" value={usd(s?.fees_24h_usd)} loading={!s} />
            <Stat label="Trades today" value={s ? num(s.swaps_24h) : ''} loading={!s} />
          </div>
        </div>
      </section>

      <Band />

      <section id="markets" className="page home-markets">
        <div className="section-head">
          <h2 className="inked">Markets</h2>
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
                          <PairIcons a={p.token_a} b={p.token_b} size={30} />
                          <span style={{ fontWeight: 800 }}>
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
              height={180}
              format={(v) => usd(v)}
              points={(days.data ?? []).map((d) => ({ t: d.day, v: d.volume_usd }))}
            />
            <div className="home-chart-split">
              <AreaChart
                label="TVL"
                height={86}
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
            <div className="feature-art">
              <img src={f.art} alt="" style={{ objectPosition: f.pos }} loading="lazy" />
            </div>
            <h3 className="display">{f.title}</h3>
            <p>{f.body}</p>
            <span className="feature-link">
              {f.cta} <ChevronRight size={15} />
            </span>
          </Link>
        ))}
      </section>

      <section className="outro">
        <img src="/brand/yeti-brave.webp" alt="" loading="lazy" />
        <div className="outro-copy">
          <h2 className="inked">Stay lofi.</h2>
          <Link href="/swap" className="btn btn-ice btn-big">Open YetiSwap</Link>
        </div>
      </section>
    </main>
  );
}
