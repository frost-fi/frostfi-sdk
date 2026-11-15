'use client';

import { useState } from 'react';
import { FrostMark } from '@/components/logo';
import { Snow } from '@/components/snow';
import { YetiRadio } from '@/components/yeti-radio';
import { useStored } from '@/lib/hooks';
import { PairChart, SwapCard } from './swap-card';

/** YetiSwap: FrostFi's swap, set in Lofi the Yeti's world. */
export function SwapView() {
  const [chart, setChart] = useStored('frostfi.swap.chart', false);
  const [playing, setPlaying] = useState(false);
  return (
    <main className={`yeti${chart ? ' with-chart' : ''}${playing ? ' playing' : ''}`}>
      <div className="yeti-scene" aria-hidden="true">
        <img className="yeti-sky" src="/brand/sky.webp" alt="" />
        <img className="yeti-flag" src="/brand/yeti-flag.webp" alt="" />
        <Snow density={0.55} wind={0.18} />
        <div className="yeti-fade" />
      </div>

      <div className="yeti-stage">
        <div className="yeti-col">
          <div className="yeti-brand">
            <h1 className="yeti-word">YetiSwap</h1>
            <span className="yeti-by"><FrostMark size={13} /> by FrostFi</span>
          </div>
          <SwapCard chartOpen={chart} onToggleChart={() => setChart(!chart)} />
          <YetiRadio onChange={setPlaying} />
        </div>
        {chart && (
          <div className="yeti-chart">
            <PairChart />
          </div>
        )}
      </div>
    </main>
  );
}
