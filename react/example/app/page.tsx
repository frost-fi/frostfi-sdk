import { Hydrate } from '@yetiswap/react';
import { prefetch } from '@yetiswap/react/server';
import { PoolsTable } from './pools-table';
import { local } from '@/lib/local';

export const revalidate = 15;

export default async function Page() {
  const state = await prefetch(local.api, (q) => [q.pools({ sort: 'tvl' }), q.stats()]);
  return <Hydrate state={state}><PoolsTable /></Hydrate>;
}
