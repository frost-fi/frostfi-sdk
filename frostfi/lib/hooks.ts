'use client';

import { useQuery } from '@tanstack/react-query';
import { ROOT_KEY, useTokens, useVerifiedTokens, useYetiSwap } from '@yetiswap/react';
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

/** Every coin the connected wallet holds, by normalized coin type. Raw units. */
export function useBalances() {
  const { sdk, account } = useYetiSwap();
  return useQuery({
    // Under ROOT_KEY, so a finished transaction refreshes it with everything else.
    queryKey: [ROOT_KEY, 'chain', 'balances', account],
    enabled: !!account,
    refetchInterval: 15_000,
    queryFn: async () => {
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
