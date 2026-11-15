'use client';

import { LofiScene } from '@/components/lofi-scene';
import { useStored } from '@/lib/hooks';
import { PairChart, SwapCard } from './swap-card';

export function SwapView() {
  const [chart, setChart] = useStored('frostfi.swap.chart', false);
  return (
    <main className="swap-page">
      <LofiScene />
      <div className={`swap-stage${chart ? ' with-chart' : ''}`}>
        <div className="swap-title">
          <h1 className="display">YetiSwap</h1>
          <p>The best price across direct and two-hop routes, in one transaction.</p>
        </div>
        <div className="swap-layout">
          {chart && (
            <div className="swap-chart">
              <PairChart />
            </div>
          )}
          <SwapCard chartOpen={chart} onToggleChart={() => setChart(!chart)} />
        </div>
      </div>
    </main>
  );
}
