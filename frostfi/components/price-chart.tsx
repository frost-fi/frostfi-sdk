'use client';

import { useCandles } from '@yetiswap/react';
import type { ApiCandle, CandleInterval } from '@yetiswap/sdk';
import type { Chart as KChart, DeepPartial, KLineData, Period, Styles } from 'klinecharts';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { num } from '@/lib/format';

const INTERVALS: CandleInterval[] = ['1m', '5m', '15m', '1h', '4h', '1d'];
const PERIOD: Record<CandleInterval, Period> = {
  '1m': { type: 'minute', span: 1 },
  '5m': { type: 'minute', span: 5 },
  '15m': { type: 'minute', span: 15 },
  '1h': { type: 'hour', span: 1 },
  '4h': { type: 'hour', span: 4 },
  '1d': { type: 'day', span: 1 },
} as Record<CandleInterval, Period>;

/** Indicators drawn over the candles, and ones that get a pane of their own. */
const MAIN = ['MA', 'EMA', 'BOLL', 'SAR'] as const;
const SUB = ['VOL', 'MACD', 'RSI', 'KDJ'] as const;

const TOOLS: { name: string; label: string; icon: ReactNode }[] = [
  { name: 'segment', label: 'Trend line', icon: <path d="M5 19 19 5" /> },
  { name: 'rayLine', label: 'Ray', icon: <><path d="M5 19 20 4" /><circle cx="5" cy="19" r="1.6" /></> },
  { name: 'horizontalStraightLine', label: 'Horizontal line', icon: <path d="M3 12h18" /> },
  { name: 'parallelStraightLine', label: 'Parallel channel', icon: <path d="M4 16 16 4M8 20 20 8" /> },
  { name: 'fibonacciLine', label: 'Fibonacci retracement', icon: <path d="M3 5h18M3 10h18M3 14h18M3 19h18" /> },
  { name: 'priceLine', label: 'Price line', icon: <><path d="M3 15h12" /><path d="M15 12h6v6h-6z" /></> },
  { name: 'simpleAnnotation', label: 'Note', icon: <><path d="M5 5h14v10H9l-4 4z" /></> },
];

function precision(price: number) {
  if (!price) return 4;
  return Math.max(2, Math.min(10, 4 - Math.floor(Math.log10(Math.abs(price)))));
}

const toBar = (c: ApiCandle): KLineData => ({ timestamp: c.time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume_usd });

function theme(light: boolean): DeepPartial<Styles> {
  const up = '#298dff', down = '#ff5468';
  const text = light ? '#535c8c' : '#7d8799';
  const grid = light ? 'rgba(28,32,82,0.06)' : 'rgba(255,255,255,0.045)';
  const axis = light ? 'rgba(28,32,82,0.12)' : 'rgba(255,255,255,0.08)';
  const label = light ? '#1c2052' : '#1b2232';
  const font = 'Geist, system-ui, sans-serif';
  return {
    grid: { horizontal: { color: grid }, vertical: { color: grid } },
    candle: {
      bar: { upColor: up, downColor: down, noChangeColor: text, upBorderColor: up, downBorderColor: down, noChangeBorderColor: text, upWickColor: up, downWickColor: down, noChangeWickColor: text },
      area: { lineColor: up, lineSize: 2, backgroundColor: [{ offset: 0, color: 'rgba(41,141,255,0.02)' }, { offset: 1, color: 'rgba(41,141,255,0.28)' }] },
      priceMark: {
        high: { color: text, textFamily: font },
        low: { color: text, textFamily: font },
        last: { upColor: up, downColor: down, line: { style: 'dashed', dashedValue: [4, 4] }, text: { family: font, borderRadius: 2 } },
      },
      tooltip: {
        showRule: 'always',
        title: { show: false },
        legend: { color: text, size: 11, family: font, marginLeft: 8, marginTop: 6 },
      },
    },
    indicator: {
      ohlc: { upColor: 'rgba(41,141,255,0.55)', downColor: 'rgba(255,84,104,0.5)', noChangeColor: text },
      bars: [{ upColor: 'rgba(41,141,255,0.45)', downColor: 'rgba(255,84,104,0.4)', noChangeColor: text }],
      lines: [{ color: '#ffb547' }, { color: '#8fd0ff' }, { color: '#b38cff' }, { color: '#34d399' }, { color: '#ff7ab6' }],
      tooltip: { title: { color: text, size: 11, family: font }, legend: { color: text, size: 11, family: font } },
      lastValueMark: { text: { family: font } },
    },
    xAxis: { axisLine: { color: axis }, tickLine: { color: axis }, tickText: { color: text, family: font, size: 11 } },
    yAxis: { axisLine: { color: axis }, tickLine: { color: axis }, tickText: { color: text, family: font, size: 11 } },
    separator: { color: axis, activeBackgroundColor: 'rgba(41,141,255,0.15)' },
    crosshair: {
      horizontal: { line: { color: light ? 'rgba(28,32,82,0.35)' : 'rgba(255,255,255,0.25)' }, text: { backgroundColor: label, borderColor: label, family: font } },
      vertical: { line: { color: light ? 'rgba(28,32,82,0.35)' : 'rgba(255,255,255,0.25)' }, text: { backgroundColor: label, borderColor: label, family: font } },
    },
    overlay: {
      line: { color: up },
      point: { color: up, borderColor: 'rgba(41,141,255,0.35)', activeColor: up, activeBorderColor: 'rgba(41,141,255,0.35)' },
      rect: { color: 'rgba(41,141,255,0.12)', borderColor: up },
      polygon: { color: 'rgba(41,141,255,0.12)', borderColor: up },
      text: { color: light ? '#1c2052' : '#fff', family: font },
    },
  };
}

