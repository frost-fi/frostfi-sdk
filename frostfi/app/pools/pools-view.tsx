'use client';

import { useDebounced, usePools, useStats } from '@yetiswap/react';
import type { ApiPool, PoolSort } from '@yetiswap/sdk';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Chevron, Search } from '@/components/icons';
import { PairIcons } from '@/components/token-icon';
import { feePct, num, pct, usd } from '@/lib/format';

type Column = 'tvl' | 'volume' | 'fees' | 'apr';
const SERVER_SORT: Record<Column, PoolSort | undefined> = { tvl: 'tvl', volume: 'volume', fees: 'fees', apr: undefined };

function aprOf(p: ApiPool) {
  return p.total_apr ?? p.fee_apr ?? 0;
}

export function PoolsView() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Column>('tvl');
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const search = useDebounced(query.trim(), 250);
  const stats = useStats();
  const pools = usePools({ search: search || undefined, sort: SERVER_SORT[sort] ?? 'tvl', verified_only: verifiedOnly, limit: 200 });

  const rows = useMemo(() => {
    const list = [...(pools.data ?? [])];
    if (sort === 'apr') list.sort((a, b) => aprOf(b) - aprOf(a));
    return list;
  }, [pools.data, sort]);

  const Th = ({ col, children, className }: { col: Column; children: string; className?: string }) => (
    <th aria-sort={sort === col ? 'descending' : undefined} className={className}>
      <button onClick={() => setSort(col)}>
        {children}
        <Chevron size={13} style={{ opacity: sort === col ? 1 : 0.25 }} />
      </button>
    </th>
  );

  const s = stats.data;
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1 className="inked">Pools</h1>
          <p>Provide liquidity in a price range and earn a share of every trade through it.</p>
        </div>
        <img className="page-art" src="/brand/yeti-car.webp" alt="" />
      </div>

      <div className="stat-strip">
        <div><span className="label">Value locked</span><b className="mono">{usd(s?.tvl_usd)}</b></div>
        <div><span className="label">Volume 24h</span><b className="mono">{usd(s?.volume_24h_usd)}</b></div>
        <div><span className="label">Fees 24h</span><b className="mono">{usd(s?.fees_24h_usd)}</b></div>
        <div><span className="label">Pools</span><b className="mono">{s ? num(s.pools) : '—'}</b></div>
      </div>

      <div className="card">
        <div className="pools-toolbar">
          <label className="field" style={{ flex: 1, maxWidth: 360, height: 40 }}>
            <Search size={16} className="mute" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tokens or paste a pool ID" />
          </label>
          <div className="seg">
            <button aria-pressed={verifiedOnly} onClick={() => setVerifiedOnly(true)}>Verified</button>
            <button aria-pressed={!verifiedOnly} onClick={() => setVerifiedOnly(false)}>All</button>
          </div>
        </div>
        <div className="table-scroll">
          <table className="table pools-table">
            <thead>
              <tr>
                <th style={{ width: 44 }} className="hide-sm">#</th>
                <th className="left">Pool</th>
                <Th col="tvl">TVL</Th>
                <Th col="volume" className="hide-sm">Volume 24h</Th>
                <Th col="fees" className="hide-md">Fees 24h</Th>
                <th className="hide-md">Fee tier</th>
                <Th col="apr">APR</Th>
              </tr>
            </thead>
            <tbody>
              {pools.isPending &&
                Array.from({ length: 6 }, (_, i) => (
                  <tr key={i}>
                    <td className="hide-sm"><span className="skeleton">00</span></td>
                    <td className="left"><span className="skeleton">XXXXX / XXXXX</span></td>
                    <td><span className="skeleton">$000.0K</span></td>
                    <td className="hide-sm"><span className="skeleton">$000.0K</span></td>
                    <td className="hide-md"><span className="skeleton">$00.00</span></td>
                    <td className="hide-md"><span className="skeleton">0.00%</span></td>
                    <td><span className="skeleton">00.0%</span></td>
                  </tr>
                ))}
              {rows.map((p, i) => (
                <tr key={p.id} className="row-link" onClick={() => router.push(`/pools/${p.id}`)}>
                  <td className="mono mute hide-sm">{i + 1}</td>
                  <td className="left">
                    <Link href={`/pools/${p.id}`} className="pool-cell" onClick={(e) => e.stopPropagation()}>
                      <PairIcons a={p.token_a} b={p.token_b} size={28} />
                      <span>
                        <span style={{ fontWeight: 600, display: 'block' }}>{p.token_a.symbol} / {p.token_b.symbol}</span>
                        <span className="pool-tags">
                          {p.dynamic_fee_enabled && <span className="chip chip-ice" title="This pool's fee follows volatility">Dynamic fee</span>}
                          {p.rewards.length > 0 && <span className="chip chip-up">Rewards</span>}
                          {p.paused && <span className="chip chip-down">Paused</span>}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="mono">{usd(p.tvl_usd)}</td>
                  <td className="mono hide-sm">{usd(p.volume_24h_usd)}</td>
                  <td className="mono hide-md">{usd(p.fees_24h_usd)}</td>
                  <td className="mono hide-md">
                    {feePct(p.fee_rate)}
                    {p.fee_rate !== p.base_fee_rate && <span className="mute" style={{ fontSize: 12 }}> / {feePct(p.base_fee_rate)}</span>}
                  </td>
                  <td className="mono">
                    <span className={aprOf(p) > 0 ? 'up' : 'mute'}>{pct(p.total_apr ?? p.fee_apr, 1)}</span>
                  </td>
                </tr>
              ))}
              {pools.data?.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <div className="empty">
                      <h3>No pools found</h3>
                      <p>{query ? `Nothing matches “${query}”.` : 'There are no pools here yet.'} {verifiedOnly && 'Try showing all pools.'}</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
