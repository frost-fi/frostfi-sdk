// Query definitions shared by the server and the browser. Keeping one definition is what lets data fetched in a
// Server Component hydrate into a hook without a second request. Nothing here may import React.
import type { CandleInterval, Page, PoolSort, FrostFiApi } from '@frostfi/sdk/api';

export const ROOT_KEY = 'frostfi';

/** How long each kind of data stays fresh, in seconds. The server cache and the hooks use the same numbers. */
export const FRESHNESS = {
  config: 3600,
  tokens: 300,
  history: 300,
  pools: 15,
  depth: 15,
  stats: 15,
  candles: 15,
  trades: 5,
  positions: 5,
} as const;

export type PoolsOptions = Page & { search?: string; sort?: PoolSort; verified_only?: boolean };
export type CandlesOptions = { interval: CandleInterval; from?: number; to?: number; limit?: number; invert?: boolean };

const define = <T,>(key: readonly unknown[], fresh: number, queryFn: () => Promise<T>) => ({
  queryKey: [ROOT_KEY, ...key] as const,
  queryFn,
  staleTime: fresh * 1000,
});

export const queries = {
  stats: (api: FrostFiApi) => define(['stats'], FRESHNESS.stats, () => api.stats()),
  dailyStats: (api: FrostFiApi, days?: number) => define(['stats', 'daily', days], FRESHNESS.history, () => api.dailyStats(days)),
  pools: (api: FrostFiApi, options: PoolsOptions = {}) => define(['pools', options], FRESHNESS.pools, () => api.pools(options)),
  pool: (api: FrostFiApi, id: string) => define(['pool', id], FRESHNESS.pools, () => api.pool(id)),
  poolsByCoins: (api: FrostFiApi, coinA: string, coinB: string) =>
    define(['pools', 'coins', coinA, coinB], FRESHNESS.pools, () => api.poolsByCoins(coinA, coinB)),
  candles: (api: FrostFiApi, pool: string, options: CandlesOptions) =>
    define(['candles', pool, options], FRESHNESS.candles, () => api.candles(pool, options)),
  poolHistory: (api: FrostFiApi, pool: string, days?: number) =>
    define(['history', pool, days], FRESHNESS.history, () => api.poolHistory(pool, days)),
  depth: (api: FrostFiApi, pool: string) => define(['depth', pool], FRESHNESS.depth, () => api.depth(pool)),
  poolSwaps: (api: FrostFiApi, pool: string, page: Page = {}) =>
    define(['swaps', 'pool', pool, page], FRESHNESS.trades, () => api.poolSwaps(pool, page)),
  accountSwaps: (api: FrostFiApi, account: string, page: Page = {}) =>
    define(['swaps', 'account', account, page], FRESHNESS.trades, () => api.accountSwaps(account, page)),
  feeHistory: (api: FrostFiApi, pool: string, page: Page = {}) =>
    define(['fees', pool, page], FRESHNESS.pools, () => api.feeHistory(pool, page)),
  tokens: (api: FrostFiApi, page: Page = {}) => define(['tokens', page], FRESHNESS.tokens, () => api.tokens(page)),
  verifiedTokens: (api: FrostFiApi) => define(['tokens', 'verified'], FRESHNESS.tokens, () => api.verifiedTokens()),
  positions: (api: FrostFiApi, account: string, page: Page = {}) =>
    define(['positions', account, page], FRESHNESS.positions, () => api.positions(account, page)),
  position: (api: FrostFiApi, id: string) => define(['position', id], FRESHNESS.positions, () => api.position(id)),
};
