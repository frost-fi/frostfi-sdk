'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { usePools, useStats } from '@yetiswap/react';
import { DepthVisual, PortfolioVisual, RouteVisual } from '@/components/home-visuals';
import { ArrowUpRight } from '@/components/icons';
import { CountUp, Reveal, ScrollWords, SplitWords, useScrollProgress } from '@/components/motion';
import { PairIcons } from '@/components/token-icon';
import { Warp } from '@/components/warp';
import { feePct, num, pct, usd } from '@/lib/format';

const STACK = [
  {
    n: '01',
    title: 'Swap',
    head: 'Best price. One signature.',
    body: 'YetiSwap checks every direct and two-hop route and fills your trade in a single transaction, with slippage protection on both sides.',
    href: '/swap',
    cta: 'Start swapping',
    Visual: RouteVisual,
  },
  {
    n: '02',
    title: 'Pools',
    head: 'Liquidity, exactly where it trades.',
    body: 'Concentrate your capital in a price range, or go full range. Fees rise with volatility, so LPs earn the most when the market moves.',
    href: '/pools',
    cta: 'Provide liquidity',
    Visual: DepthVisual,
  },
  {
    n: '03',
    title: 'Portfolio',
    head: 'Every position, live.',
    body: 'Value, range, unclaimed fees and rewards for every position, updated as the chain moves. Collect, add or close in a tap.',
    href: '/portfolio',
    cta: 'Open portfolio',
    Visual: PortfolioVisual,
  },
];

function Ticker() {
  const pools = usePools({ sort: 'tvl', limit: 12 });
  const items = pools.data ?? [];
  if (items.length === 0) return <div className="ticker" />;
  const row = (
    <div className="ticker-row">
      {Array.from({ length: Math.max(2, Math.ceil(10 / items.length)) }, () => items).flat().map((p, i) => (
        <Link key={i} href={`/pools/${p.id}`} className="ticker-item">
          <PairIcons a={p.token_a} b={p.token_b} size={20} />
          <b>{p.token_a.symbol}/{p.token_b.symbol}</b>
          <span className="mute">{feePct(p.fee_rate)}</span>
          <span>TVL {usd(p.tvl_usd)}</span>
          <span className="up">{pct(p.total_apr ?? p.fee_apr, 1)} APR</span>
        </Link>
      ))}
    </div>
  );
  return (
    <div className="ticker">
      <div className="ticker-track">
        {row}
        {row}
      </div>
    </div>
  );
}

