'use client';

import { Paw } from '@/components/icons';
import { useStored } from '@/lib/hooks';
import { PairChart, SwapCard } from './swap-card';

export function SwapView() {
  const [chart, setChart] = useStored('frostfi.swap.chart', false);
  return (
    <main className="swap-page">
      <div className="aurora" aria-hidden="true" />
      <div className={`swap-stage${chart ? ' with-chart' : ''}`}>
        <div className="swap-layout">
          {chart && (
            <div className="swap-chart">
              <PairChart />
            </div>
          )}
          <div className="swap-col">
            <SwapCard chartOpen={chart} onToggleChart={() => setChart(!chart)} />
            <p className="swap-powered">
              <Paw size={13} /> Routed by <b>YetiSwap</b><span className="hide-sm"> · best price across direct and two-hop routes</span>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
