import { QueryClient, dehydrate } from '@tanstack/query-core';
import { cleanup, render, renderHook, screen, waitFor, act } from '@testing-library/react';
import type { Transaction } from '@mysten/sui/transactions';
import type { YetiSwapConfig } from '@yetiswap/sdk';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient as ReactQueryClient } from '@tanstack/react-query';
import { Hydrate, TransactionError, YetiSwapProvider, queries, usePools, usePositions, useTrade, useTransaction, useYetiSwap } from './index.js';
import { cacheTags, createServerApi, prefetch } from './server.js';
import { YetiSwapApi } from '@yetiswap/sdk/api';

const id = (n: number) => `0x${n.toString(16).padStart(64, '0')}`;
const config: YetiSwapConfig = { clmmPackage: id(1), integratePackage: id(2), globalConfig: id(3), pools: id(4), partners: id(5), rewarderVault: id(6) };
const pool = { id: 'p1', token_a: { symbol: 'A' }, token_b: { symbol: 'B' } };

function mockFetch(handler: (url: string, init?: RequestInit) => unknown = () => ({ pools: [pool] })) {
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => new Response(JSON.stringify(handler(String(input), init))));
  vi.stubGlobal('fetch', spy);
  return spy;
}

function wrapper(extra: { account?: string; execute?: (t: Transaction) => Promise<{ digest: string }> } = {}, client = new ReactQueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return ({ children }: { children: ReactNode }) => (
    <YetiSwapProvider config={config} apiUrl="http://api" network="localnet" grpcUrl="http://127.0.0.1:9000" queryClient={client} {...extra}>
      {children}
    </YetiSwapProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('server', () => {
  it('sets a cache lifetime and tags on every request', async () => {
    const spy = mockFetch(() => ({ pools: [] }));
    await createServerApi('http://api').pools({ sort: 'tvl' });
    const init = spy.mock.calls[0]![1] as { next: { revalidate: number; tags: string[] } };
    expect(init.next.revalidate).toBe(15);
    expect(init.next.tags).toEqual(['yetiswap', cacheTags.pools]);
  });

  it('caches tokens far longer than trades', async () => {
    const spy = mockFetch(() => ({ tokens: [], swaps: [] }));
    const api = createServerApi('http://api');
    await api.tokens();
    await api.poolSwaps('p1');
    const lifetime = (i: number) => (spy.mock.calls[i]![1] as { next: { revalidate: number } }).next.revalidate;
    expect(lifetime(0)).toBeGreaterThan(lifetime(1) * 10);
  });

  it('tags a pool so it can be purged alone', async () => {
    const spy = mockFetch(() => ({ candles: [] }));
    await createServerApi('http://api').candles('p1', { interval: '1m' });
    expect((spy.mock.calls[0]![1] as { next: { tags: string[] } }).next.tags).toContain(cacheTags.pool('p1'));
  });

  it('prefetch leaves a failing query out rather than failing the page', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).includes('/pools/list') ? new Response('{"pools":[]}') : new Response('{"error":"down"}', { status: 500 })));
    const state = await prefetch('http://api', (q) => [q.pools(), q.stats()]);
    expect(state.queries.filter((q) => q.state.status === 'success')).toHaveLength(1);
  });
});

describe('hydration', () => {
  it('a hook starts with server data, with no request and no loading state', async () => {
    const seeded = new QueryClient();
    const definition = queries.pools(new YetiSwapApi('http://api'), {});
    seeded.setQueryData(definition.queryKey, [pool]);
    const state = dehydrate(seeded);
    const spy = mockFetch();
    const seen: unknown[] = [];
    function Reader() {
      const { data, isLoading } = usePools();
      seen.push(isLoading);
      return <div>{data?.[0]?.id ?? 'none'}</div>;
    }
    const Wrap = wrapper();
    render(<Wrap><Hydrate state={state}><Reader /></Hydrate></Wrap>);
    expect(screen.getByText('p1')).toBeTruthy();
    expect(seen.every((v) => v === false)).toBe(true);
    await new Promise((r) => setTimeout(r, 30));
    expect(spy).not.toHaveBeenCalled();
  });

  it('the server and the browser use the same key', () => {
    const api = new YetiSwapApi('http://api');
    expect(queries.candles(api, 'p', { interval: '1m' }).queryKey).toEqual(queries.candles(createServerApi('http://x') as unknown as YetiSwapApi, 'p', { interval: '1m' }).queryKey);
  });
});

describe('hooks', () => {
  it('reads through the API', async () => {
    mockFetch();
    const { result } = renderHook(() => usePools(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.data?.[0]?.id).toBe('p1'));
  });

  it('waits for a wallet before asking for positions', async () => {
    const spy = mockFetch();
    const { result } = renderHook(() => usePositions(), { wrapper: wrapper() });
    await new Promise((r) => setTimeout(r, 30));
    expect(result.current.fetchStatus).toBe('idle');
    expect(spy).not.toHaveBeenCalled();
  });

  it('does not quote an empty amount, or a coin against itself', async () => {
    const { result, rerender } = renderHook((p) => useTrade(p), { wrapper: wrapper(), initialProps: { coinIn: 'A' as string | undefined, coinOut: 'B', amount: undefined as bigint | undefined } });
    expect(result.current.fetchStatus).toBe('idle');
    rerender({ coinIn: 'A', coinOut: 'A', amount: 5n });
    await new Promise((r) => setTimeout(r, 300));
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('refuses to send without a wallet, in plain language', async () => {
    const { result } = renderHook(() => useTransaction(), { wrapper: wrapper() });
    await act(async () => { await expect(result.current.mutateAsync(() => ({}) as Transaction)).rejects.toThrow('Connect a wallet first.'); });
  });

  it('turns a contract abort into a readable reason', async () => {
    const execute = async () => { throw new Error('{"abortCode":"6","location":{"module":"router"}}'); };
    const { result } = renderHook(() => useTransaction(), { wrapper: wrapper({ execute }) });
    await act(async () => {
      const error = await result.current.mutateAsync(() => ({}) as Transaction).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TransactionError);
      expect((error as TransactionError).message).toMatch(/slippage/);
      expect((error as TransactionError).contractError).toBe('EAmountLimitExceeded');
    });
  });

  it('needs a provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useYetiSwap())).toThrow(/YetiSwapProvider/);
  });
});
