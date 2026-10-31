'use client';

import { useCandles, useDepth, usePool, usePoolSwaps } from '@yetiswap/react';

export function PoolView({ id }: { id: string }) {
  const pool = usePool(id);
  const candles = useCandles(id, { interval: '1m', limit: 60 });
  const depth = useDepth(id);
  const trades = usePoolSwaps(id, { limit: 5 });
  return (
    <>
      <h1 data-testid="pool-name">{pool.data?.token_a.symbol}/{pool.data?.token_b.symbol}</h1>
      <p data-testid="counts">{candles.data?.length ?? 0} candles, {depth.data?.ticks.length ?? 0} ticks, {trades.data?.length ?? 0} trades</p>
      <p data-testid="last">{candles.data?.at(-1)?.close}</p>
    </>
  );
}
