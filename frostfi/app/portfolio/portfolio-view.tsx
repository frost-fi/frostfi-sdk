'use client';

import { TransactionError, useAccountSwaps, usePools, usePositions, useYetiSwap } from '@yetiswap/react';
import { demoWallet, useDemoClosed, useDemoPositions, usePendingRewards, usePositionActions } from '@/lib/chain';
import type { ApiPool, ApiPosition } from '@yetiswap/sdk';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Avatar, useConnectModal } from '@/components/connect';
import { Chevron, Plus, Wallet } from '@/components/icons';
import { Modal } from '@/components/modal';
import { PairIcons, TokenIcon } from '@/components/token-icon';
import { useToast } from '@/components/toast';
import { DEMO, txUrl } from '@/lib/env';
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
        ? await act('Close position', async () => {
            const digest = await actions.close({ ...range, liquidity: BigInt(position.liquidity), rewardCoins });
            if (DEMO) demoWallet.closePositions([position.id], { [pool.token_a.coin_type]: BigInt(position.amount_a), [pool.token_b.coin_type]: BigInt(position.amount_b) });
            return digest;
          }, 'Position closed')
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

type Pending = { feeA: bigint; feeB: bigint; rewards: bigint[] };

/** Reads one position's pending fees and hands them up, so a group can add them together. */
function FeeProbe({ pool, id, onData }: { pool: ApiPool; id: string; onData: (id: string, d: Pending | undefined) => void }) {
  const ref = useMemo(() => ({ id: pool.id, coinTypeA: pool.token_a.coin_type, coinTypeB: pool.token_b.coin_type }), [pool]);
  const { data } = usePendingRewards(ref, id);
  useEffect(() => onData(id, data), [id, data, onData]);
  return null;
}

const sum = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n);
const sideOf = (p: ApiPosition) => (p.in_range ? 'AB' : BigInt(p.amount_a) > 0n ? 'A' : 'B');

/** The bins of a group as bars: height is value, colour is what the bin holds. */
function Shape({ positions }: { positions: ApiPosition[] }) {
  const max = Math.max(...positions.map((p) => p.value_usd ?? 0), 1e-9);
  return (
    <div className="pg-shape" aria-hidden="true">
      {positions.map((p) => (
        <i key={p.id} className={`pg-bar s-${sideOf(p)}`} style={{ height: `${Math.max(8, ((p.value_usd ?? 0) / max) * 100)}%` }} />
      ))}
    </div>
  );
}

/**
 * Positions shown together: the bins of one deposit, or everything in one pool. Collect and close act on all of
 * them in a single transaction.
 */
