'use client';

import { TransactionError, useYetiSwap } from '@yetiswap/react';
import { useLivePool, usePositionActions } from '@/lib/chain';
import { fullRangeTicks, getLiquidityForAmount, priceToTick, type ApiPool } from '@yetiswap/sdk';
import { useEffect, useMemo, useState } from 'react';
import { txUrl } from '@/lib/env';
import { amount as fmtAmount, num, tickPrice, toInput, toRaw, usd } from '@/lib/format';
import { norm, useBalances, useSlippage } from '@/lib/hooks';
import { useConnectModal } from './connect';
import { TokenIcon } from './token-icon';
import { useToast } from './toast';

type Preset = 'full' | 'wide' | 'mid' | 'narrow' | 'custom';
const PRESETS: { key: Exclude<Preset, 'custom'>; label: string; width?: number }[] = [
  { key: 'full', label: 'Full' },
  { key: 'wide', label: '±50%', width: 0.5 },
  { key: 'mid', label: '±15%', width: 0.15 },
  { key: 'narrow', label: '±5%', width: 0.05 },
];

function align(tick: number, spacing: number) {
  return Math.round(tick / spacing) * spacing;
}

export function AddLiquidity({ pool }: { pool: ApiPool }) {
  const { account } = useYetiSwap();
  const openConnect = useConnectModal();
  const { push } = useToast();
  const live = useLivePool(pool.id);
  const balances = useBalances();
  const [slippage] = useSlippage();
  const ref = useMemo(() => ({ id: pool.id, coinTypeA: pool.token_a.coin_type, coinTypeB: pool.token_b.coin_type }), [pool]);
  const actions = usePositionActions(ref);

  const spacing = pool.tick_spacing;
  const full = fullRangeTicks(spacing);
  const dA = pool.token_a.decimals ?? 0;
  const dB = pool.token_b.decimals ?? 0;
  const currentTick = live.data?.currentTick;

  const [preset, setPreset] = useState<Preset>('full');
  const [ticks, setTicks] = useState<{ lower: number; upper: number }>({ lower: full.tickLower, upper: full.tickUpper });
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');
  const [value, setValue] = useState('');
  const [fixA, setFixA] = useState(true);

  const applyPreset = (p: Exclude<Preset, 'custom'>) => {
    setPreset(p);
    const width = PRESETS.find((x) => x.key === p)!.width;
    if (!width || currentTick == null) {
      setTicks({ lower: full.tickLower, upper: full.tickUpper });
      return;
    }
    // A price ratio r is log(r)/log(1.0001) ticks away.
    const down = Math.log(1 - width) / Math.log(1.0001);
    const up = Math.log(1 + width) / Math.log(1.0001);
    let lower = Math.max(full.tickLower, align(currentTick + down, spacing));
    let upper = Math.min(full.tickUpper, align(currentTick + up, spacing));
    if (upper <= lower) upper = lower + spacing;
    setTicks({ lower, upper });
  };

  // Show the chosen range as prices; the full range reads as 0 and ∞.
  useEffect(() => {
    setMinText(ticks.lower <= full.tickLower ? '0' : num(tickPrice(ticks.lower, dA, dB), 6).replace(/,/g, ''));
    setMaxText(ticks.upper >= full.tickUpper ? '∞' : num(tickPrice(ticks.upper, dA, dB), 6).replace(/,/g, ''));
  }, [ticks, full.tickLower, full.tickUpper, dA, dB]);

  const commit = (which: 'lower' | 'upper', text: string) => {
    setPreset('custom');
    if (text === '0' && which === 'lower') return setTicks((t) => ({ ...t, lower: full.tickLower }));
    if ((text === '∞' || text === '') && which === 'upper') return setTicks((t) => ({ ...t, upper: full.tickUpper }));
    try {
      const tick = Math.max(full.tickLower, Math.min(full.tickUpper, priceToTick(text, dA, dB, spacing)));
      setTicks((t) => {
        const next = { ...t, [which]: tick };
        if (next.upper <= next.lower) which === 'lower' ? (next.upper = next.lower + spacing) : (next.lower = next.upper - spacing);
        return next;
      });
    } catch {
      setTicks((t) => ({ ...t }));
    }
  };

  const nudge = (which: 'lower' | 'upper', dir: 1 | -1) => {
    setPreset('custom');
    setTicks((t) => {
      const v = Math.max(full.tickLower, Math.min(full.tickUpper, t[which] + dir * spacing));
      const next = { ...t, [which]: v };
      return next.upper > next.lower ? next : t;
    });
  };

  // What the deposit needs on the other side, from the live price.
  const below = currentTick != null && currentTick < ticks.lower; // range above the price: only A
  const above = currentTick != null && currentTick >= ticks.upper; // range below the price: only B
  const fixedA = below ? true : above ? false : fixA;
  const typedRaw = toRaw(value, fixedA ? dA : dB);
  const quote = useMemo(() => {
    if (!live.data || !typedRaw) return undefined;
    try {
      return getLiquidityForAmount(live.data.sqrtPrice, ticks.lower, ticks.upper, typedRaw, fixedA);
    } catch {
      return undefined;
    }
  }, [live.data, typedRaw, ticks, fixedA]);

  const needA = quote?.amountA;
  const needB = quote?.amountB;
  const balA = balances.data?.[norm(pool.token_a.coin_type)];
  const balB = balances.data?.[norm(pool.token_b.coin_type)];
  const short = account && ((needA != null && balA != null && needA > balA) || (needB != null && balB != null && needB > balB));
  const valueUsd = (needA != null && pool.token_a.price_usd != null ? (Number(needA) / 10 ** dA) * pool.token_a.price_usd : 0) + (needB != null && pool.token_b.price_usd != null ? (Number(needB) / 10 ** dB) * pool.token_b.price_usd : 0);

  const submit = async () => {
    if (!typedRaw) return;
    const label = `${pool.token_a.symbol} / ${pool.token_b.symbol}`;
    const id = push({ kind: 'pending', title: 'Confirm in your wallet', body: `Open a ${label} position` });
    try {
      const digest = await actions.open({ tickLower: ticks.lower, tickUpper: ticks.upper, amount: typedRaw, fixAmountA: fixedA, slippageBps: slippage });
      push({ kind: 'success', title: 'Position opened', body: `${label} · ${usd(valueUsd)}`, href: txUrl(digest) }, id);
      setValue('');
    } catch (e) {
      const message = e instanceof TransactionError ? e.message : String(e);
      const rejected = /reject|cancel|denied/i.test(message);
      push({ kind: 'error', title: rejected ? 'Cancelled' : 'Could not open the position', body: rejected ? undefined : message }, id);
    }
  };

  // The range drawn on a log scale around the current price.
  const viz = useMemo(() => {
    if (currentTick == null) return undefined;
    const isFull = ticks.lower <= full.tickLower && ticks.upper >= full.tickUpper;
    const span = isFull ? 1 : Math.max(Math.abs(ticks.lower - currentTick), Math.abs(ticks.upper - currentTick)) * 1.6 + spacing;
    const pos = (t: number) => (isFull ? (t <= full.tickLower ? 0 : 100) : Math.max(0, Math.min(100, 50 + ((t - currentTick) / span) * 50)));
    return { left: isFull ? 0 : pos(ticks.lower), right: isFull ? 100 : pos(ticks.upper), now: isFull ? 50 : pos(currentTick) };
  }, [currentTick, ticks, full.tickLower, full.tickUpper, spacing]);

  let action: { label: string; disabled?: boolean; onClick?: () => void } = { label: 'Add liquidity', onClick: submit };
  if (!account) action = { label: 'Connect wallet', onClick: openConnect };
  else if (pool.paused) action = { label: 'Pool is paused', disabled: true };
  else if (!typedRaw) action = { label: 'Enter an amount', disabled: true };
  else if (!quote) action = { label: 'Reading the pool…', disabled: true };
  else if (short) action = { label: 'Not enough balance', disabled: true };
  else if (actions.isPending) action = { label: 'Adding…', disabled: true };

  const side = (isA: boolean) => {
    const token = isA ? pool.token_a : pool.token_b;
    const locked = isA ? above : below;
    const typing = fixedA === isA;
    const shown = typing ? value : (isA ? needA : needB) != null ? toInput((isA ? needA : needB)!, isA ? dA : dB) : '';
    const bal = isA ? balA : balB;
    return (
      <div className={`deposit${locked ? ' locked' : ''}`}>
        <div className="top">
          <input
            inputMode="decimal"
            placeholder="0"
            value={locked ? '0' : shown}
            disabled={locked}
            onChange={(e) => {
              const v = e.target.value.replace(',', '.');
              if (!/^\d*\.?\d*$/.test(v)) return;
              setFixA(isA);
              setValue(v);
            }}
          />
          <span className="tok-label">
            <TokenIcon symbol={token.symbol} icon={token.icon_url} coinType={token.coin_type} size={22} />
            {token.symbol}
          </span>
        </div>
        <div className="bot mute">
          <span>{locked ? 'Not needed for this range' : ''}</span>
          {account && bal != null && (
            <span>
              Balance <span className="mono">{fmtAmount(bal, token.decimals)}</span>{' '}
              {!locked && bal > 0n && (
                <button onClick={() => { setFixA(isA); setValue(toInput(bal, token.decimals)); }}>Max</button>
              )}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="card">
      <div className="card-head">
        <h3>Add liquidity</h3>
        <span className="mute" style={{ fontSize: 12.5 }}>
          Price in {pool.token_b.symbol} per {pool.token_a.symbol}
        </span>
      </div>
      <div className="lp-form">
        <div className="range-presets">
          {PRESETS.map((p) => (
            <button key={p.key} aria-pressed={preset === p.key} onClick={() => applyPreset(p.key)} disabled={p.width != null && currentTick == null}>
              {p.label}
            </button>
          ))}
        </div>
        {viz && (
          <div className="range-viz" aria-hidden="true">
            <div className="band" style={{ left: `${viz.left}%`, width: `${Math.max(0.6, viz.right - viz.left)}%` }} />
            <div className="now" style={{ left: `${viz.now}%` }} />
          </div>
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
              />
              <div className="row">
                <button onClick={() => nudge(which, -1)} aria-label={`Lower the ${which === 'lower' ? 'min' : 'max'} price`}>−</button>
                <span className="mute" style={{ fontSize: 11.5 }}>{pool.token_b.symbol} per {pool.token_a.symbol}</span>
                <button onClick={() => nudge(which, 1)} aria-label={`Raise the ${which === 'lower' ? 'min' : 'max'} price`}>+</button>
              </div>
            </div>
          ))}
        </div>
        {(below || above) && (
          <div className="notice">
            The price is outside this range, so the position starts with only {below ? pool.token_a.symbol : pool.token_b.symbol} and earns nothing until the price moves into it.
          </div>
        )}
        {side(true)}
        {side(false)}
        {valueUsd > 0 && (
          <div className="detail-row" style={{ fontSize: 13.5, padding: '0 4px' }}>
            <span className="dim">Deposit value</span>
            <span className="mono">{usd(valueUsd)}</span>
          </div>
        )}
        <button className="btn btn-ice btn-lg" disabled={action.disabled} onClick={action.onClick}>
          {actions.isPending && <span className="spinner" />}
          {action.label}
        </button>
        <p className="mute" style={{ fontSize: 12, margin: 0 }}>
          The deposit is sized with your {slippage / 100}% slippage. If the price moves more than that first, the transaction reverts and only the network fee is spent.
        </p>
      </div>
    </div>
  );
}
