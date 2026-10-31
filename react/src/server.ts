// For Server Components and Route Handlers. It depends only on the SDK's API client, so no Sui code reaches the
// server bundle, and nothing here can be imported by accident from a client component without failing the build.
import { QueryClient, dehydrate, type DehydratedState } from '@tanstack/query-core';
import { YetiSwapApi } from '@yetiswap/sdk/api';
import type { CandleInterval, Page } from '@yetiswap/sdk/api';
import { FRESHNESS, ROOT_KEY, queries } from './queries.js';
import type { CandlesOptions, PoolsOptions } from './queries.js';

export { FRESHNESS, queries } from './queries.js';
export type { CandleInterval, CandlesOptions, Page, PoolsOptions };

// Next.js reads `next` from fetch's options. It isn't part of the standard type.
type NextFetchInit = RequestInit & { next?: { revalidate?: number | false; tags?: string[] } };

/** The tag on every cached request, for revalidateTag. */
export const CACHE_TAG = ROOT_KEY;

/** Tags for purging one kind of data, such as a single pool. */
export const cacheTags = {
  pools: `${ROOT_KEY}:pools`,
  pool: (id: string) => `${ROOT_KEY}:pool:${id}`,
  tokens: `${ROOT_KEY}:tokens`,
  positions: (account: string) => `${ROOT_KEY}:positions:${account}`,
};

function cachedApi(apiUrl: string, revalidate: number, tags: string[] = []): YetiSwapApi {
  const fetcher = ((input: RequestInfo | URL, init?: RequestInit) =>
    fetch(input, { ...init, next: { revalidate, tags: [CACHE_TAG, ...tags] } } as NextFetchInit)) as typeof fetch;
  return new YetiSwapApi(apiUrl, fetcher);
}

/** Next.js's fetch cache applied per kind of data: long for tokens, seconds for trades. */
export function createServerApi(apiUrl: string) {
  const api = (revalidate: number, ...tags: string[]) => cachedApi(apiUrl, revalidate, tags);
  return {
    config: () => api(FRESHNESS.config).config(),
    stats: () => api(FRESHNESS.stats).stats(),
    dailyStats: (days?: number) => api(FRESHNESS.history).dailyStats(days),
    pools: (options?: PoolsOptions) => api(FRESHNESS.pools, cacheTags.pools).pools(options),
    pool: (id: string) => api(FRESHNESS.pools, cacheTags.pool(id)).pool(id),
    poolsByCoins: (coinA: string, coinB: string) => api(FRESHNESS.pools, cacheTags.pools).poolsByCoins(coinA, coinB),
    candles: (pool: string, options: CandlesOptions) => api(FRESHNESS.candles, cacheTags.pool(pool)).candles(pool, options),
    poolHistory: (pool: string, days?: number) => api(FRESHNESS.history, cacheTags.pool(pool)).poolHistory(pool, days),
    depth: (pool: string) => api(FRESHNESS.depth, cacheTags.pool(pool)).depth(pool),
    poolSwaps: (pool: string, page?: Page) => api(FRESHNESS.trades, cacheTags.pool(pool)).poolSwaps(pool, page),
    feeHistory: (pool: string, page?: Page) => api(FRESHNESS.pools, cacheTags.pool(pool)).feeHistory(pool, page),
    tokens: (page?: Page) => api(FRESHNESS.tokens, cacheTags.tokens).tokens(page),
    verifiedTokens: () => api(FRESHNESS.tokens, cacheTags.tokens).verifiedTokens(),
    positions: (account: string, page?: Page) => api(FRESHNESS.positions, cacheTags.positions(account)).positions(account, page),
    position: (id: string) => api(FRESHNESS.positions).position(id),
  };
}

export type ServerApi = ReturnType<typeof createServerApi>;

/** What prefetch can load: the same queries the hooks read, each bound to the server's cached fetch. */
function bound(apiUrl: string) {
  const server = createServerApi(apiUrl);
  const asApi = server as unknown as YetiSwapApi;
  return {
    stats: () => queries.stats(asApi),
    pools: (options?: PoolsOptions) => queries.pools(asApi, options),
    pool: (id: string) => queries.pool(asApi, id),
    candles: (pool: string, options: CandlesOptions) => queries.candles(asApi, pool, options),
    depth: (pool: string) => queries.depth(asApi, pool),
    poolSwaps: (pool: string, page?: Page) => queries.poolSwaps(asApi, pool, page),
    poolHistory: (pool: string, days?: number) => queries.poolHistory(asApi, pool, days),
    feeHistory: (pool: string, page?: Page) => queries.feeHistory(asApi, pool, page),
    tokens: (page?: Page) => queries.tokens(asApi, page),
    verifiedTokens: () => queries.verifiedTokens(asApi),
    positions: (account: string, page?: Page) => queries.positions(asApi, account, page),
  };
}

type Query = { queryKey: readonly unknown[]; queryFn: () => Promise<unknown>; staleTime: number };

/**
 * Fetches on the server and returns state for <Hydrate>. Hooks reading the same data start with it, without a
 * request or a loading state. A query that fails is left out, so the hook fetches it in the browser instead of the
 * whole page failing.
 */
export async function prefetch(apiUrl: string, pick: (q: ReturnType<typeof bound>) => Query[]): Promise<DehydratedState> {
  const client = new QueryClient();
  await Promise.all(pick(bound(apiUrl)).map((query) => client.prefetchQuery(query)));
  return dehydrate(client);
}
