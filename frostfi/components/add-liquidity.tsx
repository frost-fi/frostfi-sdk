'use client';

import { TransactionError, useDepth, useYetiSwap } from '@yetiswap/react';
import { fullRangeTicks, getLiquidityForAmount, priceToTick, type ApiPool, type ApiPosition } from '@yetiswap/sdk';
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { demoWallet, newDemoId, useLivePool, usePositionActions } from '@/lib/chain';
import { DEMO, txUrl } from '@/lib/env';
import { amount as fmtAmount, num, tickPrice, toInput, toRaw, usd } from '@/lib/format';
import { norm, useBalances, useSlippage } from '@/lib/hooks';
import { useConnectModal } from './connect';
import { Alert, Check } from './icons';
import { Modal } from './modal';
import { TokenIcon } from './token-icon';
import { useToast } from './toast';

/**
 * Meteora-style liquidity on a CLMM. The range is cut into bins and each bin becomes its own position.
 * Bins below the price hold only the quote token (B), bins above hold only the base token (A), and the
 * bin around the price holds both, so a strategy's shape is exactly what lands on-chain.
 */
type Strategy = 'spot' | 'curve' | 'bidask';
const STRATEGIES: { key: Strategy; name: string; hint: string; shape: number[] }[] = [
  { key: 'spot', name: 'Spot', hint: 'Even across the range. Works in most markets.', shape: [1, 1, 1, 1, 1, 1, 1] },
  { key: 'curve', name: 'Curve', hint: 'Most liquidity at the price. Best for calm, ranging markets.', shape: [0.25, 0.5, 0.82, 1, 0.82, 0.5, 0.25] },
  { key: 'bidask', name: 'Bid-Ask', hint: 'Weighted to the edges. Buys dips and sells rips.', shape: [1, 0.72, 0.42, 0.2, 0.42, 0.72, 1] },
];
const RANGES = [
  { label: '±2%', w: 0.02 }, { label: '±5%', w: 0.05 }, { label: '±10%', w: 0.1 }, { label: '±25%', w: 0.25 }, { label: '±50%', w: 0.5 },
];

const align = (t: number, s: number) => Math.round(t / s) * s;
const ticksFor = (ratio: number) => Math.log(ratio) / Math.log(1.0001);

interface Bin { lower: number; upper: number; side: 'A' | 'B' | 'AB'; weight: number; amountA: bigint; amountB: bigint }

function weight(strategy: Strategy, d: number) {
  if (strategy === 'curve') return Math.exp(-3.2 * d * d) + 0.04;
  if (strategy === 'bidask') return 0.15 + d * d * 0.85 + d * 0.15;
  return 1;
}

