'use client';

import { useDepth, useFeeHistory, usePool, usePoolSwaps } from '@yetiswap/react';
import type { ApiPool } from '@yetiswap/sdk';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AddLiquidity } from '@/components/add-liquidity';
import { ChevronRight, Copy, External } from '@/components/icons';
import { PriceChart } from '@/components/price-chart';
import { PairIcons } from '@/components/token-icon';
import { useToast } from '@/components/toast';
import { objectUrl, txUrl } from '@/lib/env';
import { ago, amount, feePct, num, pct, poolPrice, short, usd } from '@/lib/format';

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
        { t: pool.token_b, n: b, v: vb, c: 'var(--warm)' },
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

function Depth({ pool }: { pool: ApiPool }) {
  const depth = useDepth(pool.id);
  const bars = useMemo(() => {
    const d = depth.data;
    if (!d || d.ticks.length === 0) return undefined;
    // Liquidity per tick range, as bars around the current price.
    const ticks = [...d.ticks].sort((x, y) => x.tick - y.tick);
    const values = ticks.map((t) => Number(t.liquidity));
    const max = Math.max(...values) || 1;
    const active = ticks.findIndex((t, i) => t.tick <= d.current_tick && (ticks[i + 1]?.tick ?? Infinity) > d.current_tick);
    return { ticks, values, max, active, lo: ticks[0].price, hi: ticks[ticks.length - 1].price };
  }, [depth.data]);
  if (!bars) return <div className="chart-empty" style={{ height: 150, margin: '0 20px 16px' }}>{depth.isPending ? 'Loading…' : 'No liquidity data'}</div>;
  return (
    <>
      <div className="depth">
        {bars.values.map((v, i) => (
          <span key={i} className={i === bars.active ? 'active' : undefined} style={{ height: `${Math.max(2, (v / bars.max) * 100)}%` }} title={`${num(bars.ticks[i].price)}`} />
        ))}
      </div>
      <div className="depth-axis mono mute">
        <span>{num(bars.lo, 5)}</span>
        <span>{num(bars.hi, 5)}</span>
      </div>
    </>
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
    <div className="card">
      <div className="card-head">
        <h3>Fee changes</h3>
        <span className="chip chip-ice">Dynamic · base {feePct(pool.base_fee_rate)}</span>
      </div>
      <div style={{ padding: '8px 20px 16px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13.5 }}>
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
  const [tab, setTab] = useState<'trades' | 'depth'>('trades');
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

      <div className="pool-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <div className="card kv">
            <div><span className="label">TVL</span><b className="mono">{usd(p.tvl_usd)}</b></div>
            <div><span className="label">Volume 24h</span><b className="mono">{usd(p.volume_24h_usd)}</b></div>
            <div><span className="label">Fees 24h</span><b className="mono">{usd(p.fees_24h_usd)}</b></div>
            <div>
              <span className="label">APR</span>
              <b className="mono up">{pct(p.total_apr ?? p.fee_apr, 1)}</b>
            </div>
          </div>
          <div className="card" style={{ padding: '18px 16px 10px' }}>
            <PriceChart pool={p.id} base={p.token_a.symbol} quote={p.token_b.symbol} invert={false} height={340} />
          </div>
          <div className="card">
            <div className="card-head">
              <div className="seg">
                <button aria-pressed={tab === 'trades'} onClick={() => setTab('trades')}>Trades</button>
                <button aria-pressed={tab === 'depth'} onClick={() => setTab('depth')}>Liquidity</button>
              </div>
              <span className="mono mute" style={{ fontSize: 12.5 }}>1 {p.token_a.symbol} = {num(price, 6)} {p.token_b.symbol}</span>
            </div>
            {tab === 'trades' ? <Trades pool={p} /> : <div style={{ paddingTop: 16 }}><Depth pool={p} /></div>}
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
          <FeeHistory pool={p} />
        </aside>
      </div>
    </main>
  );
}
