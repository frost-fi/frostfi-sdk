'use client';

import type { ApiToken, Trade } from '@yetiswap/sdk';
import { useState, type ReactNode } from 'react';
import { amount, feePct, num, toInput, usd } from '@/lib/format';
import type { SwapSettings } from '@/lib/hooks';
import { Alert, ArrowDown, Bolt, Check, External, Info, Route } from './icons';
import { Modal } from './modal';
import { TokenIcon } from './token-icon';

// ---------- settings ----------

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button className={`toggle${on ? ' on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <i />
    </button>
  );
}

function Setting({ title, hint, children, stack }: { title: string; hint: string; children: ReactNode; stack?: boolean }) {
  return (
    <div className={`setting${stack ? " setting-stack" : ""}`}>
      <div className="setting-text">
        <b>{title}</b>
        <span>{hint}</span>
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

export function SettingsModal({
  slippage, onSlippage, settings, onSettings, onClose,
}: { slippage: number; onSlippage: (bps: number) => void; settings: SwapSettings; onSettings: (p: Partial<SwapSettings>) => void; onClose: () => void }) {
  const [custom, setCustom] = useState(settings.autoSlippage || [10, 50, 100].includes(slippage) ? '' : (slippage / 100).toString());
  const [advanced, setAdvanced] = useState(false);
  return (
    <Modal title={advanced ? 'Advanced' : 'Swap settings'} onClose={onClose} width={420} onBack={advanced ? () => setAdvanced(false) : undefined} className="settings-modal">
      {!advanced ? (
        <div className="settings">
          <Setting title="Max slippage" hint="Your swap reverts if the price moves against you by more than this before it lands." stack>
            <div className="slip-row">
              <button className={`slip-opt${settings.autoSlippage ? ' on' : ''}`} onClick={() => { onSettings({ autoSlippage: true }); setCustom(''); }}>Auto</button>
              {[10, 50, 100].map((v) => (
                <button key={v} className={`slip-opt${!settings.autoSlippage && slippage === v && !custom ? ' on' : ''}`} onClick={() => { onSettings({ autoSlippage: false }); setCustom(''); onSlippage(v); }}>
                  {v / 100}%
                </button>
              ))}
              <label className={`slip-opt slip-custom${custom ? ' on' : ''}`}>
                <input
                  inputMode="decimal"
                  placeholder="Custom"
                  value={custom}
                  onChange={(e) => {
                    const v = e.target.value.replace(',', '.');
                    if (!/^\d*\.?\d{0,2}$/.test(v)) return;
                    setCustom(v);
                    const n = Number(v);
                    if (v && n > 0 && n <= 50) { onSettings({ autoSlippage: false }); onSlippage(Math.round(n * 100)); }
                  }}
                />
                %
              </label>
            </div>
            {!settings.autoSlippage && slippage > 300 && <p className="setting-warn"><Alert size={14} /> High slippage makes your swap easy to front-run.</p>}
            {!settings.autoSlippage && slippage < 10 && <p className="setting-warn"><Alert size={14} /> Very low slippage may make your swap fail.</p>}
          </Setting>
          <Setting title="Direct pools only" hint="Skip two-hop routes and trade through a single pool.">
            <Toggle on={settings.directOnly} onChange={(v) => onSettings({ directOnly: v })} label="Direct pools only" />
          </Setting>
          <button className="settings-more" onClick={() => setAdvanced(true)}>
            <span><b>Advanced</b><span>Price impact guard, expert mode, gas reserve</span></span>
            <span aria-hidden="true">›</span>
          </button>
        </div>
      ) : (
        <div className="settings">
          <Setting title="Price impact guard" hint="Swaps that move the price more than this need an extra confirmation." stack>
            <div className="slip-row">
              {[1, 3, 5, 10].map((v) => (
                <button key={v} className={`slip-opt${settings.maxImpact === v ? ' on' : ''}`} onClick={() => onSettings({ maxImpact: v })}>{v}%</button>
              ))}
            </div>
          </Setting>
          <Setting title="Gas reserve" hint="SUI kept back for network fees when you tap Max on SUI." stack>
            <div className="slip-row">
              {[0.02, 0.05, 0.1, 0.25].map((v) => (
                <button key={v} className={`slip-opt${settings.gasReserve === v ? ' on' : ''}`} onClick={() => onSettings({ gasReserve: v })}>{v} SUI</button>
              ))}
            </div>
          </Setting>
          <Setting title="Expert mode" hint="Swap straight from the card without the review step. High-impact swaps still ask first.">
            <Toggle on={settings.expert} onChange={(v) => onSettings({ expert: v })} label="Expert mode" />
          </Setting>
          {settings.expert && <p className="setting-warn" style={{ margin: '0 4px' }}><Alert size={14} /> You will not see a review before your wallet opens.</p>}
        </div>
      )}
    </Modal>
  );
}

// ---------- review & confirm ----------

export type Stage = 'review' | 'wallet' | 'pending' | 'done' | 'error';

function Line({ label, hint, children, tone }: { label: string; hint?: string; children: ReactNode; tone?: 'warn' | 'down' }) {
  return (
    <div className="review-line">
      <span className="dim" title={hint}>{label}{hint && <Info size={13} />}</span>
      <span className={`mono${tone ? ` ${tone}` : ''}`}>{children}</span>
    </div>
  );
}

export function ReviewModal({
  trade, tIn, tOut, middle, side, slippage, impact, highImpact, stage, error, digestUrl, onConfirm, onClose,
}: {
  trade: Trade; tIn: ApiToken; tOut: ApiToken; middle?: ApiToken; side: 'in' | 'out'; slippage: number; impact?: number; highImpact: boolean;
  stage: Stage; error?: string; digestUrl?: string; onConfirm: () => void; onClose: () => void;
}) {
  const [flip, setFlip] = useState(false);
  const inAmt = Number(toInput(trade.amountIn, tIn.decimals));
  const outAmt = Number(toInput(trade.amountOut, tOut.decimals));
  const rate = outAmt / inAmt;
  const limit = side === 'in' ? (trade.amountOut * BigInt(10_000 - slippage)) / 10_000n : (trade.amountIn * BigInt(10_000 + slippage)) / 10_000n;
  const v = (n: number, t: ApiToken) => (t.price_usd != null ? n * t.price_usd : undefined);
  const busy = stage === 'wallet' || stage === 'pending';

  if (stage === 'done' || stage === 'error') {
    const ok = stage === 'done';
    return (
      <Modal title="" onClose={onClose} width={420} className="review-modal">
        <div className="review-result">
          <span className={`result-icon${ok ? ' ok' : ' bad'}`}>{ok ? <Check size={30} /> : <Alert size={30} />}</span>
          <h3>{ok ? 'Swap complete' : 'Swap failed'}</h3>
          <p className="review-result-pair">
            <TokenIcon symbol={tIn.symbol} icon={tIn.icon_url} coinType={tIn.coin_type} size={20} />
            <span className="mono">{num(inAmt, 6)} {tIn.symbol}</span>
            <span className="mute">→</span>
            <TokenIcon symbol={tOut.symbol} icon={tOut.icon_url} coinType={tOut.coin_type} size={20} />
            <span className="mono">{num(outAmt, 6)} {tOut.symbol}</span>
          </p>
          {!ok && error && <p className="review-error">{error}</p>}
          <div className="review-result-actions">
            {ok && digestUrl && (
              <a className="btn btn-line" href={digestUrl} target="_blank" rel="noreferrer">View on explorer <External size={14} /></a>
            )}
            {ok ? <button className="btn btn-ice" onClick={onClose}>Done</button> : <button className="btn btn-ice" onClick={onConfirm}>Try again</button>}
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={busy ? '' : 'Review swap'} onClose={onClose} width={440} className="review-modal">
      <div className="review">
        <div className="review-leg">
          <div>
            <span className="dim">You pay</span>
            <b className="mono">{num(inAmt, 8)} {tIn.symbol}</b>
            <span className="mono mute">{usd(v(inAmt, tIn))}</span>
          </div>
          <TokenIcon symbol={tIn.symbol} icon={tIn.icon_url} coinType={tIn.coin_type} size={44} />
        </div>
        <span className="review-arrow"><ArrowDown size={16} /></span>
        <div className="review-leg">
          <div>
            <span className="dim">You receive</span>
            <b className="mono">{num(outAmt, 8)} {tOut.symbol}</b>
            <span className="mono mute">
              {usd(v(outAmt, tOut))}
              {impact != null && impact > 0.001 && <span className={impact > 0.05 ? 'down' : impact > 0.01 ? 'warn' : ''}> (−{(impact * 100).toFixed(2)}%)</span>}
            </span>
          </div>
          <TokenIcon symbol={tOut.symbol} icon={tOut.icon_url} coinType={tOut.coin_type} size={44} />
        </div>

        {busy ? (
          <div className="review-progress">
            <div className={`step${stage === 'wallet' ? ' active' : ' done'}`}>
              <span className="step-dot">{stage === 'wallet' ? <span className="spinner" /> : <Check size={14} />}</span>
              <div><b>Confirm in your wallet</b><span>Check the amounts, then approve.</span></div>
            </div>
            <div className={`step${stage === 'pending' ? ' active' : ''}`}>
              <span className="step-dot">{stage === 'pending' ? <span className="spinner" /> : <Bolt size={14} />}</span>
              <div><b>Settling on Sui</b><span>Usually under a second.</span></div>
            </div>
          </div>
        ) : (
          <>
            <div className="review-lines">
              <Line label="Rate">
                <button className="review-rate" onClick={() => setFlip(!flip)} title="Flip the rate">
                  {flip ? `1 ${tOut.symbol} = ${num(1 / rate, 6)} ${tIn.symbol}` : `1 ${tIn.symbol} = ${num(rate, 6)} ${tOut.symbol}`}
                </button>
              </Line>
              {trade.kind === 'direct' && (
                <Line label="Pool fee" hint="Dynamic: the fee follows volatility. This is the rate right now.">
                  {feePct(trade.feeRate)} · {amount(trade.quote.feeAmount, tIn.decimals, 5)} {tIn.symbol}
                </Line>
              )}
              <Line label="Price impact" tone={highImpact ? 'down' : undefined}>{impact != null ? `${(impact * 100).toFixed(2)}%` : '—'}</Line>
              <Line label="Max slippage">{slippage / 100}%</Line>
              <Line label={side === 'in' ? 'Minimum received' : 'Maximum sold'} hint="After your max slippage. The swap reverts past this.">
                {amount(limit, side === 'in' ? tOut.decimals : tIn.decimals, 6)} {side === 'in' ? tOut.symbol : tIn.symbol}
              </Line>
              <Line label="Network cost" hint="Estimated Sui gas for this transaction.">≈ 0.003 SUI</Line>
              <div className="review-line">
                <span className="dim"><Route size={14} /> Route</span>
                <span className="review-route">
                  <span>{tIn.symbol}</span>
                  {trade.kind === 'route' && middle && (<><i /><span>{middle.symbol}</span></>)}
                  <i /><span>{tOut.symbol}</span>
                </span>
              </div>
            </div>
            {highImpact && (
              <div className="impact-warn">
                <Alert size={15} /> This trade moves the price by {(impact! * 100).toFixed(1)}%. You will get noticeably less than the market rate.
              </div>
            )}
            <button className={`btn btn-ice btn-lg${highImpact ? ' swap-go warn' : ''}`} onClick={onConfirm}>
              {highImpact ? 'Swap anyway' : 'Confirm swap'}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