function Btn({ on, onClick, title, children }: { on?: boolean; onClick: () => void; title?: string; children: ReactNode }) {
  return (
    <button className={`kc-btn${on ? ' on' : ''}`} onClick={onClick} title={title} aria-pressed={on}>
      {children}
    </button>
  );
}

/** Candles for a pool, priced as `base` in `quote`. `invert` flips the pool's own A-in-B price. */
export function PriceChart({ pool, base, quote, invert, height = 420, light = false }: { pool: string; base: string; quote: string; invert: boolean; height?: number; light?: boolean }) {
  const [interval, setInterval] = useState<CandleInterval>('15m');
  const [type, setType] = useState<'candle_solid' | 'area'>('candle_solid');
  const [main, setMain] = useState<string[]>(['MA']);
  const [sub, setSub] = useState<string[]>(['VOL']);
  const [full, setFull] = useState(false);
  const [ready, setReady] = useState(false);
  const candles = useCandles(pool, { interval, invert, limit: 500 });
  const data = useMemo(() => candles.data ?? [], [candles.data]);

  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<KChart | null>(null);
  const bars = useRef<KLineData[]>([]);
  const live = useRef<((b: KLineData) => void) | null>(null);
  const key = useRef('');

  // KLineChart touches `window` on import, so load it in the browser only.
  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | undefined;
    void import('klinecharts').then(({ init, dispose }) => {
      if (disposed || !box.current) return;
      const c = init(box.current, { styles: theme(light), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })!;
      c.setDataLoader({
        getBars: ({ type: t, callback }) => callback(t === 'init' ? bars.current : [], false),
        subscribeBar: ({ callback }) => { live.current = callback; },
        unsubscribeBar: () => { live.current = null; },
      });
      chart.current = c;
      ro = new ResizeObserver(() => c.resize());
      ro.observe(box.current);
      setReady(true);
      const el = box.current;
      return () => dispose(el);
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      if (box.current && chart.current) void import('klinecharts').then(({ dispose }) => box.current && dispose(box.current));
      chart.current = null;
      setReady(false);
    };
  }, [light]);

  // New pool, interval or direction: reload everything. Same series: just push the latest bar.
  useEffect(() => {
    const c = chart.current;
    if (!c || !ready || data.length === 0) return;
    const next = data.map(toBar);
    const k = `${pool}|${interval}|${invert}`;
    const p = precision(next[next.length - 1].close);
    if (k !== key.current) {
      key.current = k;
      bars.current = next;
      c.setSymbol({ ticker: k, pricePrecision: p, volumePrecision: 2 });
      c.setPeriod(PERIOD[interval]);
      c.resetData();
      return;
    }
    const prev = bars.current;
    bars.current = next;
    if (!live.current) return;
    const lastPrev = prev[prev.length - 1]?.timestamp ?? 0;
    for (const b of next) if (b.timestamp >= lastPrev) live.current(b);
  }, [data, pool, interval, invert, ready]);

  useEffect(() => { chart.current?.setStyles({ candle: { type } }); }, [type, ready]);

  useEffect(() => {
    const c = chart.current;
    if (!c || !ready) return;
    for (const name of MAIN) {
      const has = c.getIndicators({ name, paneId: 'candle_pane' }).length > 0;
      if (main.includes(name) && !has) c.createIndicator({ name, paneId: 'candle_pane' }, true);
      if (!main.includes(name) && has) c.removeIndicator({ name, paneId: 'candle_pane' });
    }
    for (const name of SUB) {
      const has = c.getIndicators({ name }).some((i) => i.paneId !== 'candle_pane');
      if (sub.includes(name) && !has) c.createIndicator(name);
      if (!sub.includes(name) && has) c.removeIndicator({ name });
    }
  }, [main, sub, ready]);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === wrap.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggle = (list: string[], set: (v: string[]) => void, name: string) => set(list.includes(name) ? list.filter((x) => x !== name) : [...list, name]);
  const first = data[0]?.open;
  const last = data[data.length - 1]?.close;
  const change = first && last ? last / first - 1 : undefined;

  return (
    <div ref={wrap} className={`kc${full ? ' kc-full' : ''}${light ? ' kc-light' : ''}`}>
      <div className="price-chart-head">
        <div>
          <div className="mute" style={{ fontSize: 13 }}>{base} / {quote}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <span className="mono" style={{ fontSize: 28, fontWeight: 500, letterSpacing: '-0.04em' }}>{last != null ? num(last, 6) : '—'}</span>
            {change != null && (
              <span className={`mono ${change >= 0 ? 'up' : 'down'}`} style={{ fontSize: 13 }}>
                {change >= 0 ? '+' : ''}{(change * 100).toFixed(2)}%
              </span>
            )}
          </div>
        </div>
        <div className="seg">
          {INTERVALS.map((i) => (
            <button key={i} aria-pressed={i === interval} onClick={() => setInterval(i)}>{i}</button>
          ))}
        </div>
      </div>

      <div className="kc-bar">
        <div className="kc-group">
          <Btn on={type === 'candle_solid'} onClick={() => setType('candle_solid')} title="Candles">
            <svg viewBox="0 0 24 24"><path d="M8 4v16M16 4v16" /><rect x="5.5" y="8" width="5" height="7" /><rect x="13.5" y="6" width="5" height="9" /></svg>
          </Btn>
          <Btn on={type === 'area'} onClick={() => setType('area')} title="Line">
            <svg viewBox="0 0 24 24"><path d="M3 17l5-6 4 3 8-9" /></svg>
          </Btn>
        </div>
        <div className="kc-group">
          {MAIN.map((n) => <Btn key={n} on={main.includes(n)} onClick={() => toggle(main, setMain, n)} title={`${n} on price`}>{n}</Btn>)}
          <span className="kc-sep" />
          {SUB.map((n) => <Btn key={n} on={sub.includes(n)} onClick={() => toggle(sub, setSub, n)} title={`${n} pane`}>{n}</Btn>)}
        </div>
        <div className="kc-group">
          {TOOLS.map((t) => (
            <Btn key={t.name} onClick={() => chart.current?.createOverlay(t.name)} title={t.label}>
              <svg viewBox="0 0 24 24">{t.icon}</svg>
            </Btn>
          ))}
          <Btn onClick={() => chart.current?.removeOverlay()} title="Clear drawings">
            <svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></svg>
          </Btn>
        </div>
        <div className="kc-group kc-end">
          <Btn onClick={() => (full ? document.exitFullscreen() : wrap.current?.requestFullscreen())} title={full ? 'Exit full screen' : 'Full screen'}>
            <svg viewBox="0 0 24 24">{full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}</svg>
          </Btn>
        </div>
      </div>

      <div className="kc-stage" style={{ height: full ? undefined : height }}>
        <div ref={box} className="kc-canvas" />
        {data.length === 0 && (
          <div className="chart-empty kc-empty">{candles.isPending ? 'Loading chart…' : 'No trades in this window yet'}</div>
        )}
      </div>
    </div>
  );
}
