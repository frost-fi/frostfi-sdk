'use client';

// Everything the app needs from the chain, behind one door. In the demo build (NEXT_PUBLIC_DEMO=1)
// a local wallet with seeded balances stands in: quotes come from pool prices, and transactions
// settle after a short pause instead of going to a node.
import { useCurrentAccount } from '@mysten/dapp-kit';
import { normalizeStructTag } from '@mysten/sui/utils';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ROOT_KEY, useLivePool as useLivePoolChain, usePendingRewards as usePendingRewardsChain, usePools, usePositionActions as usePositionActionsChain,
  useSwap as useSwapChain, useTrade as useTradeChain, useYetiSwap, useDebounced,
} from '@yetiswap/react';
import { sameCoin, type ApiPool, type ApiPosition, type PoolRef, type PoolState, type Trade } from '@yetiswap/sdk';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { BALANCES, DEMO_ACCOUNT, TOKENS } from './demo-data';
import { DEMO } from './env';

// ---------- the demo wallet ----------
type Wallet = { connected: boolean; balances: Record<string, bigint>; positions: ApiPosition[]; closed: string[] };
const KEY = 'frostfi.demo.wallet';
const listeners = new Set<() => void>();
const typeOf = (sym: string) => TOKENS[sym as keyof typeof TOKENS].coin_type;
const initialBalances = () =>
  Object.fromEntries(Object.entries(BALANCES).map(([sym, v]) => [typeOf(sym), BigInt(Math.round(v * 10 ** TOKENS[sym as keyof typeof TOKENS].decimals!))]));
let wallet: Wallet = { connected: false, balances: initialBalances(), positions: [], closed: [] };
let loaded = false;

