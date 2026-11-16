'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Page, PoolRef, PoolState, Trade } from '@yetiswap/sdk';
import { DEFAULT_SLIPPAGE_BPS, buildBurnPosition, decodeError, sameCoin } from '@yetiswap/sdk';
import type { Transaction } from '@mysten/sui/transactions';
import { useEffect, useState } from 'react';
import { ROOT_KEY, queries } from './queries.js';
import type { CandlesOptions, PoolsOptions } from './queries.js';
import { useYetiSwap } from './provider.js';

const LIVE = 5_000;
const CANDLES = 15_000;
// The indexer is a few seconds behind a transaction, so lists are fetched again once it has caught up.
const INDEXER_LAG = 2_500;

export function useStats() {
  const { api } = useYetiSwap();
  return useQuery({ ...queries.stats(api), refetchInterval: LIVE * 3 });
}

export function useDailyStats(days?: number) {
  const { api } = useYetiSwap();
  return useQuery(queries.dailyStats(api, days));
}

export function usePools(options: PoolsOptions = {}) {
  const { api } = useYetiSwap();
  return useQuery({ ...queries.pools(api, options), refetchInterval: LIVE * 3, placeholderData: keepPreviousData });
}

export function usePool(id: string | undefined) {
  const { api } = useYetiSwap();
  return useQuery({ ...queries.pool(api, id ?? ''), enabled: !!id, refetchInterval: LIVE * 3 });
}

export function usePoolsByCoins(coinA: string | undefined, coinB: string | undefined) {
  const { api } = useYetiSwap();
  return useQuery({ ...queries.poolsByCoins(api, coinA ?? '', coinB ?? ''), enabled: !!coinA && !!coinB });
}

export function useCandles(pool: string | undefined, options: CandlesOptions) {
  const { api } = useYetiSwap();
  return useQuery({ ...queries.candles(api, pool ?? '', options), enabled: !!pool, refetchInterval: CANDLES, placeholderData: keepPreviousData });
}

export function usePoolHistory(pool: string | undefined, days?: number) {
  const { api } = useYetiSwap();
  return useQuery({ ...queries.poolHistory(api, pool ?? '', days), enabled: !!pool });
}

export function useDepth(pool: string | undefined) {
  const { api } = useYetiSwap();
  return useQuery({ ...queries.depth(api, pool ?? ''), enabled: !!pool, refetchInterval: LIVE * 3 });
}

export function usePoolSwaps(pool: string | undefined, page?: Page) {
  const { api } = useYetiSwap();
  return useQuery({ ...queries.poolSwaps(api, pool ?? '', page), enabled: !!pool, refetchInterval: LIVE });
}

export function useAccountSwaps(page?: Page) {
  const { api, account } = useYetiSwap();
  return useQuery({ ...queries.accountSwaps(api, account ?? '', page), enabled: !!account });
}

export function useFeeHistory(pool: string | undefined, page?: Page) {
  const { api } = useYetiSwap();
  return useQuery({ ...queries.feeHistory(api, pool ?? '', page), enabled: !!pool });
}

export function useTokens(page?: Page) {
  const { api } = useYetiSwap();
  return useQuery(queries.tokens(api, page));
}

export function useVerifiedTokens() {
  const { api } = useYetiSwap();
  return useQuery(queries.verifiedTokens(api));
}

export function usePositions(page?: Page) {
  const { api, account } = useYetiSwap();
  return useQuery({ ...queries.positions(api, account ?? '', page), enabled: !!account, refetchInterval: LIVE });
}

/** A pool read straight from the chain. Use this for anything going into a transaction. */
export function useLivePool(id: string | undefined) {
  const { sdk } = useYetiSwap();
  return useQuery({
    queryKey: [ROOT_KEY, 'chain', 'pool', id],
    queryFn: () => sdk.getPool(id!),
    enabled: !!id,
    staleTime: 2_000,
    refetchInterval: LIVE,
  });
}

/** What a position can collect right now, from the contract. */
export function usePendingRewards(pool: PoolRef | undefined, position: string | undefined) {
  const { sdk } = useYetiSwap();
  return useQuery({
    queryKey: [ROOT_KEY, 'chain', 'pending', pool?.id, position],
    queryFn: () => sdk.getPendingRewards({ pool: pool!, position: position! }),
    enabled: !!pool && !!position,
    staleTime: 3_000,
    refetchInterval: LIVE * 2,
  });
}

