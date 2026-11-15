'use client';

import { useDepth, useFeeHistory, usePool, usePoolHistory, usePoolSwaps, usePositions } from '@yetiswap/react';
import { AreaChart } from '@/components/area-chart';
import { useDemoPositions } from '@/lib/chain';
import type { ApiPool } from '@yetiswap/sdk';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AddLiquidity } from '@/components/add-liquidity';
import { ChevronRight, Copy, External } from '@/components/icons';
import { PriceChart } from '@/components/price-chart';
import { PairIcons } from '@/components/token-icon';
import { useToast } from '@/components/toast';
import { objectUrl, txUrl } from '@/lib/env';
import { ago, amount, feePct, num, pct, poolPrice, short, tickPrice, usd } from '@/lib/format';

function Reserves({ pool }: { pool: ApiPool }) {
  const a = Number(pool.reserve_a) / 10 ** (pool.token_a.decimals ?? 0);
  const b = Number(pool.reserve_b) / 10 ** (pool.token_b.decimals ?? 0);
  const va = pool.token_a.price_usd != null ? a * pool.token_a.price_usd : undefined;
  const vb = pool.token_b.price_usd != null ? b * pool.token_b.price_usd : undefined;
  const share = va != null && vb != null && va + vb > 0 ? (va / (va + vb)) * 100 : 50;
  return (
    <div className="reserves">
      <div className="reserve-bar">
        <span style={{ width: `${share}%` }} />
        <span style={{ width: `${100 - share}%` }} />
      </div>
      {[
        { t: pool.token_a, n: a, v: va, c: 'var(--ice)' },
        { t: pool.token_b, n: b, v: vb, c: '#7b6cff' },
      ].map(({ t, n, v, c }) => (
        <div key={t.coin_type} className="reserve-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <i style={{ width: 8, height: 8, borderRadius: 2, background: c, display: 'inline-block' }} />
            {t.symbol}
          </span>
          <span className="mono">
            {num(n, 7)} <span className="mute">{usd(v)}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function Distribution({ pool }: { pool: ApiPool }) {
  const depth = useDepth(pool.id);
  const [hover, setHover] = useState<number>();
  const bars = useMemo(() => {
    const d = depth.data;
    if (!d || d.ticks.length === 0) return undefined;
    const ticks = [...d.ticks].sort((x, y) => x.tick - y.tick);
    const values = ticks.map((t) => Number(t.liquidity));
    const max = Math.max(...values) || 1;
    const active = ticks.findIndex((t, i) => t.tick <= d.current_tick && (ticks[i + 1]?.tick ?? Infinity) > d.current_tick);
    return { ticks, values, max, active };
  }, [depth.data]);
  if (!bars) return <div className="chart-empty" style={{ height: 260 }}>{depth.isPending ? 'Loading…' : 'No liquidity data'}</div>;
  const h = hover ?? bars.active;
  const tick = bars.ticks[h];
  const side = h < bars.active ? pool.token_b.symbol : h > bars.active ? pool.token_a.symbol : `${pool.token_a.symbol} + ${pool.token_b.symbol}`;
  return (
    <div className="dist">
      <div className="dist-read">
        <div><span className="label">Price</span><b className="mono">{tick ? num(tick.price, 6) : '—'}</b></div>
        <div><span className="label">Liquidity</span><b className="mono">{tick ? `${num((bars.values[h] / bars.max) * 100, 3)}%` : '—'}</b></div>
        <div><span className="label">Holds</span><b>{side}</b></div>
      </div>
      <div className="dist-bars" onMouseLeave={() => setHover(undefined)}>
        {bars.values.map((v, i) => (
          <span
            key={i}
            onMouseEnter={() => setHover(i)}
            className={`${i < bars.active ? 'b' : i > bars.active ? 'a' : 'now'}${i === hover ? ' hover' : ''}`}
            style={{ height: `${Math.max(2, (v / bars.max) * 100)}%` }}
          />
        ))}
      </div>
      <div className="dist-axis mono mute">
        <span>{num(bars.ticks[0].price, 5)}</span>
        <span className="dist-legend"><i className="b" /> {pool.token_b.symbol} <i className="a" /> {pool.token_a.symbol}</span>
        <span>{num(bars.ticks[bars.ticks.length - 1].price, 5)}</span>
      </div>
    </div>
  );
}

function Analytics({ pool }: { pool: ApiPool }) {
  const history = usePoolHistory(pool.id, 30);
  const days = history.data ?? [];
  return (
    <div className="analytics">
      <AreaChart label="Volume" kind="bars" height={150} format={(v) => usd(v)} points={days.map((d) => ({ t: d.day, v: d.volume_usd }))} />
      <AreaChart label="Fees to LPs" kind="bars" height={110} color="#34d399" format={(v) => usd(v)} points={days.map((d) => ({ t: d.day, v: d.fees_usd }))} />
      <AreaChart label="TVL" height={110} format={(v) => usd(v)} points={days.filter((d) => d.tvl_usd != null).map((d) => ({ t: d.day, v: d.tvl_usd! }))} />
    </div>
  );
}

function MyPositions({ pool }: { pool: ApiPool }) {
  const positions = usePositions({ limit: 200 });
  const mine = useDemoPositions();
  const list = [...mine, ...(positions.data ?? [])].filter((p) => p.pool_id === pool.id && p.status !== 'closed');
  const dA = pool.token_a.decimals, dB = pool.token_b.decimals;
  if (list.length === 0) return <div className="empty" style={{ padding: '36px 20px' }}><h3>No positions in this pool</h3><p>Use the panel to open one. Each bin becomes its own position.</p></div>;
  return (
    <div className="table-scroll">
      <table className="table">
        <thead><tr><th>Range</th><th>Status</th><th className="hide-sm">Holding</th><th>Value</th></tr></thead>
        <tbody>
          {list.map((p) => (
            <tr key={p.id}>
              <td className="mono">{num(tickPrice(p.tick_lower, dA, dB), 5)} – {num(tickPrice(p.tick_upper, dA, dB), 5)}</td>
              <td>{p.in_range ? <span className="chip chip-up"><span className="dot" /> In range</span> : <span className="chip chip-down"><span className="dot" /> Out of range</span>}</td>
              <td className="mono hide-sm">{amount(p.amount_a, dA, 5)} {pool.token_a.symbol} · {amount(p.amount_b, dB, 5)} {pool.token_b.symbol}</td>
              <td className="mono">{usd(p.value_usd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Trades({ pool }: { pool: ApiPool }) {
  const swaps = usePoolSwaps(pool.id, { limit: 12 });
  return (
    <div className="table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th>Side</th>
            <th>Sold</th>
            <th>Bought</th>
            <th className="hide-sm">Value</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody>
          {swaps.data?.map((s) => {
            const [inT, outT] = s.atob ? [pool.token_a, pool.token_b] : [pool.token_b, pool.token_a];
            const href = txUrl(s.digest);
            return (
              <tr key={`${s.digest}-${s.event_seq}`}>
                <td>
                  <span className={`chip ${s.atob ? 'chip-down' : 'chip-up'}`}>{s.atob ? `Sell ${pool.token_a.symbol}` : `Buy ${pool.token_a.symbol}`}</span>
                </td>
                <td className="mono">{amount(s.amount_in, inT.decimals, 5)} <span className="mute">{inT.symbol}</span></td>
                <td className="mono">{amount(s.amount_out, outT.decimals, 5)} <span className="mute">{outT.symbol}</span></td>
                <td className="mono hide-sm">{usd(s.volume_usd)}</td>
                <td className="mono mute">
                  {href ? <a href={href} target="_blank" rel="noreferrer">{ago(s.timestamp_ms)}</a> : ago(s.timestamp_ms)}
                </td>
              </tr>
            );
          })}
          {swaps.data?.length === 0 && (
            <tr><td colSpan={5} className="dim" style={{ textAlign: 'center', padding: 28 }}>No trades yet.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function FeeHistory({ pool }: { pool: ApiPool }) {
  const history = useFeeHistory(pool.id, { limit: 8 });
  if (!pool.dynamic_fee_enabled) return null;
  return (
    <div>
      <div style={{ padding: '14px 20px 16px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13.5 }}>
        {(history.data ?? []).map((h) => (
          <div key={h.created_at} className="detail-row">
            <span className="mono">
              {feePct(h.fee_before)} <span className="mute">→</span> <span className={h.fee_after > h.fee_before ? 'down' : 'up'}>{feePct(h.fee_after)}</span>
            </span>
            <span className="mono mute">{ago(h.created_at)}</span>
          </div>
        ))}
        {history.data?.length === 0 && <span className="dim">No changes yet. The fee sits at its base until the market moves.</span>}
      </div>
    </div>
  );
}

export function PoolView({ id }: { id: string }) {
  const pool = usePool(id);
  const { push } = useToast();
  const [tab, setTab] = useState<'trades' | 'positions' | 'fees'>('trades');
  const [view, setView] = useState<'liquidity' | 'price' | 'analytics'>('liquidity');
  const p = pool.data;
  if (pool.isError) {
    return (
      <main className="page">
        <div className="empty card">
          <h3>Pool not found</h3>
          <p>There is no pool at {short(id, 10, 6)}.</p>
          <Link href="/pools" className="btn">Back to pools</Link>
        </div>
      </main>
    );
  }
  if (!p) {
    return (
      <main className="page">
        <div className="skeleton" style={{ height: 40, width: 280, marginBottom: 20 }} />
        <div className="skeleton" style={{ height: 420, borderRadius: 18 }} />
      </main>
    );
  }
  const price = poolPrice(p.sqrt_price, p.token_a.decimals, p.token_b.decimals);
  const explorer = objectUrl(p.id);
  return (
    <main className="page">
      <nav className="crumbs">
        <Link href="/pools">Pools</Link>
        <ChevronRight size={14} />
        <span>{p.token_a.symbol} / {p.token_b.symbol}</span>
      </nav>
      <div className="pool-head">
        <h1>
          <PairIcons a={p.token_a} b={p.token_b} size={38} />
          {p.token_a.symbol} / {p.token_b.symbol}
          <span className="chip" style={{ fontSize: 13, height: 26 }}>{feePct(p.fee_rate)}</span>
          {p.paused && <span className="chip chip-down">Paused</span>}
        </h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              void navigator.clipboard.writeText(p.id);
              push({ kind: 'success', title: 'Pool ID copied' });
            }}
          >
            <Copy size={14} /> <span className="mono">{short(p.id)}</span>
          </button>
          {explorer && (
            <a className="btn btn-ghost btn-sm" href={explorer} target="_blank" rel="noreferrer">
              Explorer <External size={14} />
            </a>
          )}
          <Link className="btn" href={`/swap?from=${encodeURIComponent(p.token_b.coin_type)}&to=${encodeURIComponent(p.token_a.coin_type)}`}>
            Trade
          </Link>
        </div>
      </div>

      <div className="pool-stats">
        <div><span className="label">TVL</span><b className="mono">{usd(p.tvl_usd)}</b></div>
        <div><span className="label">Volume 24h</span><b className="mono">{usd(p.volume_24h_usd)}</b></div>
        <div><span className="label">Fees 24h</span><b className="mono">{usd(p.fees_24h_usd)}</b></div>
        <div><span className="label">APR</span><b className="mono up">{pct(p.total_apr ?? p.fee_apr, 1)}</b></div>
        <div>
          <span className="label">Fee now</span>
          <b className="mono">{feePct(p.fee_rate)}</b>
          {p.dynamic_fee_enabled && <span className="mute mono" style={{ fontSize: 11.5 }}>base {feePct(p.base_fee_rate)}</span>}
        </div>
        <div><span className="label">Price</span><b className="mono">{num(price, 6)}</b><span className="mute mono" style={{ fontSize: 11.5 }}>{p.token_b.symbol} per {p.token_a.symbol}</span></div>
      </div>

      <div className="pool-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <div className="card">
            <div className="card-head">
              <div className="seg">
                <button aria-pressed={view === 'liquidity'} onClick={() => setView('liquidity')}>Liquidity</button>
                <button aria-pressed={view === 'price'} onClick={() => setView('price')}>Price</button>
                <button aria-pressed={view === 'analytics'} onClick={() => setView('analytics')}>Analytics</button>
              </div>
              {p.dynamic_fee_enabled && <span className="chip chip-ice">Dynamic fee</span>}
            </div>
            <div style={{ padding: view === 'price' ? '16px 14px 10px' : '18px 20px 18px' }}>
              {view === 'liquidity' && <Distribution pool={p} />}
              {view === 'price' && <PriceChart pool={p.id} base={p.token_a.symbol} quote={p.token_b.symbol} invert={false} height={360} />}
              {view === 'analytics' && <Analytics pool={p} />}
            </div>
          </div>
          <div className="card">
            <div className="card-head">
              <div className="seg">
                <button aria-pressed={tab === 'positions'} onClick={() => setTab('positions')}>Your positions</button>
                <button aria-pressed={tab === 'trades'} onClick={() => setTab('trades')}>Trades</button>
                {p.dynamic_fee_enabled && <button aria-pressed={tab === 'fees'} onClick={() => setTab('fees')}>Fee changes</button>}
              </div>
            </div>
            {tab === 'trades' && <Trades pool={p} />}
            {tab === 'positions' && <MyPositions pool={p} />}
            {tab === 'fees' && <FeeHistory pool={p} />}
          </div>
        </div>

        <aside className="pool-side">
          <AddLiquidity pool={p} />
          <div className="card">
            <div className="card-head"><h3>Reserves</h3></div>
            <Reserves pool={p} />
          </div>
          {p.rewards.length > 0 && (
            <div className="card">
              <div className="card-head"><h3>Rewards</h3><span className="mono up">{pct(p.reward_apr, 1)} APR</span></div>
              <div style={{ padding: '8px 20px 16px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13.5 }}>
                {p.rewards.map((r) => (
                  <div key={r.coin_type} className="detail-row">
                    <span>{r.symbol}</span>
                    <span className="mono">{num(r.per_day, 5)} / day</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
