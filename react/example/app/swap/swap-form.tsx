'use client';

import { useSwap, useTrade } from '@yetiswap/react';
import { parseAmount } from '@yetiswap/sdk';
import { useMemo, useState } from 'react';

export function SwapForm({ coinIn, coinOut }: { coinIn: string; coinOut: string }) {
  const [value, setValue] = useState('1');
  const amount = useMemo(() => { try { return parseAmount(value, 9); } catch { return undefined; } }, [value]);
  const trade = useTrade({ coinIn, coinOut, amount });
  const swap = useSwap();
  const ready = trade.data && amount && !trade.isPlaceholderData;
  return (
    <>
      <input data-testid="amount" value={value} onChange={(e) => setValue(e.target.value)} />
      <p data-testid="quote">{trade.isFetching && !trade.data ? 'Quoting' : trade.data ? `${trade.data.kind} ${trade.data.amountOut}` : 'No quote'}</p>
      <button data-testid="submit" disabled={!ready || swap.isPending} onClick={() => swap.swap({ trade: trade.data!, amount: amount! }).catch(() => {})}>Swap</button>
      <p data-testid="result">{swap.isSuccess ? `done ${swap.data}` : swap.error ? `failed: ${swap.error.message}` : ''}</p>
    </>
  );
}
