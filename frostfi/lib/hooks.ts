'use client';

import { useTokens, useVerifiedTokens } from '@yetiswap/react';
import type { ApiToken } from '@yetiswap/sdk';
import { normalizeStructTag } from '@mysten/sui/utils';
import { useCallback, useEffect, useMemo, useState } from 'react';

export const norm = (t: string) => {
  try {
    return normalizeStructTag(t);
  } catch {
    return t;
  }
};

const SUI_TYPE = norm('0x2::sui::SUI');

/** Tokens the app knows: verified ones first, then the rest the indexer has seen. */
export function useTokenList() {
  const verified = useVerifiedTokens();
  const all = useTokens({ limit: 500 });
  return useMemo(() => {
    const seen = new Map<string, ApiToken>();
    for (const t of [...(verified.data ?? []), ...(all.data ?? [])]) {
      const key = norm(t.coin_type);
      if (!seen.has(key)) seen.set(key, t);
    }
    return { tokens: [...seen.values()], byType: seen, loading: verified.isPending && all.isPending };
  }, [verified.data, verified.isPending, all.data, all.isPending]);
}

export const isSui = (coinType: string) => norm(coinType) === SUI_TYPE;

/** A setting kept in this browser. Falls back to the default when storage is unavailable. */
export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw != null) setValue(JSON.parse(raw) as T);
    } catch {}
  }, [key]);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {}
    },
    [key],
  );
  return [value, set];
}

/** Slippage in basis points. */
export const useSlippage = () => useStored<number>('frostfi.slippage', 50);

export { useBalances } from './chain';

export interface SwapSettings {
  /** Slippage picks itself: tighter for stable pairs. */
  autoSlippage: boolean;
  /** Only trade through a single pool. */
  directOnly: boolean;
  /** Price impact, in percent, above which a swap needs an extra confirmation. */
  maxImpact: number;
  /** Swap straight from the card, without the review step. */
  expert: boolean;
  /** SUI kept back for gas when using Max, in SUI. */
  gasReserve: number;
}
export const DEFAULT_SWAP_SETTINGS: SwapSettings = { autoSlippage: true, directOnly: false, maxImpact: 5, expert: false, gasReserve: 0.05 };
export function useSwapSettings(): [SwapSettings, (patch: Partial<SwapSettings>) => void] {
  const [s, set] = useStored<SwapSettings>('frostfi.swap.settings', DEFAULT_SWAP_SETTINGS);
  const merged = { ...DEFAULT_SWAP_SETTINGS, ...s };
  return [merged, (patch) => set({ ...merged, ...patch })];
}

/** Coin types picked recently in the token selector, newest first. */
export const useRecentTokens = () => useStored<string[]>('frostfi.tokens.recent', []);