function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { connected: boolean; balances: Record<string, string>; positions?: ApiPosition[]; closed?: string[] } | null;
    if (raw) wallet = { connected: raw.connected, balances: { ...initialBalances(), ...Object.fromEntries(Object.entries(raw.balances).map(([k, v]) => [k, BigInt(v)])) }, positions: (raw.positions ?? []).map((p) => ({ ...p, group: p.group ?? p.id })), closed: raw.closed ?? [] };
  } catch {}
}
function save(next: Wallet) {
  wallet = next;
  try {
    localStorage.setItem(KEY, JSON.stringify({ connected: next.connected, positions: next.positions, closed: next.closed, balances: Object.fromEntries(Object.entries(next.balances).map(([k, v]) => [k, v.toString()])) }));
  } catch {}
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
const SERVER: Wallet = { connected: false, balances: {}, positions: [], closed: [] };
function useWallet() {
  return useSyncExternalStore(subscribe, () => (load(), wallet), () => SERVER);
}
export const demoWallet = {
  connect: () => save({ ...wallet, connected: true }),
  disconnect: () => save({ ...wallet, connected: false }),
  reset: () => save({ connected: true, balances: initialBalances(), positions: [], closed: [] }),
  /** Records positions opened in the demo and takes their deposits from the balances. */
  addPositions: (list: ApiPosition[], spend: Record<string, bigint>) => {
    const b = { ...wallet.balances };
    for (const [coin, amt] of Object.entries(spend)) b[coin] = (b[coin] ?? 0n) - amt;
    save({ ...wallet, balances: b, positions: [...list, ...wallet.positions] });
  },
  /** Closes positions in the demo and pays their coins back to the balances. */
  closePositions: (ids: string[], credit: Record<string, bigint>) => {
    const b = { ...wallet.balances };
    for (const [coin, amt] of Object.entries(credit)) b[coin] = (b[coin] ?? 0n) + amt;
    const gone = new Set(ids);
    save({ ...wallet, balances: b, positions: wallet.positions.filter((p) => !gone.has(p.id)), closed: [...new Set([...wallet.closed, ...ids])] });
  },
  /** Pays collected fees and rewards into the balances. */
  credit: (credit: Record<string, bigint>) => {
    const b = { ...wallet.balances };
    for (const [coin, amt] of Object.entries(credit)) b[coin] = (b[coin] ?? 0n) + amt;
    save({ ...wallet, balances: b });
  },
};
const move = (coinIn: string, amountIn: bigint, coinOut: string, amountOut: bigint) => {
  const b = { ...wallet.balances };
  b[coinIn] = (b[coinIn] ?? 0n) - amountIn;
  b[coinOut] = (b[coinOut] ?? 0n) + amountOut;
  save({ ...wallet, balances: b });
};
const pause = (ms = 1400) => new Promise((r) => setTimeout(r, ms + Math.random() * 600));
const fakeDigest = () => Array.from({ length: 44 }, () => '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Math.floor(Math.random() * 58)]).join('');

// ---------- account & balances ----------
/** The connected address, from the wallet or the demo wallet. */
export function useAccount(): string | undefined {
  const real = useCurrentAccount();
  const demo = useWallet();
  return DEMO ? (demo.connected ? DEMO_ACCOUNT : undefined) : real?.address;
}

function useBalancesChain() {
  const { sdk, account } = useYetiSwap();
  return useQuery({
    queryKey: [ROOT_KEY, 'chain', 'balances', account],
    enabled: !!account,
    refetchInterval: 15_000,
    queryFn: async () => {
      const norm = (t: string) => { try { return normalizeStructTag(t); } catch { return t; } };
      const out: Record<string, bigint> = {};
      let cursor: string | null | undefined;
      do {
        const page = await sdk.client.core.listBalances({ owner: account!, cursor });
        for (const b of page.balances) out[norm(b.coinType)] = BigInt(b.balance);
        cursor = page.hasNextPage ? page.cursor : null;
      } while (cursor);
      return out;
    },
  });
}
function useBalancesDemo() {
  const w = useWallet();
  const data = useMemo(() => (w.connected ? w.balances : undefined), [w]);
  return { data, isPending: false } as { data: Record<string, bigint> | undefined; isPending: boolean };
}
/** Every coin the connected wallet holds, by normalized coin type. Raw units. */
export const useBalances = DEMO ? useBalancesDemo : useBalancesChain;

// ---------- quotes ----------
type TradeParams = { coinIn?: string; coinOut?: string; amount?: bigint; byAmountIn?: boolean };

const ref = (p: ApiPool): PoolRef => ({ id: p.id, coinTypeA: p.token_a.coin_type, coinTypeB: p.token_b.coin_type });
const price = (p: ApiPool, coin: string) => (sameCoin(p.token_a.coin_type, coin) ? p.token_a : p.token_b);

/** One hop through a pool at its USD prices, less the fee and a size-based price impact. */
function hop(p: ApiPool, coinIn: string, amountIn: bigint) {
  const tin = price(p, coinIn);
  const tout = sameCoin(p.token_a.coin_type, coinIn) ? p.token_b : p.token_a;
  const usdIn = (Number(amountIn) / 10 ** tin.decimals!) * tin.price_usd!;
  const fee = p.fee_rate / 1e6;
  const impact = Math.min(0.5, usdIn / ((p.tvl_usd ?? 1) * 1.6));
  const usdOut = usdIn * (1 - fee) * (1 - impact);
  return {
    out: BigInt(Math.floor((usdOut / tout.price_usd!) * 10 ** tout.decimals!)),
    feeAmount: BigInt(Math.floor(Number(amountIn) * fee)),
    impact, a2b: sameCoin(p.token_a.coin_type, coinIn),
  };
}

function bestDemoTrade(pools: ApiPool[], { coinIn, coinOut, amount, byAmountIn }: Required<TradeParams>): Trade | null {
  const has = (p: ApiPool, c: string) => sameCoin(p.token_a.coin_type, c) || sameCoin(p.token_b.coin_type, c);
  const other = (p: ApiPool, c: string) => (sameCoin(p.token_a.coin_type, c) ? p.token_b.coin_type : p.token_a.coin_type);
  // For exact-out, size the input from the price and fee, then quote it forward.
  const inFor = (path: ApiPool[]) => {
    let usd = 0;
    const tout = price(path[path.length - 1], coinOut);
    usd = (Number(amount) / 10 ** tout.decimals!) * tout.price_usd!;
    for (const p of path) usd /= (1 - p.fee_rate / 1e6) * (1 - Math.min(0.5, usd / ((p.tvl_usd ?? 1) * 1.6)));
    const tin = price(path[0], coinIn);
    return BigInt(Math.ceil((usd / tin.price_usd!) * 10 ** tin.decimals!));
  };
  let best: Trade | null = null;
  const better = (t: Trade) => { if (!best || t.amountOut > best.amountOut || (!byAmountIn && t.amountIn < best.amountIn)) best = t; };
  for (const p of pools.filter((p) => has(p, coinIn) && has(p, coinOut))) {
    const amountIn = byAmountIn ? amount : inFor([p]);
    const h = hop(p, coinIn, amountIn);
    const before = Number(BigInt(p.sqrt_price));
    const after = BigInt(Math.round(before * Math.sqrt(h.a2b ? 1 - h.impact : 1 + h.impact)));
    const amountOut = byAmountIn ? h.out : amount;
    better({ kind: 'direct', byAmountIn, amount, amountIn, amountOut, feeRate: p.fee_rate, quote: { pool: ref(p), a2b: h.a2b, byAmountIn, amountIn, amountOut, feeAmount: h.feeAmount, feeRate: p.fee_rate, afterSqrtPrice: after, isExceed: false } } as Trade);
  }
  for (const first of pools.filter((p) => has(p, coinIn) && !has(p, coinOut))) {
    const mid = other(first, coinIn);
    for (const second of pools.filter((p) => has(p, mid) && has(p, coinOut))) {
      const amountIn = byAmountIn ? amount : inFor([first, second]);
      const h1 = hop(first, coinIn, amountIn);
      const h2 = hop(second, mid, h1.out);
      const amountOut = byAmountIn ? h2.out : amount;
      better({ kind: 'route', byAmountIn, amount, first: ref(first), second: ref(second), coinIn, coinMiddle: mid, coinOut, amountIn, amountOut, quote: { amountIn, amountMiddle: h1.out, amountOut, isExceed: false } } as Trade);
    }
  }
  return best;
}

function useTradeDemo({ coinIn, coinOut, amount, byAmountIn = true }: TradeParams) {
  const pools = usePools({ limit: 100 });
  const settled = useDebounced(amount, 200);
  return useQuery({
    queryKey: ['demo-trade', coinIn, coinOut, settled?.toString(), byAmountIn, pools.data?.length],
    enabled: !!coinIn && !!coinOut && !!settled && settled > 0n && !!pools.data,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      await new Promise((r) => setTimeout(r, 220));
      return bestDemoTrade(pools.data!, { coinIn: coinIn!, coinOut: coinOut!, amount: settled!, byAmountIn });
    },
  });
}
export const useTrade = DEMO ? useTradeDemo : useTradeChain;

// ---------- transactions ----------
function useSwapDemo() {
  const [isPending, setPending] = useState(false);
  const client = useQueryClient();
  const swap = useCallback(async ({ trade }: { trade: Trade; slippageBps?: number }) => {
    setPending(true);
    try {
      await pause();
      const coinIn = trade.kind === 'direct' ? (trade.quote.a2b ? trade.quote.pool.coinTypeA : trade.quote.pool.coinTypeB) : trade.coinIn;
      const coinOut = trade.kind === 'direct' ? (trade.quote.a2b ? trade.quote.pool.coinTypeB : trade.quote.pool.coinTypeA) : trade.coinOut;
      move(coinIn, trade.amountIn, coinOut, trade.amountOut);
      void client.invalidateQueries({ queryKey: [ROOT_KEY] });
      return fakeDigest();
    } finally {
      setPending(false);
    }
  }, [client]);
  return { swap, isPending };
}
export const useSwap: () => { swap: (p: { trade: Trade; slippageBps: number }) => Promise<string>; isPending: boolean } = DEMO ? useSwapDemo : useSwapChain;

function usePositionActionsDemo(_pool: PoolRef | undefined) {
  const [isPending, setPending] = useState(false);
  const run = useCallback(async (..._args: unknown[]) => {
    setPending(true);
    try {
      await pause();
      return fakeDigest();
    } finally {
      setPending(false);
    }
  }, []);
  return useMemo(() => ({ open: run, add: run, remove: run, collect: run, close: run, burn: run, openMany: run, collectMany: run, closeMany: run, isPending }), [run, isPending]);
}
export const usePositionActions = (DEMO ? usePositionActionsDemo : usePositionActionsChain) as typeof usePositionActionsChain;

function useLivePoolDemo(id: string | undefined) {
  const pools = usePools({ limit: 100 });
  const p = pools.data?.find((x) => x.id === id);
  const data = useMemo<PoolState | undefined>(() => {
    if (!p) return undefined;
    const sqrt = BigInt(p.sqrt_price);
    const priceRaw = (Number(sqrt) / 2 ** 64) ** 2;
    return { ...ref(p), sqrtPrice: sqrt, feeRate: p.fee_rate, tickSpacing: p.tick_spacing, liquidity: 10n ** 15n, reserveA: BigInt(p.reserve_a), reserveB: BigInt(p.reserve_b), paused: false, currentTick: Math.floor(Math.log(priceRaw) / Math.log(1.0001)) };
  }, [p]);
  return { data, isPending: !data };
}
export const useLivePool = (DEMO ? useLivePoolDemo : useLivePoolChain) as unknown as (id: string | undefined) => { data: PoolState | undefined; isPending: boolean };

function usePendingRewardsDemo(pool: PoolRef | undefined, position: string | undefined) {
  const data = useMemo(() => {
    if (!pool || !position) return undefined;
    const k = parseInt(position.slice(2, 8), 16) % 1000;
    return { feeA: BigInt(1_000_000 + k * 91_337), feeB: BigInt(400_000 + k * 37_771), rewards: [BigInt(2_000_000_000 + k * 1_000_000)] };
  }, [pool, position]);
  return { data, isPending: false };
}
export const usePendingRewards = (DEMO ? usePendingRewardsDemo : usePendingRewardsChain) as unknown as (
  pool: PoolRef | undefined, position: string | undefined,
) => { data: { feeA: bigint; feeB: bigint; rewards: bigint[] } | undefined; isPending: boolean };

/** Positions opened in this browser's demo wallet. Empty outside the demo. */
export function useDemoPositions(): ApiPosition[] {
  const w = useWallet();
  return DEMO && w.connected ? w.positions : [];
}

/** Ids of positions closed in this browser's demo wallet, including seeded ones. */
export function useDemoClosed(): Set<string> {
  const w = useWallet();
  return useMemo(() => new Set(w.closed), [w.closed]);
}

export const newDemoId = () => `0x${Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('')}`;