export function AddLiquidity({ pool }: { pool: ApiPool }) {
  const { account } = useYetiSwap();
  const openConnect = useConnectModal();
  const { push } = useToast();
  const live = useLivePool(pool.id);
  const depth = useDepth(pool.id);
  const balances = useBalances();
  const [slippage] = useSlippage();
  const ref = useMemo(() => ({ id: pool.id, coinTypeA: pool.token_a.coin_type, coinTypeB: pool.token_b.coin_type }), [pool]);
  const actions = usePositionActions(ref);

  const A = pool.token_a, B = pool.token_b;
  const dA = A.decimals ?? 0, dB = B.decimals ?? 0;
  const spacing = pool.tick_spacing;
  const full = fullRangeTicks(spacing);
  const current = live.data?.currentTick;

  const [strategy, setStrategy] = useState<Strategy>('spot');
  const [bins, setBins] = useState(7);
  const [rangeW, setRangeW] = useState<number | 'full' | 'custom'>(0.1);
  const [range, setRange] = useState<{ lower: number; upper: number }>();
  const [amtA, setAmtA] = useState('');
  const [amtB, setAmtB] = useState('');
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');
  const [run, setRun] = useState<{ bins: Bin[]; done: number; value: number; error?: string; finished?: boolean }>();

  // Start from ±10% around the price once the pool is read.
  useEffect(() => {
    if (current == null || range) return;
    applyWidth(0.1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  function applyWidth(w: number | 'full') {
    if (current == null) return;
    setRangeW(w);
    if (w === 'full') {
      setRange({ lower: full.tickLower, upper: full.tickUpper });
      setBins(1);
      return;
    }
    let lower = align(current + ticksFor(1 - w), spacing);
    let upper = align(current + ticksFor(1 + w), spacing);
    if (upper - lower < spacing * 2) { lower -= spacing; upper += spacing; }
    setRange({ lower: Math.max(full.tickLower, lower), upper: Math.min(full.tickUpper, upper) });
  }

  const isFull = !!range && range.lower <= full.tickLower && range.upper >= full.tickUpper;
  const maxBins = range ? Math.max(1, Math.min(15, Math.floor((range.upper - range.lower) / spacing))) : 1;
  const nBins = isFull ? 1 : Math.min(bins, maxBins);

  useEffect(() => {
    if (!range) return;
    setMinText(isFull ? '0' : num(tickPrice(range.lower, dA, dB), 6).replace(/,/g, ''));
    setMaxText(isFull ? '∞' : num(tickPrice(range.upper, dA, dB), 6).replace(/,/g, ''));
  }, [range, isFull, dA, dB]);

  const commit = (which: 'lower' | 'upper', text: string) => {
    if (!range) return;
    setRangeW('custom');
    try {
      const t = Math.max(full.tickLower, Math.min(full.tickUpper, priceToTick(text, dA, dB, spacing)));
      const next = { ...range, [which]: t };
      if (next.upper - next.lower < spacing) which === 'lower' ? (next.upper = next.lower + spacing) : (next.lower = next.upper - spacing);
      setRange(next);
    } catch {
      setRange({ ...range });
    }
  };

  // Cut the range into bins, weight them by strategy, and share each token across its side.
  const typedA = toRaw(amtA, dA) ?? 0n;
  const typedB = toRaw(amtB, dB) ?? 0n;
  const plan = useMemo<Bin[]>(() => {
    if (!range || current == null || !live.data) return [];
    const width = Math.max(spacing, Math.ceil((range.upper - range.lower) / nBins / spacing) * spacing);
    const raw: Omit<Bin, 'amountA' | 'amountB'>[] = [];
    const span = Math.max(range.upper - current, current - range.lower, 1);
    for (let i = 0; i < nBins; i++) {
      const lower = range.lower + i * width;
      const upper = i === nBins - 1 ? range.upper : Math.min(range.upper, lower + width);
      if (upper <= lower) break;
      const side: Bin['side'] = upper <= current ? 'B' : lower > current ? 'A' : 'AB';
      const d = Math.min(1, Math.abs((lower + upper) / 2 - current) / span);
      raw.push({ lower, upper, side, weight: weight(strategy, d) });
    }
    const wA = raw.reduce((s, b) => s + (b.side === 'A' ? b.weight : b.side === 'AB' ? b.weight / 2 : 0), 0) || 1;
    const wB = raw.reduce((s, b) => s + (b.side === 'B' ? b.weight : b.side === 'AB' ? b.weight / 2 : 0), 0) || 1;
    return raw.map((b) => {
      const shareA = b.side === 'A' ? b.weight / wA : b.side === 'AB' ? b.weight / 2 / wA : 0;
      const shareB = b.side === 'B' ? b.weight / wB : b.side === 'AB' ? b.weight / 2 / wB : 0;
      let amountA = BigInt(Math.floor(Number(typedA) * shareA));
      let amountB = BigInt(Math.floor(Number(typedB) * shareB));
      // The active bin takes both tokens in the pool's own ratio: size it from whichever side binds.
      if (b.side === 'AB') {
        try {
          const byA = amountA > 0n ? getLiquidityForAmount(live.data!.sqrtPrice, b.lower, b.upper, amountA, true) : undefined;
          const byB = amountB > 0n ? getLiquidityForAmount(live.data!.sqrtPrice, b.lower, b.upper, amountB, false) : undefined;
          const pick = byA && byB ? (byA.liquidity < byB.liquidity ? byA : byB) : (byA ?? byB);
          if (pick) { amountA = pick.amountA; amountB = pick.amountB; }
        } catch {}
      }
      return { ...b, amountA, amountB };
    });
  }, [range, current, live.data, nBins, strategy, typedA, typedB, spacing]);

  const sideA = plan.some((b) => b.side !== 'B');
  const sideB = plan.some((b) => b.side !== 'A');
  const needA = plan.reduce((s, b) => s + b.amountA, 0n);
  const needB = plan.reduce((s, b) => s + b.amountB, 0n);
  const balA = balances.data?.[norm(A.coin_type)];
  const balB = balances.data?.[norm(B.coin_type)];
  const value = (Number(needA) / 10 ** dA) * (A.price_usd ?? 0) + (Number(needB) / 10 ** dB) * (B.price_usd ?? 0);
  const funded = plan.filter((b) => b.amountA > 0n || b.amountB > 0n);
  // Capital efficiency of a range against full range: 1 / (1 - (pl/pu)^(1/4)).
  const efficiency = range && !isFull ? 1 / (1 - (1.0001 ** (range.lower - range.upper)) ** 0.25) : 1;

  const execute = async () => {
    const list = funded;
    setRun({ bins: list, done: 0, value });
    try {
      // Every bin opens in one transaction: one wallet approval, and either all positions open or none do.
      const digest = await actions.openMany(
        list.map((b) => ({ tickLower: b.lower, tickUpper: b.upper, amount: b.amountA > 0n ? b.amountA : b.amountB, fixAmountA: b.amountA > 0n, slippageBps: slippage })),
      );
      if (DEMO) {
        const opened = list.map((b): ApiPosition => {
          const v = (Number(b.amountA) / 10 ** dA) * (A.price_usd ?? 0) + (Number(b.amountB) / 10 ** dB) * (B.price_usd ?? 0);
          return {
            id: newDemoId(), pool_id: pool.id, owner: account!, tick_lower: b.lower, tick_upper: b.upper, liquidity: BigInt(Math.round(v * 1e9)).toString(),
            status: 'open', opened_at: Date.now(), group: digest, burned_position_id: null, in_range: b.side === 'AB', amount_a: b.amountA.toString(), amount_b: b.amountB.toString(), value_usd: v,
          };
        });
        demoWallet.addPositions(opened, { [A.coin_type]: needA, [B.coin_type]: needB });
      }
      setRun((r) => (r ? { ...r, done: list.length, finished: true } : r));
      setAmtA('');
      setAmtB('');
    } catch (e) {
      const message = e instanceof TransactionError ? e.message : String(e);
      setRun((r) => (r ? { ...r, error: /reject|cancel|denied/i.test(message) ? 'Cancelled in your wallet.' : message } : r));
    }
  };

  let action: { label: string; disabled?: boolean; onClick?: () => void } = {
    label: funded.length > 1 ? `Add liquidity · ${funded.length} positions` : 'Add liquidity', onClick: execute,
  };
  if (!account) action = { label: 'Connect wallet', onClick: openConnect };
  else if (pool.paused) action = { label: 'Pool is paused', disabled: true };
  else if (!live.data) action = { label: 'Reading the pool…', disabled: true };
  else if (funded.length === 0) action = { label: 'Enter an amount', disabled: true };
  else if ((balA != null && needA > balA) || (balB != null && needB > balB)) action = { label: 'Not enough balance', disabled: true };
  else if (actions.isPending) action = { label: 'Adding…', disabled: true };

  const deposit = (isA: boolean) => {
    const t = isA ? A : B;
    const enabled = isA ? sideA : sideB;
    const val = isA ? amtA : amtB;
    const bal = isA ? balA : balB;
    const need = isA ? needA : needB;
    const typed = isA ? typedA : typedB;
    return (
      <div className={`deposit${enabled ? '' : ' locked'}`}>
        <div className="top">
          <input
            inputMode="decimal"
            placeholder="0"
            value={enabled ? val : ''}
            disabled={!enabled}
            onChange={(e) => {
              const v = e.target.value.replace(',', '.');
              if (!/^\d*\.?\d*$/.test(v)) return;
              (isA ? setAmtA : setAmtB)(v);
            }}
          />
          <span className="tok-label"><TokenIcon symbol={t.symbol} icon={t.icon_url} coinType={t.coin_type} size={22} />{t.symbol}</span>
        </div>
        <div className="bot mute">
          <span>
            {!enabled ? `No ${t.symbol} bins in this range` : need > 0n && need !== typed ? `Uses ${fmtAmount(need, t.decimals)}` : usd((Number(need) / 10 ** (t.decimals ?? 0)) * (t.price_usd ?? 0))}
          </span>
          {account && bal != null && (
            <span>
              Balance <span className="mono">{fmtAmount(bal, t.decimals)}</span>{' '}
              {enabled && bal > 0n && <button onClick={() => (isA ? setAmtA : setAmtB)(toInput(bal, t.decimals))}>Max</button>}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="card lb">
      <div className="card-head">
        <h3>Add liquidity</h3>
        <span className="mute" style={{ fontSize: 12.5 }}>{B.symbol} per {A.symbol}</span>
      </div>
      <div className="lp-form">
        <div className="lb-section">
          <span className="lb-label">1 · Deposit</span>
          {deposit(true)}
          {deposit(false)}
        </div>

        <div className="lb-section">
          <span className="lb-label">2 · Strategy</span>
          <div className="lb-strats">
            {STRATEGIES.map((s) => (
              <button key={s.key} className={`lb-strat${strategy === s.key ? ' on' : ''}`} onClick={() => setStrategy(s.key)} title={s.hint}>
                <span className="lb-shape" aria-hidden="true">
                  {s.shape.map((h, i) => <i key={i} className={i < 3 ? 'b' : i > 3 ? 'a' : 'ab'} style={{ height: `${h * 100}%` }} />)}
                </span>
                <b>{s.name}</b>
              </button>
            ))}
          </div>
          <p className="lb-hint">{STRATEGIES.find((s) => s.key === strategy)!.hint}</p>
        </div>

        <div className="lb-section">
          <div className="lb-row">
            <span className="lb-label">3 · Price range</span>
            <span className="lb-eff mono" title="How much harder this capital works than the same deposit at full range">{isFull ? 'Full range' : `${num(efficiency, 3)}× capital efficiency`}</span>
          </div>
          <div className="range-presets lb-ranges">
            {RANGES.map((r) => <button key={r.label} aria-pressed={rangeW === r.w} onClick={() => applyWidth(r.w)} disabled={current == null}>{r.label}</button>)}
            <button aria-pressed={rangeW === 'full'} onClick={() => applyWidth('full')} disabled={current == null}>Full</button>
          </div>
          {range && current != null && !isFull && (
            <RangeChart pool={pool} depth={depth.data} current={current} range={range} plan={plan} spacing={spacing} onRange={(r) => { setRangeW('custom'); setRange(r); }} />
          )}
          <div className="range-inputs">
            {(['lower', 'upper'] as const).map((which) => (
              <div key={which} className="range-input">
                <span className="label">{which === 'lower' ? 'Min price' : 'Max price'}</span>
                <input
                  value={which === 'lower' ? minText : maxText}
                  onChange={(e) => (which === 'lower' ? setMinText : setMaxText)(e.target.value)}
                  onBlur={(e) => commit(which, e.target.value.trim())}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                  disabled={isFull}
                />
                {range && current != null && !isFull && (
                  <span className={`mono ${which === 'lower' ? 'down' : 'up'}`} style={{ fontSize: 11.5 }}>
                    {(((1.0001 ** ((which === 'lower' ? range.lower : range.upper) - current)) - 1) * 100).toFixed(2)}%
                  </span>
                )}
              </div>
            ))}
          </div>
          {!isFull && (
            <div className="lb-bins">
              <div className="lb-row">
                <span className="dim">Positions (bins)</span>
                <b className="mono">{nBins}</b>
              </div>
              <input type="range" min={1} max={maxBins} value={nBins} onChange={(e) => setBins(Number(e.target.value))} />
              <span className="mute" style={{ fontSize: 12 }}>Each bin is its own position, so you can close or rebalance parts of the range later.</span>
            </div>
          )}
        </div>

        {funded.length > 0 && (
          <div className="lb-summary">
            <div className="detail-row"><span className="dim">Deposit value</span><span className="mono">{usd(value)}</span></div>
            <div className="detail-row"><span className="dim">Positions</span><span className="mono">{funded.length}</span></div>
            <div className="detail-row"><span className="dim">Est. fee APR</span><span className="mono up">{pool.fee_apr != null ? `≈ ${num(Math.min(5, pool.fee_apr * Math.sqrt(efficiency) * 0.6) * 100, 3)}%` : '—'}</span></div>
          </div>
        )}

        <button className="btn btn-ice btn-lg" disabled={action.disabled} onClick={action.onClick}>
          {actions.isPending && <span className="spinner" />}
          {action.label}
        </button>
        <p className="mute" style={{ fontSize: 12, margin: 0 }}>
          Each position is sized with your {slippage / 100}% slippage. If the price moves more than that first, that position reverts and only the network fee is spent.
        </p>
      </div>

      {run && (
        <Modal title={run.finished ? '' : 'Creating positions'} onClose={() => (run.finished || run.error) && setRun(undefined)} width={440}>
          <div className="lb-run">
            {run.finished ? (
              <div className="review-result">
                <span className="result-icon ok"><Check size={30} /></span>
                <h3>{run.bins.length > 1 ? `${run.bins.length} positions opened` : 'Position opened'}</h3>
                <p className="dim" style={{ margin: 0 }}>{A.symbol} / {B.symbol} · {usd(run.value)} · {STRATEGIES.find((s) => s.key === strategy)!.name}</p>
                <div className="review-result-actions">
                  <a className="btn btn-line" href="/portfolio">View positions</a>
                  <button className="btn btn-ice" onClick={() => setRun(undefined)}>Done</button>
                </div>
              </div>
            ) : (
              <>
                <div className={`lb-run-bar${!run.done && !run.error ? " busy" : ""}`}><i style={{ width: `${(run.done / run.bins.length) * 100}%` }} /></div>
                <div className="lb-run-list">
                  {run.bins.map((b, i) => {
                    const state = run.error ? 'bad' : i < run.done ? 'done' : 'active';
                    return (
                      <div key={i} className={`lb-run-item ${state}`}>
                        <span className="step-dot">{state === 'done' ? <Check size={13} /> : state === 'active' ? <span className="spinner" /> : <Alert size={13} />}</span>
                        <span className="mono">{num(tickPrice(b.lower, dA, dB), 5)} – {num(tickPrice(b.upper, dA, dB), 5)}</span>
                        <span className={`chip ${b.side === 'A' ? 'chip-ice' : b.side === 'B' ? 'lb-chip-b' : 'chip-up'}`}>{b.side === 'AB' ? `${A.symbol}+${B.symbol}` : b.side === 'A' ? A.symbol : B.symbol}</span>
                      </div>
                    );
                  })}
                </div>
                {run.error ? (
                  <>
                    <p className="review-error">{run.error}</p>
                    <button className="btn btn-line btn-lg" onClick={() => setRun(undefined)}>Close</button>
                  </>
                ) : (
                  <p className="mute" style={{ fontSize: 12.5, margin: '4px 0 0' }}>{DEMO ? 'Simulated: no wallet prompt in the demo.' : `One approval opens all ${run.bins.length > 1 ? `${run.bins.length} positions` : 'of it'}. Either every position opens or none do.`}</p>
                )}
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Pool liquidity behind your planned bins, with draggable range handles. */
function RangeChart({
  pool, depth, current, range, plan, spacing, onRange,
}: {
  pool: ApiPool; depth?: { ticks: { tick: number; liquidity: string }[] }; current: number; range: { lower: number; upper: number }; plan: Bin[]; spacing: number;
  onRange: (r: { lower: number; upper: number }) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<'lower' | 'upper'>();
  // View window: the range plus some air on both sides, kept centred on the price where possible.
  const half = Math.max(current - range.lower, range.upper - current) * 1.5 + spacing * 4;
  const lo = current - half, hi = current + half;
  const x = (t: number) => ((t - lo) / (hi - lo)) * 100;
  const pool_ = useMemo(() => {
    const ticks = (depth?.ticks ?? []).filter((t) => t.tick >= lo - spacing * 20 && t.tick <= hi);
    const max = Math.max(1, ...ticks.map((t) => Number(t.liquidity)));
    return ticks.map((t, i) => ({ left: x(t.tick), width: x(ticks[i + 1]?.tick ?? t.tick + spacing * 4) - x(t.tick), h: Number(t.liquidity) / max }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depth, lo, hi, spacing]);
  const maxW = Math.max(1e-9, ...plan.map((b) => b.weight));

  const move = (e: RPointerEvent) => {
    if (!drag || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const t = align(lo + ((e.clientX - r.left) / r.width) * (hi - lo), spacing);
    if (drag === 'lower') onRange({ lower: Math.min(t, range.upper - spacing), upper: range.upper });
    else onRange({ lower: range.lower, upper: Math.max(t, range.lower + spacing) });
  };

  return (
    <div
      ref={box}
      className="lb-chart"
      onPointerMove={move}
      onPointerUp={() => setDrag(undefined)}
      onPointerLeave={() => setDrag(undefined)}
    >
      {pool_.map((b, i) => <i key={i} className="lb-pool" style={{ left: `${b.left}%`, width: `${Math.max(0.2, b.width - 0.15)}%`, height: `${b.h * 70}%` }} />)}
      {plan.map((b, i) => (
        <i
          key={`p${i}`}
          className={`lb-bin ${b.side === 'A' ? 'a' : b.side === 'B' ? 'b' : 'ab'}`}
          style={{ left: `${x(b.lower)}%`, width: `${Math.max(0.4, x(b.upper) - x(b.lower) - 0.4)}%`, height: `${18 + (b.weight / maxW) * 72}%` }}
        />
      ))}
      <i className="lb-now" style={{ left: `${x(current)}%` }}><span className="mono">{num(tickPrice(current, pool.token_a.decimals, pool.token_b.decimals), 5)}</span></i>
      {(['lower', 'upper'] as const).map((which) => (
        <button
          key={which}
          className="lb-handle"
          style={{ left: `${x(range[which])}%` }}
          onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setDrag(which); }}
          aria-label={which === 'lower' ? 'Drag the min price' : 'Drag the max price'}
        />
      ))}
    </div>
  );
}
