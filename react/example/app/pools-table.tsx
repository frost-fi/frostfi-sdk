'use client';

import { usePools, useStats } from '@yetiswap/react';
import Link from 'next/link';

export function PoolsTable() {
  const pools = usePools({ sort: 'tvl' });
  const stats = useStats();
  return (
    <>
      <p data-testid="tvl">TVL ${stats.data?.tvl_usd.toFixed(2)}</p>
      <p data-testid="load-state">{pools.isLoading ? 'loading' : 'ready'}</p>
      <ul data-testid="pools">
        {pools.data?.map((p) => (
          <li key={p.id}><Link href={`/pool/${p.id}`}>{p.token_a.symbol}/{p.token_b.symbol} spacing {p.tick_spacing}</Link> fee {p.fee_rate}</li>
        ))}
      </ul>
    </>
  );
}
