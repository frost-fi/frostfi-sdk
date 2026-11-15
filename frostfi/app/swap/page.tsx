import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SwapView } from './swap-view';
import './swap.css';

export const metadata: Metadata = { title: 'YetiSwap' };

export default function Page() {
  return (
    <Suspense>
      <SwapView />
    </Suspense>
  );
}
