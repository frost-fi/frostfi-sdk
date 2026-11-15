'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { usePools, useStats } from '@yetiswap/react';
import { CrystalField, type FieldReading } from '@/components/crystal-field';
import { FrostGrowth } from '@/components/frost-growth';
import { DepthVisual, PortfolioVisual, RouteVisual, ThermoVisual } from '@/components/home-visuals';
import { ArrowUpRight } from '@/components/icons';
import { FreezeText, FreezeWords, Reveal, Roll, useScrollProgress } from '@/components/motion';
import { PairIcons } from '@/components/token-icon';
import { feePct, num, pct, usd } from '@/lib/format';

const STACK = [
  {
    n: '01',
    title: 'Concentrated liquidity',
    head: 'Freeze your capital where the price lives.',
    body: 'Choose a price range and your liquidity only works inside it. A smaller deposit earns like a much larger one. Prefer to set and forget? Go full range.',
    href: '/pools',
    cta: 'Pick a range',
    Visual: DepthVisual,
  },
  {
    n: '02',
    title: 'Dynamic fees',
    head: 'Fees that read the temperature.',
    body: 'Every pool tracks its own volatility. When the market is calm, fees cool to the base rate and trades stay cheap. When it heats up, fees rise, so LPs are paid for the risk they carry.',
    href: '/pools',
    cta: 'See live fees',
    Visual: ThermoVisual,
  },
  {
    n: '03',
    title: 'Smart routing',
    head: 'Every route. One signature.',
    body: 'YetiSwap prices your trade across direct and two-hop paths through every pool, then fills it in one atomic transaction with a guaranteed minimum out.',
    href: '/swap',
    cta: 'Swap on YetiSwap',
    Visual: RouteVisual,
  },
  {
    n: '04',
    title: 'Positions',
    head: 'Watch your liquidity earn.',
    body: 'Value, range status, unclaimed fees and rewards for every position, live from the chain. Collect, add or close in a single tap.',
    href: '/portfolio',
    cta: 'Open portfolio',
    Visual: PortfolioVisual,
  },
];

const PRINCIPLES = [
  { k: 'Deep where it matters', v: 'Liquidity piles up around the market price, so trades fill with less slippage than on a flat curve.' },
  { k: 'Paid for volatility', v: 'Dynamic fees rise with price swings and settle back down, so LPs earn the most when risk is highest.' },
  { k: 'Fully on-chain', v: 'Pools, positions and fees all live in Move on Sui. Every trade settles in one transaction, in under a second.' },
  { k: 'Self-custody', v: 'Positions are objects in your wallet. FrostFi never holds your funds, and you sign every action.' },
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
          <span className="mute">fee {feePct(p.fee_rate)}</span>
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

function Hero() {
  const [r, setR] = useState<FieldReading>();
  return (
    <section className="hero">
      <div className="hero-glow" />
      <CrystalField onReading={setR} />
      <div className="hero-inner">
        <span className="tag hero-tag">Dynamic-fee concentrated liquidity on Sui</span>
        <h1>
          <FreezeText text="Liquidity," delay={200} />
          <br />
          <FreezeText text="crystallized." delay={520} className="frost-text" />
        </h1>
        <p className="hero-sub">
          FrostFi is an AMM where liquidity freezes exactly where the price trades and fees rise when the market heats up. Deeper
          books for traders, more yield for LPs.
        </p>
        <div className="hero-cta">
          <Link href="/pools" className="btn btn-sui btn-xl">Provide liquidity</Link>
          <Link href="/swap" className="btn btn-white btn-xl">Swap</Link>
        </div>
      </div>
      <div className="hero-readout mono" aria-hidden="true">
        <div><span>SUI / USDC</span><b>{r ? r.price.toFixed(4) : '—'}</b></div>
        <div><span>Live fee</span><b style={{ color: r && r.heat > 0.45 ? 'var(--warn)' : 'var(--ice)' }}>{r ? `${(r.fee * 100).toFixed(2)}%` : '—'}</b></div>
        <div><span>LP range</span><b className={r?.inRange === false ? 'warn' : 'up'}>{r ? (r.inRange ? 'In range' : 'Rebalance') : '—'}</b></div>
      </div>
      <div className="hero-hint mono" aria-hidden="true">Move your cursor to move the price</div>
    </section>
  );
}

function Stack() {
  const [ref, p] = useScrollProgress<HTMLElement>('sticky');
  const active = Math.min(STACK.length - 1, Math.floor(p * STACK.length * 0.999));
  return (
    <section ref={ref} className="stack" style={{ height: `${STACK.length * 85 + 30}vh` }}>
      <div className="stack-pin">
        <div className="wrap stack-grid">
          <div className="stack-copy">
            <span className="tag">How FrostFi works</span>
            <h2 className="stack-title">An AMM that moves with the market.</h2>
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
                {Math.abs(i - active) <= 1 && <s.Visual />}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="wrap stack-mobile">
        <span className="tag">How FrostFi works</span>
        <h2 className="stack-title">An AMM that moves with the market.</h2>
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
      <Hero />
      <Ticker />

      <section className="manifesto">
        <div className="wrap">
          <Reveal><span className="tag">Why FrostFi</span></Reveal>
          <FreezeWords
            className="manifesto-text"
            text="Most AMMs spread liquidity across every price and charge the same fee in a storm as in a calm. FrostFi freezes capital where the market actually trades and lets fees follow volatility, so traders get deeper books and LPs get paid for the risk they take."
          />
          <div className="principles">
            {PRINCIPLES.map((x, i) => (
              <Reveal key={x.k} delay={i * 90} className="principle">
                <span className="principle-n mono">0{i + 1}</span>
                <h3>{x.k}</h3>
                <p>{x.v}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <Stack />

      <section className="numbers">
        <div className="wrap">
          <Reveal className="numbers-head">
            <span className="tag">Live on chain</span>
            <h2><FreezeText text="The market, right now." step={22} /></h2>
          </Reveal>
          <div className="numbers-grid">
            {[
              { label: 'Total value locked', v: s?.tvl_usd, f: (x: number) => usd(x) },
              { label: 'Volume, 24h', v: s?.volume_24h_usd, f: (x: number) => usd(x) },
              { label: 'Fees earned by LPs, 24h', v: s?.fees_24h_usd, f: (x: number) => usd(x) },
              { label: 'Trades, 24h', v: s?.swaps_24h, f: (x: number) => num(Math.round(x)) },
            ].map((x, i) => (
              <Reveal key={x.label} delay={i * 90} className="number">
                <i className="plus tl" /><i className="plus br" />
                <span className="number-v mono"><Roll value={x.v} format={x.f} /></span>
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
              <h2>Deepest pools</h2>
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
                          {p.dynamic_fee_enabled && <span className="chip chip-ice">Dynamic</span>}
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
        <FrostGrowth />
        <div className="cta-inner">
          <span className="tag">Start earning</span>
          <h2><FreezeText text="Put your liquidity on ice." step={24} /></h2>
          <p className="hero-sub">Open a position in a few clicks and earn from every trade inside your range. Fees climb when the market heats up.</p>
          <div className="hero-cta">
            <Link href="/pools" className="btn btn-sui btn-xl">Provide liquidity</Link>
            <Link href="/swap" className="btn btn-white btn-xl">Swap on YetiSwap</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