function GroupCard({ positions, pool, label }: { positions: ApiPosition[]; pool: ApiPool; label: string }) {
  const ref = useMemo(() => ({ id: pool.id, coinTypeA: pool.token_a.coin_type, coinTypeB: pool.token_b.coin_type }), [pool]);
  const actions = usePositionActions(ref);
  const act = useAct();
  const [slippage] = useSlippage();
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState<ApiPosition>();
  const [fees, setFees] = useState<Record<string, Pending | undefined>>({});
  const onData = useCallback((id: string, d: Pending | undefined) => setFees((f) => (f[id] === d ? f : { ...f, [id]: d })), []);

  const { token_a: A, token_b: B } = pool;
  const bins = useMemo(() => [...positions].sort((x, y) => x.tick_lower - y.tick_lower), [positions]);
  const live = bins.filter((p) => p.status === 'open');
  const outOfRange = live.filter((p) => !p.in_range);
  const multi = bins.length > 1;
  const value = bins.reduce((s, p) => s + (p.value_usd ?? 0), 0);
  const holdA = sum(bins.map((p) => BigInt(p.amount_a)));
  const holdB = sum(bins.map((p) => BigInt(p.amount_b)));
  const known = live.every((p) => fees[p.id]);
  const feeA = sum(live.map((p) => fees[p.id]?.feeA ?? 0n));
  const feeB = sum(live.map((p) => fees[p.id]?.feeB ?? 0n));
  const rewards = pool.rewards.map((r, i) => ({ ...r, amount: sum(live.map((p) => fees[p.id]?.rewards[i] ?? 0n)) }));
  const hasFees = feeA > 0n || feeB > 0n || rewards.some((r) => r.amount > 0n);
  const inRange = live.some((p) => p.in_range);
  const lower = Math.min(...bins.map((p) => p.tick_lower));
  const upper = Math.max(...bins.map((p) => p.tick_upper));
  const rewardCoins = pool.rewards.map((r) => r.coin_type);
  const plural = (n: number) => (n === 1 ? 'position' : 'positions');

  const collectAll = () =>
    act(`Collect from ${live.length} ${plural(live.length)}`, async () => {
      const digest = await actions.collectMany({ positions: live.map((p) => p.id), rewardCoins });
      if (DEMO) demoWallet.credit({ [A.coin_type]: feeA, [B.coin_type]: feeB });
      return digest;
    }, 'Fees collected');

  const closeAll = (list: ApiPosition[]) =>
    act(`Close ${list.length} ${plural(list.length)}`, async () => {
      const digest = await actions.closeMany({
        positions: list.map((p) => ({ position: p.id, tickLower: p.tick_lower, tickUpper: p.tick_upper, liquidity: BigInt(p.liquidity) })),
        rewardCoins,
        slippageBps: slippage,
      });
      if (DEMO) {
        const pick = (k: 'amount_a' | 'amount_b', f: 'feeA' | 'feeB') => sum(list.map((p) => BigInt(p[k]) + (fees[p.id]?.[f] ?? 0n)));
        demoWallet.closePositions(list.map((p) => p.id), { [A.coin_type]: pick('amount_a', 'feeA'), [B.coin_type]: pick('amount_b', 'feeB') });
      }
      return digest;
    }, list.length > 1 ? `${list.length} positions closed` : 'Position closed');

  const burned = live.length === 0;
  const edge = (t: number, e: string) => (Math.abs(t) >= MAX_TICK_EDGE ? e : num(tickPrice(t, A.decimals, B.decimals), 5));

  return (
    <div className={`pos-card${multi ? ' pg' : ''}`}>
      {live.map((p) => <FeeProbe key={p.id} pool={pool} id={p.id} onData={onData} />)}
      <div className="pos-top">
        <Link href={`/pools/${pool.id}`} className="pool-cell">
          <PairIcons a={A} b={B} size={30} />
          <span>
            <span style={{ fontWeight: 600, display: 'block' }}>{A.symbol} / {B.symbol}</span>
            <span className="mute mono" style={{ fontSize: 12 }}>{feePct(pool.fee_rate)} · {multi ? label : short(bins[0].id)}</span>
          </span>
        </Link>
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          {multi && <span className="chip">{bins.length} bins</span>}
          {burned ? (
            <span className="chip chip-warn" title="Liquidity in a burned position is locked for good. Fees can still be collected.">Locked</span>
          ) : inRange ? (
            <span className="chip chip-up"><span className="dot" /> In range</span>
          ) : (
            <span className="chip chip-down"><span className="dot" /> Out of range</span>
          )}
        </span>
      </div>

      {multi && (
        <div className="pg-head">
          <Shape positions={bins} />
          <div className="pg-legend mono">
            <span>{edge(lower, '0')}</span>
            <span className="pg-key"><i className="s-B" />{B.symbol}<i className="s-AB" />both<i className="s-A" />{A.symbol}</span>
            <span>{edge(upper, '∞')}</span>
          </div>
        </div>
      )}

      <div className="pos-grid">
        <div><span className="label">Value</span><b className="mono">{usd(value)}</b></div>
        <div><span className="label">Range</span><b className="mono" style={{ fontSize: 14 }}>{edge(lower, '0')} – {edge(upper, '∞')}</b></div>
        <div>
          <span className="label">Holding</span>
          <span className="mono" style={{ fontSize: 13.5 }}>
            {amount(holdA, A.decimals, 5)} {A.symbol}<br />{amount(holdB, B.decimals, 5)} {B.symbol}
          </span>
        </div>
        <div>
          <span className="label">Unclaimed fees</span>
          <span className="mono" style={{ fontSize: 13.5 }}>
            {burned ? '—' : known ? (
              <>
                {amount(feeA, A.decimals, 4)} {A.symbol}<br />{amount(feeB, B.decimals, 4)} {B.symbol}
                {rewards.filter((r) => r.amount > 0n).map((r) => <span key={r.coin_type} className="up" style={{ display: 'block' }}>+{amount(r.amount, r.decimals ?? 9, 3)} {r.symbol}</span>)}
              </>
            ) : <span className="skeleton">0.0000 XXX</span>}
          </span>
        </div>
      </div>

      {!burned && (
        <div className="pos-actions">
          {multi && (
            <button className="btn btn-sm btn-ghost pg-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? 'Hide bins' : 'Show bins'} <Chevron size={14} style={{ transform: open ? 'rotate(180deg)' : undefined }} />
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="btn btn-sm" disabled={!hasFees || actions.isPending} onClick={collectAll}>{multi ? 'Collect all' : 'Collect'}</button>
          <Link className="btn btn-sm" href={`/pools/${pool.id}`}><Plus size={14} /> Add</Link>
          {multi ? (
            <button className="btn btn-sm pg-close" disabled={actions.isPending} onClick={() => closeAll(live)} title={`Withdraws everything from all ${live.length} positions in one transaction`}>
              {actions.isPending && <span className="spinner" />} Close all
            </button>
          ) : (
            <button className="btn btn-sm" onClick={() => setRemoving(bins[0])} disabled={actions.isPending}>Remove</button>
          )}
        </div>
      )}

      {multi && open && (
        <div className="pg-bins">
          {bins.map((p) => (
            <div key={p.id} className="pg-bin">
              <span className={`pg-dot s-${sideOf(p)}`} />
              <span className="mono pg-bin-range">{rangeText(p, pool)}</span>
              <span className="mono pg-bin-hold hide-sm">
                {BigInt(p.amount_a) > 0n && <>{amount(p.amount_a, A.decimals, 4)} {A.symbol}</>}
                {BigInt(p.amount_a) > 0n && BigInt(p.amount_b) > 0n && ' + '}
                {BigInt(p.amount_b) > 0n && <>{amount(p.amount_b, B.decimals, 4)} {B.symbol}</>}
              </span>
              <span className="mono pg-bin-value">{usd(p.value_usd)}</span>
              {p.status === 'open' ? (
                <button className="btn btn-sm btn-ghost" onClick={() => setRemoving(p)} disabled={actions.isPending}>Remove</button>
              ) : <span className="chip chip-warn">Locked</span>}
            </div>
          ))}
          {outOfRange.length > 0 && outOfRange.length < live.length && (
            <button className="pg-close-out" disabled={actions.isPending} onClick={() => closeAll(outOfRange)}>
              Close the {outOfRange.length} out-of-range {outOfRange.length === 1 ? 'bin' : 'bins'} · {usd(outOfRange.reduce((s, p) => s + (p.value_usd ?? 0), 0))}
            </button>
          )}
        </div>
      )}
      {removing && <RemoveModal position={removing} pool={pool} onClose={() => setRemoving(undefined)} />}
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
  const mine = useDemoPositions();
  const closed = useDemoClosed();
  const [groupBy, setGroupBy] = useState<'deposit' | 'pool'>('deposit');
  const live = [...mine, ...(positions.data ?? [])].filter((p) => p.status !== 'closed' && !closed.has(p.id));
  const groups = useMemo(() => {
    const map = new Map<string, ApiPosition[]>();
    for (const p of live) {
      const k = groupBy === 'pool' ? p.pool_id : `${p.pool_id}:${p.group || p.id}`;
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    const total = (xs: ApiPosition[]) => xs.reduce((s, p) => s + (p.value_usd ?? 0), 0);
    return [...map.entries()].sort((x, y) => total(y[1]) - total(x[1]));
  }, [live, groupBy]);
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
          <span className="connect-icon"><Wallet size={26} /></span>
          <h2>Your positions, all in one place</h2>
          <p>Connect a wallet to see your liquidity, unclaimed fees, balances and trades.</p>
          <button className="btn btn-ice btn-lg connect-cta" onClick={openConnect}>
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
            <h1>Portfolio</h1>
            <p className="addr" style={{ marginTop: 4 }}>{short(account, 8, 6)}</p>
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
        {tab === 'positions' && (
          <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            <span className="seg" title="How positions are grouped">
              <button aria-pressed={groupBy === 'deposit'} onClick={() => setGroupBy('deposit')}>By deposit</button>
              <button aria-pressed={groupBy === 'pool'} onClick={() => setGroupBy('pool')}>By pool</button>
            </span>
            <Link href="/pools" className="btn btn-sm"><Plus size={14} /> New position</Link>
          </span>
        )}
      </div>

      {tab === 'positions' && (
        <div className="pos-list">
          {positions.isPending && Array.from({ length: 2 }, (_, i) => <div key={i} className="skeleton" style={{ height: 190, borderRadius: 18 }} />)}
          {groups.map(([key, list]) => {
            const pool = poolById.get(list[0].pool_id);
            const label = groupBy === 'pool' ? `${list.length} positions` : `Opened ${ago(Math.min(...list.map((p) => p.opened_at)))}`;
            return pool ? <GroupCard key={key} positions={list} pool={pool} label={label} /> : null;
          })}
          {positions.data && live.length === 0 && (
            <div className="card empty" style={{ gridColumn: '1 / -1' }}>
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