/** Delays a fast-changing value, so typing an amount doesn't simulate on every key press. */
export function useDebounced<T>(value: T, delayMs = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

export interface TradeParams {
  coinIn: string | undefined;
  coinOut: string | undefined;
  /** Raw units. Leave undefined while the input is empty or invalid. */
  amount: bigint | undefined;
  byAmountIn?: boolean;
}

/**
 * The best trade for an amount, kept fresh while the user decides. Debounced, and the last quote stays on screen
 * while a new one loads. Check `isPlaceholderData` before letting a user act on it.
 */
export function useTrade({ coinIn, coinOut, amount, byAmountIn = true }: TradeParams) {
  const { sdk } = useYetiSwap();
  const settled = useDebounced(amount);
  const ready = !!coinIn && !!coinOut && !sameCoin(coinIn, coinOut) && !!settled && settled > 0n;
  return useQuery({
    // A bigint can't go in a query key: keys are hashed as JSON.
    queryKey: [ROOT_KEY, 'chain', 'trade', coinIn, coinOut, settled?.toString(), byAmountIn],
    queryFn: async () => (await sdk.bestTrade({ coinIn: coinIn!, coinOut: coinOut!, amount: settled!, byAmountIn })) ?? null,
    enabled: ready,
    staleTime: 2_000,
    refetchInterval: 8_000,
    placeholderData: keepPreviousData,
  });
}

/** A failed transaction, with the contract's reason in plain language where there is one. */
export class TransactionError extends Error {
  constructor(
    message: string,
    readonly contractError?: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'TransactionError';
  }
}

/**
 * Sends any transaction the SDK builds. On success it refreshes everything, and again once the indexer has caught up,
 * so the screen never shows the old state as final.
 */
export function useTransaction() {
  const { execute, sdk } = useYetiSwap();
  const client = useQueryClient();
  return useMutation({
    mutationKey: [ROOT_KEY, 'transaction'],
    mutationFn: async (build: () => Transaction | Promise<Transaction>) => {
      if (!execute) throw new TransactionError('Connect a wallet first.');
      try {
        const { digest } = await execute(await build());
        const result = await sdk.client.core.waitForTransaction({ digest });
        // A transaction can land and still abort, which costs gas but changes nothing.
        if (result.FailedTransaction) {
          const { error } = result.FailedTransaction.status;
          throw new Error(error ? JSON.stringify(error) : 'the transaction failed');
        }
        return digest;
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        const reason = decodeError(text);
        throw new TransactionError(reason?.message ?? text, reason?.name, { cause: error });
      }
    },
    onSuccess: () => {
      const refresh = () => client.invalidateQueries({ queryKey: [ROOT_KEY] });
      void refresh();
      setTimeout(refresh, INDEXER_LAG);
    },
  });
}

export interface SwapRequest {
  trade: Trade;
  /** Defaults to the trade's own; must match it if given. */
  amount?: bigint;
  byAmountIn?: boolean;
  slippageBps?: number;
  partner?: string;
}

export function useSwap() {
  const { sdk, account } = useYetiSwap();
  const transaction = useTransaction();
  return {
    ...transaction,
    swap: ({ trade, amount, byAmountIn, slippageBps = DEFAULT_SLIPPAGE_BPS, partner }: SwapRequest) => {
      if (!account) return Promise.reject(new TransactionError('Connect a wallet first.'));
      return transaction.mutateAsync(() => sdk.buildTrade(trade, { byAmountIn, amount, sender: account, slippageBps, partner }));
    },
  };
}

interface Range {
  tickLower: number;
  tickUpper: number;
  slippageBps?: number;
}

/** Position actions. Each reads the pool from the chain first, so its limits are never stale. */
export function usePositionActions(pool: PoolRef | undefined) {
  const { sdk } = useYetiSwap();
  const transaction = useTransaction();
  const live = async (): Promise<PoolState> => {
    if (!pool) throw new TransactionError('No pool selected.');
    return sdk.getPool(pool.id);
  };
  return {
    ...transaction,
    open: (params: Range & { amount: bigint; fixAmountA: boolean }) =>
      transaction.mutateAsync(async () => sdk.buildOpenPosition(await live(), params)),
    add: (params: Range & { position: string; amount: bigint; fixAmountA: boolean }) =>
      transaction.mutateAsync(async () => sdk.buildAddLiquidity(await live(), params)),
    remove: (params: Range & { position: string; liquidity: bigint }) =>
      transaction.mutateAsync(async () => sdk.buildRemoveLiquidity(await live(), params)),
    collect: (params: { position: string; rewardCoins?: string[] }) =>
      transaction.mutateAsync(async () => sdk.buildCollect(await live(), params)),
    close: (params: Range & { position: string; liquidity: bigint; rewardCoins?: string[] }) =>
      transaction.mutateAsync(async () => sdk.buildClosePosition(await live(), params)),
    /** Opens one position per range in a single transaction: one wallet approval for a multi-bin deposit. */
    openMany: (ranges: (Range & { amount: bigint; fixAmountA: boolean })[]) =>
      transaction.mutateAsync(async () => sdk.buildOpenPositions(await live(), ranges)),
    collectMany: (params: { positions: string[]; rewardCoins?: string[] }) =>
      transaction.mutateAsync(async () => sdk.buildCollectMany(await live(), params)),
    /** Closes several positions in a single transaction. */
    closeMany: (params: { positions: { position: string; tickLower: number; tickUpper: number; liquidity: bigint }[]; rewardCoins?: string[]; slippageBps?: number }) =>
      transaction.mutateAsync(async () => sdk.buildClosePositions(await live(), params)),
    burn: (position: string) => transaction.mutateAsync(async () => buildBurnPosition(sdk.config, { pool: await live(), position })),
  };
}
