import { Hydrate } from '@yetiswap/react';
import { prefetch } from '@yetiswap/react/server';
import { PoolView } from './pool-view';
import { local } from '@/lib/local';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const state = await prefetch(local.api, (q) => [q.pool(id), q.candles(id, { interval: '1m', limit: 60 }), q.depth(id), q.poolSwaps(id, { limit: 5 })]);
  return <Hydrate state={state}><PoolView id={id} /></Hydrate>;
}