function Stack() {
  const [ref, p] = useScrollProgress<HTMLElement>('sticky');
  const active = Math.min(STACK.length - 1, Math.floor(p * STACK.length * 0.999));
  return (
    <section ref={ref} className="stack" style={{ height: `${STACK.length * 90 + 40}vh` }}>
      <div className="stack-pin">
        <div className="wrap stack-grid">
          <div className="stack-copy">
            <span className="tag">The FrostFi stack</span>
            <h2 className="stack-title">Three tools. One cold, clean market.</h2>
            <ol className="stack-list">
              {STACK.map((s, i) => (
                <li key={s.n} className={i === active ? 'on' : undefined}>
                  <div className="stack-item-head">
                    <span className="mono">{s.n}</span>
                    <b>{s.title}</b>
                  </div>
                  <div className="stack-item-body">
                    <h3>{s.head}</h3>
                    <p>{s.body}</p>
                    <Link href={s.href} className="link-arrow">{s.cta} <ArrowUpRight size={15} /></Link>
                  </div>
                  <i className="stack-bar" style={{ transform: `scaleX(${i < active ? 1 : i === active ? (p * STACK.length) % 1 : 0})` }} />
                </li>
              ))}
            </ol>
          </div>
          <div className="stack-stage frame">
            {STACK.map((s, i) => (
              <div key={s.n} className={`stack-visual${i === active ? ' on' : ''}`}>
                <s.Visual />
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* Phones get a plain list instead of the pinned scroll. */}
      <div className="wrap stack-mobile">
        <span className="tag">The FrostFi stack</span>
        <h2 className="stack-title">Three tools. One cold, clean market.</h2>
        {STACK.map((s) => (
          <Reveal key={s.n} className="stack-m-item">
            <span className="mono mute">{s.n} · {s.title}</span>
            <h3>{s.head}</h3>
            <p>{s.body}</p>
            <div className="frame stack-m-visual"><s.Visual /></div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

export function Home() {
  const router = useRouter();
  const stats = useStats();
  const pools = usePools({ sort: 'tvl', limit: 6 });
  const s = stats.data;
  return (
    <main className="home">
      <section className="hero">
        <Warp />
        <div className="hero-vignette" />
        <div className="hero-inner">
          <h1>
            <SplitWords text="Trading at" delay={250} />
            <br />
            <SplitWords text="absolute zero" delay={450} className="frost-text" />
          </h1>
          <p className="hero-sub">The zero-friction exchange on Sui. Best-price routing, concentrated liquidity and sub-second finality, in one app.</p>
          <div className="hero-cta">
            <Link href="/swap" className="btn btn-sui btn-xl">Launch app</Link>
            <Link href="/pools" className="btn btn-white btn-xl">Explore pools</Link>
          </div>
        </div>
        <div className="hero-scroll mono" aria-hidden="true">Scroll</div>
      </section>

      <Ticker />

      <section className="manifesto">
        <div className="wrap">
          <Reveal><span className="tag tag-light">The exchange, rebuilt for Sui</span></Reveal>
          <ScrollWords
            className="manifesto-text"
            text="Every trade on FrostFi settles in one transaction, routed for the best price across every path. Liquidity sits exactly where the market trades, and fees move with volatility. No custody. No waiting. Just the market, frozen at its best price."
          />
        </div>
      </section>

      <Stack />

      <section className="numbers">
        <div className="wrap">
          <Reveal className="numbers-head">
            <span className="tag">Live on chain</span>
            <h2>The market, right now.</h2>
          </Reveal>
          <div className="numbers-grid">
            {[
              { label: 'Total value locked', v: s?.tvl_usd, f: (x: number) => usd(x) },
              { label: 'Volume, 24h', v: s?.volume_24h_usd, f: (x: number) => usd(x) },
              { label: 'Fees to LPs, 24h', v: s?.fees_24h_usd, f: (x: number) => usd(x) },
              { label: 'Trades, 24h', v: s?.swaps_24h, f: (x: number) => num(Math.round(x)) },
            ].map((x, i) => (
              <Reveal key={x.label} delay={i * 90} className="number">
                <i className="plus tl" /><i className="plus br" />
                <span className="number-v mono"><CountUp value={x.v} format={x.f} /></span>
                <span className="tag">{x.label}</span>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="markets">
        <div className="wrap">
          <Reveal className="section-head">
            <div>
              <span className="tag">Markets</span>
              <h2>Top pools</h2>
            </div>
            <Link href="/pools" className="btn btn-line">All pools <ArrowUpRight size={15} /></Link>
          </Reveal>
          <Reveal className="card">
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Pool</th>
                    <th>TVL</th>
                    <th className="hide-sm">Volume 24h</th>
                    <th className="hide-sm">Fees 24h</th>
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
                        <td className="hide-sm"><span className="skeleton">$0,000</span></td>
                        <td><span className="skeleton">00.0%</span></td>
                      </tr>
                    ))}
                  {pools.data?.map((p) => (
                    <tr key={p.id} className="row-link" onClick={() => router.push(`/pools/${p.id}`)}>
                      <td>
                        <Link href={`/pools/${p.id}`} className="pool-cell" onClick={(e) => e.stopPropagation()}>
                          <PairIcons a={p.token_a} b={p.token_b} size={28} />
                          <span className="pool-name">{p.token_a.symbol} / {p.token_b.symbol}</span>
                          <span className="chip">{feePct(p.fee_rate)}</span>
                        </Link>
                      </td>
                      <td className="mono">{usd(p.tvl_usd)}</td>
                      <td className="mono hide-sm">{usd(p.volume_24h_usd)}</td>
                      <td className="mono hide-sm">{usd(p.fees_24h_usd)}</td>
                      <td className="mono up">{pct(p.total_apr ?? p.fee_apr, 1)}</td>
                    </tr>
                  ))}
                  {pools.data?.length === 0 && (
                    <tr><td colSpan={5} className="dim" style={{ textAlign: 'center', padding: 32 }}>No pools yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="cta">
        <Warp density={0.55} speed={0.7} />
        <div className="hero-vignette" />
        <div className="cta-inner">
          <h2><SplitWords text="Stay frosty." /></h2>
          <p className="hero-sub">Connect a Sui wallet and trade in seconds. No sign-up. No deposits.</p>
          <div className="hero-cta">
            <Link href="/swap" className="btn btn-sui btn-xl">Launch app</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
