// Query definitions shared by the server and the browser. Keeping one definition is what lets data fetched in a
// Server Component hydrate into a hook without a second request. Nothing here may import React.
import type { CandleInterval, Page, PoolSort, YetiSwapApi } from '@yetiswap/sdk/api';

export const ROOT_KEY = 'yetiswap';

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
  stats: (api: YetiSwapApi) => define(['stats'], FRESHNESS.stats, () => api.stats()),
  dailyStats: (api: YetiSwapApi, days?: number) => define(['stats', 'daily', days], FRESHNESS.history, () => api.dailyStats(days)),
  pools: (api: YetiSwapApi, options: PoolsOptions = {}) => define(['pools', options], FRESHNESS.pools, () => api.pools(options)),
  pool: (api: YetiSwapApi, id: string) => define(['pool', id], FRESHNESS.pools, () => api.pool(id)),
  poolsByCoins: (api: YetiSwapApi, coinA: string, coinB: string) =>
    define(['pools', 'coins', coinA, coinB], FRESHNESS.pools, () => api.poolsByCoins(coinA, coinB)),
  candles: (api: YetiSwapApi, pool: string, options: CandlesOptions) =>
    define(['candles', pool, options], FRESHNESS.candles, () => api.candles(pool, options)),
  poolHistory: (api: YetiSwapApi, pool: string, days?: number) =>
    define(['history', pool, days], FRESHNESS.history, () => api.poolHistory(pool, days)),
  depth: (api: YetiSwapApi, pool: string) => define(['depth', pool], FRESHNESS.depth, () => api.depth(pool)),
  poolSwaps: (api: YetiSwapApi, pool: string, page: Page = {}) =>
    define(['swaps', 'pool', pool, page], FRESHNESS.trades, () => api.poolSwaps(pool, page)),
  accountSwaps: (api: YetiSwapApi, account: string, page: Page = {}) =>
    define(['swaps', 'account', account, page], FRESHNESS.trades, () => api.accountSwaps(account, page)),
  feeHistory: (api: YetiSwapApi, pool: string, page: Page = {}) =>
    define(['fees', pool, page], FRESHNESS.pools, () => api.feeHistory(pool, page)),
  tokens: (api: YetiSwapApi, page: Page = {}) => define(['tokens', page], FRESHNESS.tokens, () => api.tokens(page)),
  verifiedTokens: (api: YetiSwapApi) => define(['tokens', 'verified'], FRESHNESS.tokens, () => api.verifiedTokens()),
  positions: (api: YetiSwapApi, account: string, page: Page = {}) =>
    define(['positions', account, page], FRESHNESS.positions, () => api.positions(account, page)),
  position: (api: YetiSwapApi, id: string) => define(['position', id], FRESHNESS.positions, () => api.position(id)),
};
