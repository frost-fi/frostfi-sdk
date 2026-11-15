'use client';

import { TransactionError, usePool, usePoolsByCoins, useYetiSwap } from '@yetiswap/react';
import { useSwap, useTrade } from '@/lib/chain';
import { sameCoin, type ApiToken, type Trade } from '@yetiswap/sdk';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useConnectModal } from '@/components/connect';
import { ReviewModal, SettingsModal, type Stage } from '@/components/swap-modals';
import { Chart, Chevron, Flip, Info, Route, Settings } from '@/components/icons';
import { PriceChart } from '@/components/price-chart';
import { TokenButton, TokenSelect } from '@/components/token-select';
import { useToast } from '@/components/toast';
import { DEMO, txUrl } from '@/lib/env';
import { amount, feePct, num, toInput, toRaw, usd } from '@/lib/format';
import { isSui, norm, useBalances, useSlippage, useSwapSettings, useTokenList } from '@/lib/hooks';

type Side = 'in' | 'out';

function valueOf(raw: bigint | undefined, token: ApiToken | undefined): number | undefined {
  if (raw == null || !token || token.price_usd == null || token.decimals == null) return undefined;
  return (Number(raw) / 10 ** token.decimals) * token.price_usd;
}

function Detail({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="detail-row">
      <span className="dim" title={hint}>{label}</span>
      <span className="mono">{children}</span>
    </div>
  );
}

