import { useEffect, useRef } from 'react';
import { CandlestickSeries, ColorType, HistogramSeries, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
import type { ApiCandle } from '@yetiswap/sdk';

export function CandleChart({ candles }: { candles: ApiCandle[] }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const price = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volume = useRef<ISeriesApi<'Histogram'> | null>(null);

  useEffect(() => {
    const instance = createChart(box.current!, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#8b98a9' },
      grid: { vertLines: { color: '#1b2330' }, horzLines: { color: '#1b2330' } },
      timeScale: { timeVisible: true },
    });
    price.current = instance.addSeries(CandlestickSeries, { upColor: '#3ddc97', downColor: '#ff6b6b', wickUpColor: '#3ddc97', wickDownColor: '#ff6b6b', borderVisible: false, priceFormat: { type: 'price', precision: 6, minMove: 0.000001 } });
    volume.current = instance.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: '' });
    volume.current.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    chart.current = instance;
    return () => instance.remove();
  }, []);

  useEffect(() => {
    const time = (c: ApiCandle) => (c.time / 1000) as UTCTimestamp;
    price.current?.setData(candles.map((c) => ({ time: time(c), open: c.open, high: c.high, low: c.low, close: c.close })));
    volume.current?.setData(candles.map((c) => ({ time: time(c), value: c.volume_usd, color: c.close >= c.open ? '#1f6e50' : '#7a3a3a' })));
    chart.current?.timeScale().fitContent();
  }, [candles]);

  return <div className="chart" ref={box} data-testid="candles" />;
}
