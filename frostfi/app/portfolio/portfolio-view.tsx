'use client';

import { TransactionError, useAccountSwaps, usePendingRewards, usePools, usePositionActions, usePositions, useYetiSwap } from '@yetiswap/react';
import type { ApiPool, ApiPosition } from '@yetiswap/sdk';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Avatar, useConnectModal } from '@/components/connect';
import { Plus, Wallet } from '@/components/icons';
import { Modal } from '@/components/modal';
import { Snowflake } from '@/components/logo';
import { PairIcons, TokenIcon } from '@/components/token-icon';
import { useToast } from '@/components/toast';
import { txUrl } from '@/lib/env';
import { ago, amount, feePct, num, short, tickPrice, usd } from '@/lib/format';
import { norm, useBalances, useSlippage, useTokenList } from '@/lib/hooks';

const MAX_TICK_EDGE = 443000;

function rangeText(p: ApiPosition, pool: ApiPool) {
  const fmt = (t: number, edge: '0' | '∞') => (Math.abs(t) >= MAX_TICK_EDGE ? edge : num(tickPrice(t, pool.token_a.decimals, pool.token_b.decimals), 5));
  return `${fmt(p.tick_lower, '0')} – ${fmt(p.tick_upper, '∞')}`;
}

function useAct() {
  const { push } = useToast();
  return async (title: string, run: () => Promise<string>, done: string) => {
    const id = push({ kind: 'pending', title: 'Confirm in your wallet', body: title });
    try {
      const digest = await run();
      push({ kind: 'success', title: done, href: txUrl(digest) }, id);
      return true;
    } catch (e) {
      const message = e instanceof TransactionError ? e.message : String(e);
      const rejected = /reject|cancel|denied/i.test(message);
      push({ kind: 'error', title: rejected ? 'Cancelled' : `${title} failed`, body: rejected ? undefined : message }, id);
      return false;
    }
  };
}