export function SwapCard({ chartOpen, onToggleChart }: { chartOpen: boolean; onToggleChart: () => void }) {
  const router = useRouter();
  const params = useSearchParams();
  const { account } = useYetiSwap();
  const openConnect = useConnectModal();
  const { push } = useToast();
  const { tokens, byType } = useTokenList();
  const balances = useBalances();
  const [chosenSlippage, setSlippage] = useSlippage();
  const [settingsState, patchSettings] = useSwapSettings();

  const [from, setFrom] = useState<string | undefined>(params.get('from') ?? undefined);
  const [to, setTo] = useState<string | undefined>(params.get('to') ?? undefined);
  const [value, setValue] = useState('');
  const [side, setSide] = useState<Side>('in');
  const [picking, setPicking] = useState<Side>();
  const [settings, setSettings] = useState(false);
  const [details, setDetails] = useState(false);
  const [confirmImpact, setConfirmImpact] = useState(false);
  const [review, setReview] = useState<{ trade: Trade; stage: Stage; error?: string; digest?: string }>();

  // Default pair: the first two verified tokens, once the list is in.
  useEffect(() => {
    if (from || to || tokens.length < 2) return;
    setFrom(tokens[0].coin_type);
    setTo(tokens[1].coin_type);
  }, [tokens, from, to]);

  // Keep the pair in the URL, so a swap can be shared or bookmarked.
  useEffect(() => {
    if (!from || !to) return;
    const q = new URLSearchParams({ from, to });
    router.replace(`/swap?${q}`, { scroll: false });
  }, [from, to, router]);

  const tIn = from ? byType.get(norm(from)) : undefined;
  const tOut = to ? byType.get(norm(to)) : undefined;
  const typed = side === 'in' ? tIn : tOut;
  const raw = typed ? toRaw(value, typed.decimals) : undefined;
  const trade = useTrade({ coinIn: from, coinOut: to, amount: raw, byAmountIn: side === 'in' });
  // With the input cleared, drop the last quote instead of showing it as kept-over data.
  const quoted = raw ? (trade.data ?? undefined) : undefined;
  // With "direct pools only", a two-hop route doesn't count.
  const t = quoted && !(settingsState.directOnly && quoted.kind === 'route') ? quoted : undefined;
  const blockedRoute = !!quoted && !t;
  const fresh = !!t && !trade.isPlaceholderData && t.amount === raw;

  const amountIn = side === 'in' ? raw : t?.amountIn;
  const amountOut = side === 'out' ? raw : t?.amountOut;
  const balIn = from ? balances.data?.[norm(from)] : undefined;
  const balOut = to ? balances.data?.[norm(to)] : undefined;

  // Price impact for a direct trade: how far the pool's price moves.
  const directPool = t?.kind === 'direct' ? t.quote.pool.id : undefined;
  const poolInfo = usePool(directPool);
  const impact = useMemo(() => {
    if (!t) return undefined;
    if (t.kind === 'direct' && poolInfo.data) {
      const before = Number(BigInt(poolInfo.data.sqrt_price));
      const after = Number(t.quote.afterSqrtPrice);
      if (!before) return undefined;
      return Math.abs(1 - (after / before) ** 2);
    }
    const vin = valueOf(t.amountIn, tIn);
    const vout = valueOf(t.amountOut, tOut);
    return vin && vout ? Math.max(0, 1 - vout / vin) : undefined;
  }, [t, poolInfo.data, tIn, tOut]);

  const rate = t && tIn && tOut && t.amountIn > 0n ? Number(toInput(t.amountOut, tOut.decimals)) / Number(toInput(t.amountIn, tIn.decimals)) : undefined;
  const [rateFlip, setRateFlip] = useState(false);
  const stable = !!tIn && !!tOut && /^USD/.test(tIn.symbol) && /^USD/.test(tOut.symbol);
  const slippage = settingsState.autoSlippage ? (stable ? 10 : 50) : chosenSlippage;
  const limit = t ? (side === 'in' ? (t.amountOut * BigInt(10_000 - slippage)) / 10_000n : (t.amountIn * BigInt(10_000 + slippage)) / 10_000n) : undefined;

  const swap = useSwap();
  const exceeded = t?.quote.isExceed;
  const insufficient = account && amountIn != null && balIn != null && amountIn > balIn;
  const highImpact = impact != null && impact > settingsState.maxImpact / 100;

  const flip = () => {
    setFrom(to);
    setTo(from);
    setSide(side === 'in' ? 'out' : 'in');
    setConfirmImpact(false);
  };

  const pick = (token: ApiToken) => {
    if (picking === 'in') {
      if (to && sameCoin(token.coin_type, to)) setTo(from);
      setFrom(token.coin_type);
    } else {
      if (from && sameCoin(token.coin_type, from)) setFrom(to);
      setTo(token.coin_type);
    }
    setPicking(undefined);
    setConfirmImpact(false);
  };

  const max = () => {
    if (balIn == null || !tIn) return;
    const reserve = BigInt(Math.round(settingsState.gasReserve * 1e9));
    const usable = isSui(tIn.coin_type) ? (balIn > reserve ? balIn - reserve : 0n) : balIn;
    setSide('in');
    setValue(toInput(usable, tIn.decimals));
  };

  const execute = async (trade: Trade) => {
    const label = `${amount(trade.amountIn, tIn?.decimals)} ${tIn?.symbol} → ${amount(trade.amountOut, tOut?.decimals)} ${tOut?.symbol}`;
    setReview((r) => (r ? { ...r, stage: 'wallet', error: undefined } : r));
    // The demo has no wallet popup, so show the settle step after a beat.
    const settle = DEMO ? setTimeout(() => setReview((r) => (r?.stage === 'wallet' ? { ...r, stage: 'pending' } : r)), 650) : undefined;
    const toastId = review ? undefined : push({ kind: 'pending', title: 'Confirm in your wallet', body: label });
    try {
      const digest = await swap.swap({ trade, slippageBps: slippage });
      setReview((r) => (r ? { ...r, stage: 'done', digest } : r));
      if (toastId != null) push({ kind: 'success', title: 'Swap complete', body: label, href: txUrl(digest) }, toastId);
      setValue('');
      setConfirmImpact(false);
    } catch (e) {
      const message = e instanceof TransactionError ? e.message : String(e);
      const rejected = /reject|cancel|denied/i.test(message);
      if (rejected) setReview((r) => (r ? { ...r, stage: 'review' } : r));
      else setReview((r) => (r ? { ...r, stage: 'error', error: message } : r));
      if (toastId != null) push({ kind: 'error', title: rejected ? 'Swap cancelled' : 'Swap failed', body: rejected ? undefined : message }, toastId);
    } finally {
      clearTimeout(settle);
    }
  };

  const submit = (trade: Trade) => {
    // Expert mode skips the review, unless the trade trips the price impact guard.
    if (settingsState.expert && !highImpact) return void execute(trade);
    setReview({ trade, stage: 'review' });
  };

  let action: { label: string; disabled?: boolean; onClick?: () => void; tone?: 'warn' } = { label: 'Swap', disabled: true };
  if (!account) action = { label: 'Connect wallet', onClick: openConnect };
  else if (!tIn || !tOut) action = { label: 'Select a token', disabled: true };
  else if (!raw) action = { label: 'Enter an amount', disabled: true };
  else if (trade.isPending || (trade.isFetching && !fresh)) action = { label: 'Finding the best price…', disabled: true };
  else if (blockedRoute) action = { label: 'No direct pool · turn off in settings', disabled: true };
  else if (!t) action = { label: 'No route for this pair', disabled: true };
  else if (exceeded) action = { label: 'Not enough liquidity', disabled: true };
  else if (insufficient) action = { label: `Not enough ${tIn.symbol}`, disabled: true };
  else if (swap.isPending) action = { label: 'Swapping…', disabled: true };
  else action = { label: highImpact ? `Review · ${(impact! * 100).toFixed(1)}% impact` : settingsState.expert ? 'Swap' : 'Review swap', onClick: () => submit(t), tone: highImpact ? 'warn' : undefined };

  const shownIn = side === 'in' ? value : amountIn != null && tIn ? toInput(amountIn, tIn.decimals) : '';
  const shownOut = side === 'out' ? value : amountOut != null && tOut ? toInput(amountOut, tOut.decimals) : '';
  const loadingOther = !!raw && trade.isFetching && !fresh;

  return (
    <div className="swap-card">
      <div className="swap-card-head">
        <div className="swap-tabs">
          <span className="on">Swap</span>
        </div>
        <div style={{ display: 'flex', gap: 2, position: 'relative' }}>
          <button className={`icon-btn${chartOpen ? ' active' : ''}`} onClick={onToggleChart} aria-label="Toggle chart" title="Chart">
            <Chart />
          </button>
          <button className="icon-btn" onClick={() => setSettings((s) => !s)} aria-label="Settings" title="Settings">
            <Settings />
          </button>
          {!settingsState.autoSlippage && <span className="slip-badge mono">{slippage / 100}%</span>}
        </div>
      </div>

      <div className={`swap-box${side === 'in' ? ' typing' : ''}`}>
        <div className="swap-box-top">
          <span className="dim">You pay</span>
          {account && tIn && (
            <span className="bal">
              Balance <span className="mono">{balIn != null ? amount(balIn, tIn.decimals) : '…'}</span>
              {balIn != null && balIn > 0n && <button onClick={max}>Max</button>}
            </span>
          )}
        </div>
        <div className="swap-box-mid">
          <input
            className={`amount-input${side === 'out' && loadingOther ? ' loading' : ''}`}
            inputMode="decimal"
            placeholder="0"
            value={shownIn}
            onChange={(e) => {
              const v = e.target.value.replace(',', '.');
              if (!/^\d*\.?\d*$/.test(v)) return;
              setSide('in');
              setValue(v);
              setConfirmImpact(false);
            }}
          />
          <TokenButton token={tIn} onClick={() => setPicking('in')} />
        </div>
        <div className="swap-box-bot mono mute">{usd(valueOf(amountIn, tIn))}</div>
      </div>

      <div className="flip-wrap">
        <button className="flip" onClick={flip} aria-label="Switch tokens">
          <Flip size={18} />
        </button>
      </div>

      <div className={`swap-box${side === 'out' ? ' typing' : ''}`}>
        <div className="swap-box-top">
          <span className="dim">You receive</span>
          {account && tOut && (
            <span className="bal">
              Balance <span className="mono">{balOut != null ? amount(balOut, tOut.decimals) : '…'}</span>
            </span>
          )}
        </div>
        <div className="swap-box-mid">
          <input
            className={`amount-input${side === 'in' && loadingOther ? ' loading' : ''}`}
            inputMode="decimal"
            placeholder="0"
            value={shownOut}
            onChange={(e) => {
              const v = e.target.value.replace(',', '.');
              if (!/^\d*\.?\d*$/.test(v)) return;
              setSide('out');
              setValue(v);
              setConfirmImpact(false);
            }}
          />
          <TokenButton token={tOut} onClick={() => setPicking('out')} />
        </div>
        <div className="swap-box-bot mono mute">
          {usd(valueOf(amountOut, tOut))}
          {impact != null && impact > 0.001 && fresh && (
            <span className={impact > 0.05 ? 'down' : impact > 0.01 ? '' : 'mute'} style={{ marginLeft: 6, color: impact > 0.01 && impact <= 0.05 ? 'var(--warn)' : undefined }}>
              (−{(impact * 100).toFixed(2)}%)
            </span>
          )}
        </div>
      </div>

      {t && tIn && tOut && rate != null && (
        <div className="swap-details">
          <button className="detail-summary" onClick={() => setDetails((d) => !d)} aria-expanded={details}>
            <span
              className="mono"
              onClick={(e) => {
                e.stopPropagation();
                setRateFlip((f) => !f);
              }}
              title="Flip the price"
            >
              {rateFlip ? `1 ${tOut.symbol} = ${num(1 / rate, 6)} ${tIn.symbol}` : `1 ${tIn.symbol} = ${num(rate, 6)} ${tOut.symbol}`}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }} className="dim">
              {t.kind === 'direct' ? <span className="chip">{feePct(t.feeRate)} fee</span> : <span className="chip chip-ice">2 hops</span>}
              <Chevron size={16} style={{ transform: details ? 'rotate(180deg)' : undefined, transition: 'transform .15s' }} />
            </span>
          </button>
          {details && (
            <div className="detail-body">
              <Detail label={side === 'in' ? 'Minimum received' : 'Maximum sold'} hint="After your max slippage. The swap reverts past this.">
                {limit != null ? `${amount(limit, side === 'in' ? tOut.decimals : tIn.decimals)} ${side === 'in' ? tOut.symbol : tIn.symbol}` : '—'}
              </Detail>
              <Detail label="Price impact">{impact != null ? `${(impact * 100).toFixed(2)}%` : '—'}</Detail>
              {t.kind === 'direct' && (
                <Detail label="Pool fee" hint="Fees change with volatility. This is the rate right now.">
                  {amount(t.quote.feeAmount, tIn.decimals)} {tIn.symbol} · {feePct(t.feeRate)}
                </Detail>
              )}
              <Detail label="Max slippage">{slippage / 100}%</Detail>
              <div className="detail-row">
                <span className="dim" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Route size={15} /> Route
                </span>
                <span className="route">
                  {t.kind === 'direct' ? (
                    <>
                      {tIn.symbol} <i /> {tOut.symbol}
                    </>
                  ) : (
                    <>
                      {tIn.symbol} <i /> {byType.get(norm(t.coinMiddle))?.symbol ?? '…'} <i /> {tOut.symbol}
                    </>
                  )}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {highImpact && fresh && (
        <div className="impact-warn">
          This trade moves the price by {(impact! * 100).toFixed(1)}%. You will get noticeably less than the market rate.
        </div>
      )}

      <button className={`btn btn-ice btn-lg swap-go${action.tone === 'warn' ? ' warn' : ''}`} disabled={action.disabled} onClick={action.onClick}>
        {swap.isPending && <span className="spinner" />}
        {action.label}
      </button>

      {picking && <TokenSelect onSelect={pick} onClose={() => setPicking(undefined)} exclude={picking === 'in' ? to : from} selected={picking === 'in' ? from : to} />}
      {settings && <SettingsModal slippage={slippage} onSlippage={setSlippage} settings={settingsState} onSettings={patchSettings} onClose={() => setSettings(false)} />}
      {review && tIn && tOut && (
        <ReviewModal
          trade={review.trade}
          tIn={tIn}
          tOut={tOut}
          middle={review.trade.kind === 'route' ? byType.get(norm(review.trade.coinMiddle)) : undefined}
          side={side}
          slippage={slippage}
          impact={impact}
          highImpact={highImpact}
          stage={review.stage}
          error={review.error}
          digestUrl={review.digest ? txUrl(review.digest) : undefined}
          onConfirm={() => void execute(review.trade)}
          onClose={() => review.stage !== 'wallet' && review.stage !== 'pending' && setReview(undefined)}
        />
      )}
    </div>
  );
}

/** The chart beside the swap card: the deepest pool for the pair, priced as what you receive in what you pay. */
export function PairChart() {
  const params = useSearchParams();
  const from = params.get('from') ?? undefined;
  const to = params.get('to') ?? undefined;
  const { byType } = useTokenList();
  const pools = usePoolsByCoins(from, to);
  const pool = useMemo(() => [...(pools.data ?? [])].sort((a, b) => (b.tvl_usd ?? 0) - (a.tvl_usd ?? 0))[0], [pools.data]);
  if (!from || !to) return null;
  const tIn = byType.get(norm(from));
  const tOut = byType.get(norm(to));
  if (!pool) {
    return <div className="chart-empty" style={{ height: 420 }}>{pools.isPending ? 'Loading…' : 'No direct pool for this pair. Swaps route through two pools.'}</div>;
  }
  const outIsA = sameCoin(pool.token_a.coin_type, to);
  return <PriceChart pool={pool.id} base={tOut?.symbol ?? '?'} quote={tIn?.symbol ?? '?'} invert={!outIsA} height={380} light />;
}
