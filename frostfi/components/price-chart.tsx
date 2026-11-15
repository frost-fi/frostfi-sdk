'use client';

import { useCandles } from '@yetiswap/react';
import type { ApiCandle, CandleInterval } from '@yetiswap/sdk';
import { CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineStyle, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { num } from '@/lib/format';

const INTERVALS: CandleInterval[] = ['1m', '5m', '15m', '1h', '4h', '1d'];

function precision(price: number) {
  if (!price) return 4;
  const digits = Math.max(2, Math.min(10, 4 - Math.floor(Math.log10(Math.abs(price)))));
  return digits;
}

function Chart({ candles }: { candles: ApiCandle[] }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const price = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volume = useRef<ISeriesApi<'Histogram'> | null>(null);

  useEffect(() => {
    const instance = createChart(box.current!, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#7d8aa3', fontFamily: 'Geist, system-ui, sans-serif', fontSize: 12, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(255,255,255,0.04)' } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: 'rgba(255,255,255,0.22)', style: LineStyle.Dashed, labelBackgroundColor: '#1b2232' },
        horzLine: { color: 'rgba(255,255,255,0.22)', style: LineStyle.Dashed, labelBackgroundColor: '#1b2232' },
      },
    });
    price.current = instance.addSeries(CandlestickSeries, {
      upColor: '#3ddc97', downColor: '#ff5c6c', wickUpColor: '#3ddc97', wickDownColor: '#ff5c6c', borderVisible: false,
    });
    volume.current = instance.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: '' });
    volume.current.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    chart.current = instance;
    return () => instance.remove();
  }, []);

  useEffect(() => {
    const time = (c: ApiCandle) => (c.time / 1000) as UTCTimestamp;
    const last = candles[candles.length - 1]?.close ?? 1;
    const p = precision(last);
    price.current?.applyOptions({ priceFormat: { type: 'price', precision: p, minMove: 10 ** -p } });
    price.current?.setData(candles.map((c) => ({ time: time(c), open: c.open, high: c.high, low: c.low, close: c.close })));
    volume.current?.setData(candles.map((c) => ({ time: time(c), value: c.volume_usd, color: c.close >= c.open ? 'rgba(61,220,151,0.18)' : 'rgba(255,92,108,0.18)' })));
    chart.current?.timeScale().fitContent();
  }, [candles]);

  return <div ref={box} style={{ position: 'absolute', inset: 0 }} />;
}

/** Candles for a pool, priced as `base` in `quote`. `invert` flips the pool's own A-in-B price. */
export function PriceChart({ pool, base, quote, invert, height = 360 }: { pool: string; base: string; quote: string; invert: boolean; height?: number }) {
  const [interval, setInterval] = useState<CandleInterval>('15m');
  const candles = useCandles(pool, { interval, invert, limit: 300 });
  const data = useMemo(() => candles.data ?? [], [candles.data]);
  const first = data[0]?.open;
  const last = data[data.length - 1]?.close;
  const change = first && last ? last / first - 1 : undefined;
  return (
    <div className="price-chart">
      <div className="price-chart-head">
        <div>
          <div className="mute" style={{ fontSize: 13 }}>
            {base} / {quote}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <span className="mono" style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em' }}>{last != null ? num(last, 6) : '—'}</span>
            {change != null && (
              <span className={`mono ${change >= 0 ? 'up' : 'down'}`} style={{ fontSize: 13 }}>
                {change >= 0 ? '+' : ''}
                {(change * 100).toFixed(2)}%
              </span>
            )}
          </div>
        </div>
        <div className="seg">
          {INTERVALS.map((i) => (
            <button key={i} aria-pressed={i === interval} onClick={() => setInterval(i)}>
              {i}
            </button>
          ))}
        </div>
      </div>
      <div style={{ position: 'relative', height }}>
        {data.length > 0 ? <Chart candles={data} /> : <div className="chart-empty" style={{ height }}>{candles.isPending ? 'Loading chart…' : 'No trades in this window yet'}</div>}
      </div>
    </div>
  );
}