function RemoveModal({ position, pool, onClose }: { position: ApiPosition; pool: ApiPool; onClose: () => void }) {
  const [share, setShare] = useState(50);
  const [slippage] = useSlippage();
  const ref = { id: pool.id, coinTypeA: pool.token_a.coin_type, coinTypeB: pool.token_b.coin_type };
  const actions = usePositionActions(ref);
  const act = useAct();
  const liquidity = (BigInt(position.liquidity) * BigInt(share)) / 100n;
  const a = (BigInt(position.amount_a) * BigInt(share)) / 100n;
  const b = (BigInt(position.amount_b) * BigInt(share)) / 100n;
  const rewardCoins = pool.rewards.map((r) => r.coin_type);
  const go = async () => {
    const range = { position: position.id, tickLower: position.tick_lower, tickUpper: position.tick_upper, slippageBps: slippage };
    const ok =
      share === 100
        ? await act('Close position', () => actions.close({ ...range, liquidity: BigInt(position.liquidity), rewardCoins }), 'Position closed')
        : await act(`Remove ${share}%`, () => actions.remove({ ...range, liquidity }), 'Liquidity removed');
    if (ok) onClose();
  };
  return (
    <Modal title="Remove liquidity" onClose={onClose} width={420}>
      <div style={{ padding: '6px 22px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <span className="mono" style={{ fontSize: 44, fontWeight: 500 }}>{share}%</span>
          <div className="seg">
            {[25, 50, 75, 100].map((v) => (
              <button key={v} aria-pressed={share === v} onClick={() => setShare(v)}>{v === 100 ? 'Max' : `${v}%`}</button>
            ))}
          </div>
        </div>
        <input type="range" min={1} max={100} value={share} onChange={(e) => setShare(Number(e.target.value))} style={{ width: '100%', accentColor: 'var(--ice)' }} />
        <div className="card" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--bg-2)' }}>
          {[{ t: pool.token_a, v: a }, { t: pool.token_b, v: b }].map(({ t, v }) => (
            <div key={t.coin_type} className="detail-row" style={{ fontSize: 14 }}>
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <TokenIcon symbol={t.symbol} icon={t.icon_url} coinType={t.coin_type} size={20} /> {t.symbol}
              </span>
              <span className="mono">{amount(v, t.decimals)}</span>
            </div>
          ))}
        </div>
        {share === 100 && <p className="dim" style={{ fontSize: 13, margin: 0 }}>Removing everything closes the position and collects its fees and rewards in the same transaction.</p>}
        <button className="btn btn-ice btn-lg" onClick={go} disabled={actions.isPending || liquidity === 0n}>
          {actions.isPending && <span className="spinner" />}
          {share === 100 ? 'Close position' : 'Remove'}
        </button>
      </div>
    </Modal>
  );
}

function PositionCard({ position, pool }: { position: ApiPosition; pool: ApiPool }) {
  const ref = useMemo(() => ({ id: pool.id, coinTypeA: pool.token_a.coin_type, coinTypeB: pool.token_b.coin_type }), [pool]);
  const pending = usePendingRewards(position.status === 'open' ? ref : undefined, position.id);
  const actions = usePositionActions(ref);
  const act = useAct();
  const [removing, setRemoving] = useState(false);
  const fees = pending.data;
  const hasFees = !!fees && (fees.feeA > 0n || fees.feeB > 0n || fees.rewards.some((r) => r > 0n));
  const burned = position.status === 'burned';
  return (
    <div className="pos-card">
      <div className="pos-top">
        <Link href={`/pools/${pool.id}`} className="pool-cell">
          <PairIcons a={pool.token_a} b={pool.token_b} size={30} />
          <span>
            <span style={{ fontWeight: 600, display: 'block' }}>{pool.token_a.symbol} / {pool.token_b.symbol}</span>
            <span className="mute mono" style={{ fontSize: 12 }}>{feePct(pool.fee_rate)} · {short(position.id)}</span>
          </span>
        </Link>
        {burned ? (
          <span className="chip chip-warn" title="Liquidity in a burned position is locked for good. Fees can still be collected.">Locked</span>
        ) : position.in_range ? (
          <span className="chip chip-up"><span className="dot" /> In range</span>
        ) : (
          <span className="chip chip-down"><span className="dot" /> Out of range</span>
        )}
      </div>
      <div className="pos-grid">
        <div><span className="label">Value</span><b className="mono">{usd(position.value_usd)}</b></div>
        <div><span className="label">Range</span><b className="mono" style={{ fontSize: 14 }}>{rangeText(position, pool)}</b></div>
        <div>
          <span className="label">Holding</span>
          <span className="mono" style={{ fontSize: 13.5 }}>
            {amount(position.amount_a, pool.token_a.decimals, 5)} {pool.token_a.symbol}
            <br />
            {amount(position.amount_b, pool.token_b.decimals, 5)} {pool.token_b.symbol}
          </span>
        </div>
        <div>
          <span className="label">Unclaimed fees</span>
          <span className="mono" style={{ fontSize: 13.5 }}>
            {burned ? '—' : fees ? (
              <>
                {amount(fees.feeA, pool.token_a.decimals, 4)} {pool.token_a.symbol}
                <br />
                {amount(fees.feeB, pool.token_b.decimals, 4)} {pool.token_b.symbol}
              </>
            ) : (
              <span className="skeleton">0.0000 XXX</span>
            )}
          </span>
        </div>
      </div>
      {!burned && (
        <div className="pos-actions">
          <button
            className="btn btn-sm"
            disabled={!hasFees || actions.isPending}
            onClick={() => act('Collect fees', () => actions.collect({ position: position.id, rewardCoins: pool.rewards.map((r) => r.coin_type) }), 'Fees collected')}
          >
            Collect
          </button>
          <Link className="btn btn-sm" href={`/pools/${pool.id}`}>
            <Plus size={14} /> Add
          </Link>
          <button className="btn btn-sm" onClick={() => setRemoving(true)} disabled={actions.isPending}>
            Remove
          </button>
        </div>
      )}
      {removing && <RemoveModal position={position} pool={pool} onClose={() => setRemoving(false)} />}
    </div>
  );
}

export function PortfolioView() {
  const { account } = useYetiSwap();
  const openConnect = useConnectModal();
  const [tab, setTab] = useState<'positions' | 'tokens' | 'activity'>('positions');
  const positions = usePositions({ limit: 200 });
  const pools = usePools({ limit: 200 });
  const balances = useBalances();
  const { byType } = useTokenList();
  const swaps = useAccountSwaps({ limit: 50 });

  const poolById = useMemo(() => new Map((pools.data ?? []).map((p) => [p.id, p])), [pools.data]);
  const live = (positions.data ?? []).filter((p) => p.status !== 'closed');
  const tokens = useMemo(
    () =>
      Object.entries(balances.data ?? {})
        .map(([type, raw]) => {
          const t = byType.get(norm(type));
          const value = t?.price_usd != null && t.decimals != null ? (Number(raw) / 10 ** t.decimals) * t.price_usd : undefined;
          return { type, raw, t, value };
        })
        .filter((x) => x.raw > 0n)
        .sort((a, b) => (b.value ?? -1) - (a.value ?? -1)),
    [balances.data, byType],
  );
  const lpValue = live.reduce((s, p) => s + (p.value_usd ?? 0), 0);
  const walletValue = tokens.reduce((s, x) => s + (x.value ?? 0), 0);

  if (!account) {
    return (
      <main className="page page-narrow">
        <div className="card connect-hero">
          <Snowflake size={64} />
          <h2 className="display">Your positions, all in one place</h2>
          <p className="dim">Connect a wallet to see your liquidity, unclaimed fees, balances and trades.</p>
          <button className="btn btn-ice" style={{ height: 48, padding: '0 22px', fontSize: 15 }} onClick={openConnect}>
            <Wallet size={18} /> Connect wallet
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <div className="page-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Avatar address={account} size={44} />
          <div>
            <h1 style={{ fontSize: 28 }}>Portfolio</h1>
            <p className="mono" style={{ marginTop: 2 }}>{short(account, 8, 6)}</p>
          </div>
        </div>
      </div>

      <div className="stat-strip">
        <div><span className="label">Net worth</span><b className="mono">{usd(lpValue + walletValue)}</b></div>
        <div><span className="label">In positions</span><b className="mono">{usd(lpValue)}</b></div>
        <div><span className="label">In wallet</span><b className="mono">{usd(walletValue)}</b></div>
        <div><span className="label">Open positions</span><b className="mono">{positions.data ? live.length : '—'}</b></div>
      </div>

      <div className="portfolio-tabs">
        <div className="seg">
          <button aria-pressed={tab === 'positions'} onClick={() => setTab('positions')}>Positions</button>
          <button aria-pressed={tab === 'tokens'} onClick={() => setTab('tokens')}>Tokens</button>
          <button aria-pressed={tab === 'activity'} onClick={() => setTab('activity')}>Activity</button>
        </div>
        {tab === 'positions' && <Link href="/pools" className="btn btn-sm"><Plus size={14} /> New position</Link>}
      </div>

      {tab === 'positions' && (
        <div className="pos-list">
          {positions.isPending && Array.from({ length: 2 }, (_, i) => <div key={i} className="skeleton" style={{ height: 190, borderRadius: 18 }} />)}
          {live.map((p) => {
            const pool = poolById.get(p.pool_id);
            return pool ? <PositionCard key={p.id} position={p} pool={pool} /> : null;
          })}
          {positions.data && live.length === 0 && (
            <div className="card empty" style={{ gridColumn: '1 / -1' }}>
              <Snowflake size={40} color="var(--mute)" />
              <h3>No positions yet</h3>
              <p>Pick a pool, choose a price range and start earning a share of every trade through it.</p>
              <Link href="/pools" className="btn btn-ice">Browse pools</Link>
            </div>
          )}
        </div>
      )}

      {tab === 'tokens' && (
        <div className="card">
          <table className="table">
            <thead><tr><th>Token</th><th className="hide-sm">Price</th><th>Balance</th><th>Value</th></tr></thead>
            <tbody>
              {tokens.map(({ type, raw, t, value }) => (
                <tr key={type}>
                  <td>
                    <span className="pool-cell">
                      <TokenIcon symbol={t?.symbol ?? type.split('::').pop() ?? '?'} icon={t?.icon_url} coinType={type} size={28} />
                      <span>
                        <span style={{ fontWeight: 600, display: 'block' }}>{t?.symbol ?? type.split('::').pop()}</span>
                        <span className="mute" style={{ fontSize: 12 }}>{t?.name ?? short(type)}</span>
                      </span>
                    </span>
                  </td>
                  <td className="mono hide-sm">{usd(t?.price_usd)}</td>
                  <td className="mono">{t ? amount(raw, t.decimals) : raw.toString()}</td>
                  <td className="mono">{usd(value)}</td>
                </tr>
              ))}
              {balances.data && tokens.length === 0 && <tr><td colSpan={4} className="dim" style={{ textAlign: 'center', padding: 28 }}>This wallet holds no coins.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'activity' && (
        <div className="card">
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>Pool</th><th>Sold</th><th>Bought</th><th className="hide-sm">Value</th><th>Time</th></tr></thead>
              <tbody>
                {swaps.data?.map((s) => {
                  const pool = s.pool_id ? poolById.get(s.pool_id) : undefined;
                  if (!pool) return null;
                  const [inT, outT] = s.atob ? [pool.token_a, pool.token_b] : [pool.token_b, pool.token_a];
                  const href = txUrl(s.digest);
                  return (
                    <tr key={`${s.digest}-${s.event_seq}`}>
                      <td><span className="pool-cell"><PairIcons a={pool.token_a} b={pool.token_b} size={22} /> {pool.token_a.symbol}/{pool.token_b.symbol}</span></td>
                      <td className="mono">{amount(s.amount_in, inT.decimals, 5)} <span className="mute">{inT.symbol}</span></td>
                      <td className="mono">{amount(s.amount_out, outT.decimals, 5)} <span className="mute">{outT.symbol}</span></td>
                      <td className="mono hide-sm">{usd(s.volume_usd)}</td>
                      <td className="mono mute">{href ? <a href={href} target="_blank" rel="noreferrer">{ago(s.timestamp_ms)}</a> : ago(s.timestamp_ms)}</td>
                    </tr>
                  );
                })}
                {swaps.data?.length === 0 && <tr><td colSpan={5} className="dim" style={{ textAlign: 'center', padding: 28 }}>No trades yet. <Link href="/swap" style={{ color: 'var(--ice)' }}>Make your first swap</Link>.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}
