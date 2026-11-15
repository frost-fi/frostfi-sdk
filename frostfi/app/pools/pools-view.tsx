'use client';

import { useDebounced, usePools, useStats } from '@yetiswap/react';
import type { ApiPool } from '@yetiswap/sdk';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Chevron, Plus, Search } from '@/components/icons';
import { PairIcons } from '@/components/token-icon';
import { feePct, num, pct, usd } from '@/lib/format';

type Column = 'tvl' | 'volume' | 'fees' | 'apr';
type Filter = 'all' | 'dynamic' | 'rewards' | 'stable' | 'sui';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'dynamic', label: 'Dynamic fees' },
  { key: 'rewards', label: 'Rewards' },
  { key: 'sui', label: 'SUI pairs' },
  { key: 'stable', label: 'Stables' },
];

const aprOf = (p: ApiPool) => p.total_apr ?? p.fee_apr ?? 0;
const pairKey = (p: ApiPool) => [p.token_a.coin_type, p.token_b.coin_type].sort().join('|');

interface Group { key: string; a: ApiPool['token_a']; b: ApiPool['token_b']; pools: ApiPool[]; tvl: number; volume: number; fees: number; aprMin: number; aprMax: number }

export function PoolsView() {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Column>('tvl');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const search = useDebounced(query.trim(), 250);
  const stats = useStats();
  const pools = usePools({ search: search || undefined, sort: 'tvl', limit: 200 });

  const groups = useMemo(() => {
    const pass = (p: ApiPool) =>
      filter === 'all' ||
      (filter === 'dynamic' && p.dynamic_fee_enabled) ||
      (filter === 'rewards' && p.rewards.length > 0) ||
      (filter === 'sui' && (p.token_a.symbol === 'SUI' || p.token_b.symbol === 'SUI')) ||
      (filter === 'stable' && /^USD/.test(p.token_a.symbol) && /^USD/.test(p.token_b.symbol));
    const map = new Map<string, Group>();
    for (const p of (pools.data ?? []).filter(pass)) {
      const k = pairKey(p);
      const g = map.get(k) ?? { key: k, a: p.token_a, b: p.token_b, pools: [], tvl: 0, volume: 0, fees: 0, aprMin: Infinity, aprMax: 0 };
      g.pools.push(p);
      g.tvl += p.tvl_usd ?? 0;
      g.volume += p.volume_24h_usd;
      g.fees += p.fees_24h_usd;
      g.aprMin = Math.min(g.aprMin, aprOf(p));
      g.aprMax = Math.max(g.aprMax, aprOf(p));
      map.set(k, g);
    }
    const by: Record<Column, (g: Group) => number> = { tvl: (g) => g.tvl, volume: (g) => g.volume, fees: (g) => g.fees, apr: (g) => g.aprMax };
    const list = [...map.values()].sort((x, y) => by[sort](y) - by[sort](x));
    for (const g of list) g.pools.sort((x, y) => (y.tvl_usd ?? 0) - (x.tvl_usd ?? 0));
    return list;
  }, [pools.data, filter, sort]);

  const toggle = (k: string) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const Th = ({ col, children, className }: { col: Column; children: string; className?: string }) => (
    <button className={`pl-th ${className ?? ''}`} aria-pressed={sort === col} onClick={() => setSort(col)}>
      {children}
      <Chevron size={13} style={{ opacity: sort === col ? 1 : 0.25 }} />
    </button>
  );

  const s = stats.data;
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Pools</h1>
          <p>Concentrated liquidity with dynamic fees. Pick a range, split it into bins, and earn more when the market heats up.</p>
        </div>
      </div>

      <div className="stat-strip">
        <div><span className="label">Value locked</span><b className="mono">{usd(s?.tvl_usd)}</b></div>
        <div><span className="label">Volume 24h</span><b className="mono">{usd(s?.volume_24h_usd)}</b></div>
        <div><span className="label">Fees 24h</span><b className="mono">{usd(s?.fees_24h_usd)}</b></div>
        <div><span className="label">Pools</span><b className="mono">{s ? num(s.pools) : '—'}</b></div>
      </div>

      <div className="pl-toolbar">
        <label className="field" style={{ flex: 1, maxWidth: 380, height: 42 }}>
          <Search size={16} className="mute" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tokens or paste a pool ID" />
        </label>
        <div className="pl-filters">
          {FILTERS.map((f) => (
            <button key={f.key} className={`pl-filter${filter === f.key ? ' on' : ''}`} onClick={() => setFilter(f.key)}>{f.label}</button>
          ))}
        </div>
      </div>

      <div className="card pl">
        <div className="pl-head">
          <span>Pair</span>
          <Th col="tvl">TVL</Th>
          <Th col="volume" className="hide-sm">Volume 24h</Th>
          <Th col="fees" className="hide-md">Fees 24h</Th>
          <Th col="apr">APR</Th>
          <span className="hide-sm" />
        </div>
        {pools.isPending &&
          Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="pl-row"><span className="skeleton" style={{ width: 180, height: 18 }} /><span className="skeleton" style={{ width: 70, height: 16 }} /></div>
          ))}
        {groups.map((g) => {
          const isOpen = open.has(g.key) || groups.length === 1;
          return (
            <div key={g.key} className={`pl-group${isOpen ? ' open' : ''}`}>
              <button className="pl-row pl-pair" onClick={() => toggle(g.key)} aria-expanded={isOpen}>
                <span className="pl-name">
                  <PairIcons a={g.a} b={g.b} size={30} />
                  <span>
                    <b>{g.a.symbol} / {g.b.symbol}</b>
                    <span className="pl-tags">
                      <span className="chip">{g.pools.length} {g.pools.length === 1 ? 'pool' : 'pools'}</span>
                      {g.pools.some((p) => p.dynamic_fee_enabled) && <span className="chip chip-ice">Dynamic</span>}
                      {g.pools.some((p) => p.rewards.length > 0) && <span className="chip chip-up">Rewards</span>}
                    </span>
                  </span>
                </span>
                <span className="mono">{usd(g.tvl)}</span>
                <span className="mono hide-sm">{usd(g.volume)}</span>
                <span className="mono hide-md">{usd(g.fees)}</span>
                <span className="mono up">{g.pools.length > 1 && g.aprMin !== g.aprMax ? `${pct(g.aprMin, 1)} – ${pct(g.aprMax, 1)}` : pct(g.aprMax, 1)}</span>
                <span className="pl-caret hide-sm"><Chevron size={16} /></span>
              </button>
              {isOpen && (
                <div className="pl-pools">
                  {g.pools.map((p) => (
                    <Link key={p.id} href={`/pools/${p.id}`} className="pl-row pl-pool">
                      <span className="pl-name pl-fee">
                        <span className="pl-fee-tier mono">{feePct(p.base_fee_rate)}</span>
                        <span className="pl-tags">
                          {p.dynamic_fee_enabled && <span className="chip chip-ice" title="The fee follows volatility">now {feePct(p.fee_rate)}</span>}
                          {p.rewards.map((r) => <span key={r.coin_type} className="chip chip-up">+{r.symbol}</span>)}
                          {p.paused && <span className="chip chip-down">Paused</span>}
                        </span>
                      </span>
                      <span className="mono">{usd(p.tvl_usd)}</span>
                      <span className="mono hide-sm">{usd(p.volume_24h_usd)}</span>
                      <span className="mono hide-md">{usd(p.fees_24h_usd)}</span>
                      <span className={`mono ${aprOf(p) > 0 ? 'up' : 'mute'}`}>{pct(aprOf(p), 1)}</span>
                      <span className="hide-sm"><span className="btn btn-sm btn-sui pl-add"><Plus size={13} /> Add</span></span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {pools.data && groups.length === 0 && (
          <div className="empty">
            <h3>No pools found</h3>
            <p>{query ? `Nothing matches “${query}”.` : 'No pools match this filter.'}</p>
          </div>
        )}
      </div>
    </main>
  );
}
