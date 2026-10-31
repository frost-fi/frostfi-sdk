import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import type { Transaction } from '@mysten/sui/transactions';
import { normalizeStructTag } from '@mysten/sui/utils';
import {
  FEE_DENOMINATOR, FEE_TIERS, YetiSwapSDK, buildBurnPosition, buildCollectBurned, buildCreatePool, decodeError, formatAmount, fullRangeTicks,
  addSlippage, getLiquidityForAmount, parseAmount, priceToSqrtPrice, priceToTick, sameCoin, sortCoins, sqrtPriceToPrice,
  type ApiCandle, type ApiPool, type ApiPosition, type ApiSwap, type ApiToken, type CandleInterval, type PoolState, type Trade,
} from '@yetiswap/sdk';
import { CandleChart } from './CandleChart';

interface Local { grpc: string; api: string; walletKey: string; wallet: string; coins: Record<string, string> }
interface Stack { sdk: YetiSwapSDK; client: SuiGrpcClient; keypair: Ed25519Keypair; address: string; local: Local }
type Status = { kind: 'ok' | 'err' | 'busy'; text: string } | undefined;
type Send = (build: () => Promise<Transaction> | Transaction, label: string) => Promise<{ digest: string; changes: { coinType: string; amount: string }[] } | undefined>;

const pct = (rate: number) => `${((rate / FEE_DENOMINATOR) * 100).toFixed(2)}%`;
const usd = (v: number | null | undefined) => (v == null ? '–' : `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`);
const apr = (v: number | null | undefined) => (v == null ? '–' : `${(v * 100).toFixed(1)}%`);
const short = (id: string) => `${id.slice(0, 6)}…${id.slice(-4)}`;
const pairName = (p: ApiPool) => `${p.token_a.symbol}/${p.token_b.symbol}`;

export function App() {
  const [stack, setStack] = useState<Stack>();
  const [fatal, setFatal] = useState<string>();
  const [tab, setTab] = useState<'pools' | 'swap' | 'positions' | 'launch'>('pools');
  const [poolId, setPoolId] = useState<string>();
  const [status, setStatus] = useState<Status>();
  const [refresh, setRefresh] = useState(0);
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [balances, setBalances] = useState<Record<string, bigint>>({});

  useEffect(() => {
    (async () => {
      if (!['127.0.0.1', 'localhost'].includes(location.hostname)) throw new Error('The playground only runs on localhost.');
      const local = (await (await fetch('/localnet.json')).json()) as Local;
      const client = new SuiGrpcClient({ network: 'localnet', baseUrl: local.grpc });
      const sdk = await YetiSwapSDK.fromApi(client, local.api);
      const keypair = Ed25519Keypair.fromSecretKey(local.walletKey);
      setStack({ sdk, client, keypair, address: keypair.toSuiAddress(), local });
    })().catch((e) => setFatal(String(e)));
  }, []);

  useEffect(() => {
    if (!stack) return;
    const load = async () => {
      const list = await stack.sdk.api!.tokens();
      setTokens(list);
      const entries = await Promise.all(
        ['0x2::sui::SUI', ...list.map((t) => t.coin_type)].map(async (coinType) => {
          const { balance } = await stack.client.core.getBalance({ owner: stack.address, coinType });
          return [normalizeStructTag(coinType), BigInt(balance.balance)] as const;
        }),
      );
      setBalances(Object.fromEntries(entries));
    };
    void load().catch((e) => setStatus({ kind: 'err', text: String(e) }));
  }, [stack, refresh]);

  const send = useCallback<Send>(
    async (build, label) => {
      if (!stack) return undefined;
      setStatus({ kind: 'busy', text: `${label}…` });
      try {
        const tx = await build();
        tx.setSender(stack.address);
        const result = await stack.client.signAndExecuteTransaction({ signer: stack.keypair, transaction: tx, include: { balanceChanges: true, effects: true } });
        if (result.$kind === 'FailedTransaction') throw new Error(JSON.stringify(result.FailedTransaction.status));
        await stack.client.core.waitForTransaction({ digest: result.Transaction.digest });
        const changes = (result.Transaction.balanceChanges ?? []).filter((c) => c.address === stack.address && !c.coinType.endsWith('::sui::SUI'));
        setStatus({ kind: 'ok', text: `${label} done: ${result.Transaction.digest}` });
        setRefresh((n) => n + 1);
        return { digest: result.Transaction.digest, changes };
      } catch (e) {
        const text = e instanceof Error ? e.message : String(e);
        setStatus({ kind: 'err', text: `${label} failed: ${decodeError(text)?.message ?? text}` });
        return undefined;
      }
    },
    [stack],
  );

  if (fatal) return <main><div className="toast err" data-testid="fatal">{fatal}</div></main>;
  if (!stack) return <main><p>Connecting…</p></main>;

  const open = (id: string) => { setPoolId(id); setTab('pools'); };
  return (
    <>
      <header>
        <h1>YetiSwap Playground</h1>
        <nav>
          {(['pools', 'swap', 'positions', 'launch'] as const).map((t) => (
            <button key={t} className={`ghost ${tab === t ? 'on' : ''}`} data-testid={`tab-${t}`} onClick={() => { setTab(t); setPoolId(undefined); }}>{t}</button>
          ))}
        </nav>
        <div className="wallet" data-testid="wallet">
          <span>{short(stack.address)}</span>
          {tokens.map((t) => (
            <span key={t.coin_type} data-testid={`balance-${t.symbol}`}>{t.symbol} <b>{Number(formatAmount(balances[normalizeStructTag(t.coin_type)] ?? 0n, t.decimals ?? 0)).toLocaleString('en-US', { maximumFractionDigits: 4 })}</b></span>
          ))}
        </div>
      </header>
      <main>
        {status && <div className={`toast ${status.kind === 'busy' ? '' : status.kind}`} data-testid="status">{status.text}</div>}
        {tab === 'pools' && !poolId && <Pools stack={stack} onOpen={open} refresh={refresh} />}
        {tab === 'pools' && poolId && <PoolPage stack={stack} id={poolId} send={send} refresh={refresh} />}
        {tab === 'swap' && <Swap stack={stack} tokens={tokens} send={send} />}
        {tab === 'positions' && <Positions stack={stack} send={send} refresh={refresh} onOpen={open} />}
        {tab === 'launch' && <Launch stack={stack} tokens={tokens} send={send} />}
      </main>
    </>
  );
}

function usePoll<T>(load: () => Promise<T>, deps: unknown[], every = 5000): T | undefined {
  const [value, setValue] = useState<T>();
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    let live = true;
    const run = () => latest.current().then((v) => { if (live) setValue(v); }).catch(console.error);
    void run();
    const timer = setInterval(run, every);
    return () => { live = false; clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

function Pools({ stack, onOpen, refresh }: { stack: Stack; onOpen: (id: string) => void; refresh: number }) {
  const api = stack.sdk.api!;
  const [sort, setSort] = useState<'tvl' | 'volume' | 'fees' | 'newest'>('tvl');
  const [search, setSearch] = useState('');
  const pools = usePoll(() => api.pools({ sort, search }), [sort, search, refresh]);
  const stats = usePoll(() => api.stats(), [refresh]);
  return (
    <div className="panel">
      <div className="stats" data-testid="global-stats">
        <div className="stat"><b>{usd(stats?.tvl_usd)}</b><span>TVL</span></div>
        <div className="stat"><b>{usd(stats?.volume_24h_usd)}</b><span>Volume 24h</span></div>
        <div className="stat"><b>{usd(stats?.fees_24h_usd)}</b><span>Fees 24h</span></div>
        <div className="stat"><b>{stats?.swaps_24h ?? '–'}</b><span>Swaps 24h</span></div>
      </div>
      <div className="row">
        <label>Search<input data-testid="pool-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Symbol" /></label>
        <label>Sort<select data-testid="pool-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="tvl">TVL</option><option value="volume">Volume</option><option value="fees">Fees</option><option value="newest">Newest</option></select></label>
      </div>
      <div className="scroll">
        <table data-testid="pools">
          <thead><tr><th>Pool</th><th>Fee</th><th>TVL</th><th>Volume 24h</th><th>Fees 24h</th><th>APR</th><th></th></tr></thead>
          <tbody>
            {pools?.map((p) => (
              <tr className="link" key={p.id} data-testid={`pool-${pairName(p)}-${p.tick_spacing}`} onClick={() => onOpen(p.id)}>
                <td>{pairName(p)} <span className="muted">spacing {p.tick_spacing}</span></td>
                <td>{pct(p.fee_rate)}{p.fee_rate !== p.base_fee_rate && <span className="muted"> (base {pct(p.base_fee_rate)})</span>}</td>
                <td>{usd(p.tvl_usd)}</td><td>{usd(p.volume_24h_usd)}</td><td>{usd(p.fees_24h_usd)}</td><td>{apr(p.total_apr)}</td>
                <td>{p.rewards.length > 0 && <span className="tag good">rewards</span>}{p.paused && <span className="tag bad">paused</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PoolPage({ stack, id, send, refresh }: { stack: Stack; id: string; send: Send; refresh: number }) {
  const api = stack.sdk.api!;
  const [interval, setInterval_] = useState<CandleInterval>('1m');
  const [invert, setInvert] = useState(false);
  const pool = usePoll(() => api.pool(id), [id, refresh]);
  const candles = usePoll<ApiCandle[]>(() => api.candles(id, { interval, invert, limit: 500 }), [id, interval, invert, refresh]);
  const depth = usePoll(() => api.depth(id), [id, refresh]);
  const swaps = usePoll<ApiSwap[]>(() => api.poolSwaps(id, { limit: 12 }), [id, refresh]);
  const history = usePoll(() => api.feeHistory(id, { limit: 6 }), [id, refresh]);
  if (!pool) return <p>Loading…</p>;
  const priceLabel = invert ? `${pool.token_a.symbol} per ${pool.token_b.symbol}` : `${pool.token_b.symbol} per ${pool.token_a.symbol}`;
  const peak = depth ? depth.ticks.reduce((m, t) => Math.max(m, Number(t.liquidity)), 1) : 1;
  return (
    <>
      <div className="panel">
        <h2 data-testid="pool-title">{pairName(pool)}</h2>
        <div className="stats">
          <div className="stat"><b data-testid="pool-fee">{pct(pool.fee_rate)}</b><span>Fee now (base {pct(pool.base_fee_rate)})</span></div>
          <div className="stat"><b data-testid="pool-tvl">{usd(pool.tvl_usd)}</b><span>TVL</span></div>
          <div className="stat"><b>{usd(pool.volume_24h_usd)}</b><span>Volume 24h</span></div>
          <div className="stat"><b>{apr(pool.fee_apr)}</b><span>Fee APR</span></div>
          <div className="stat"><b data-testid="pool-reward-apr">{apr(pool.reward_apr)}</b><span>Reward APR</span></div>
          <div className="stat"><b data-testid="pool-price">{Number(sqrtPriceToPrice(BigInt(pool.sqrt_price), pool.token_a.decimals ?? 0, pool.token_b.decimals ?? 0)).toPrecision(6)}</b><span>{pool.token_b.symbol} per {pool.token_a.symbol}</span></div>
        </div>
      </div>
      <div className="panel">
        <div className="row">
          <h2>{priceLabel}</h2>
          {(['1m', '5m', '1h', '1d'] as const).map((v) => <button key={v} className={`ghost ${interval === v ? 'on' : ''}`} data-testid={`interval-${v}`} onClick={() => setInterval_(v)}>{v}</button>)}
          <button className={`ghost ${invert ? 'on' : ''}`} data-testid="invert" onClick={() => setInvert((x) => !x)}>Invert</button>
        </div>
        <div data-testid="candle-count" className="muted">{candles?.length ?? 0} candles</div>
        {candles && <CandleChart candles={candles} />}
      </div>
      <div className="grid2">
        <div className="panel">
          <h2>Liquidity depth</h2>
          <div className="depth" data-testid="depth">
            {depth?.ticks.slice(0, -1).map((t, i) => {
              const next = depth.ticks[i + 1]!;
              return <div key={t.tick} className={t.tick <= depth.current_tick && depth.current_tick < next.tick ? 'active' : ''} style={{ height: `${Math.max((Number(t.liquidity) / peak) * 100, 2)}%` }} title={`${t.price}`} />;
            })}
          </div>
          <span className="muted">Current tick {depth?.current_tick}, {depth?.ticks.length ?? 0} ticks</span>
        </div>
        <AddLiquidity stack={stack} pool={pool} send={send} />
      </div>
      <div className="grid2">
        <div className="panel">
          <h2>Trades</h2>
          <div className="scroll">
            <table data-testid="trades">
              <thead><tr><th>Side</th><th>In</th><th>Out</th><th>USD</th><th>When</th></tr></thead>
              <tbody>{swaps?.map((s) => <tr key={s.digest + s.event_seq}>
                <td>{s.atob ? `Sell ${pool.token_a.symbol}` : `Buy ${pool.token_a.symbol}`}</td>
                <td>{Number(formatAmount(BigInt(s.amount_in), (s.atob ? pool.token_a : pool.token_b).decimals ?? 0)).toFixed(3)}</td>
                <td>{Number(formatAmount(BigInt(s.amount_out), (s.atob ? pool.token_b : pool.token_a).decimals ?? 0)).toFixed(3)}</td>
                <td>{usd(s.volume_usd)}</td><td>{new Date(s.timestamp_ms).toLocaleTimeString()}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </div>
        <div className="panel">
          <h2>Fee changes</h2>
          <table data-testid="fee-history">
            <thead><tr><th>From</th><th>To</th><th>Volatility</th><th>When</th></tr></thead>
            <tbody>{history?.map((h) => <tr key={h.created_at}><td>{pct(h.fee_before)}</td><td>{pct(h.fee_after)}</td><td>{(h.volatility * 100).toFixed(2)}%</td><td>{new Date(h.created_at).toLocaleTimeString()}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function AddLiquidity({ stack, pool, send }: { stack: Stack; pool: ApiPool; send: Send }) {
  const decimalsA = pool.token_a.decimals ?? 0;
  const decimalsB = pool.token_b.decimals ?? 0;
  const mid = Number(sqrtPriceToPrice(BigInt(pool.sqrt_price), decimalsA, decimalsB));
  const [lower, setLower] = useState((mid * 0.8).toPrecision(5));
  const [upper, setUpper] = useState((mid * 1.25).toPrecision(5));
  const [amount, setAmount] = useState('100');
  const preview = useMemo(() => {
    try {
      const tickLower = priceToTick(Number(lower).toFixed(18), decimalsA, decimalsB, pool.tick_spacing);
      const tickUpper = priceToTick(Number(upper).toFixed(18), decimalsA, decimalsB, pool.tick_spacing);
      const quote = getLiquidityForAmount(BigInt(pool.sqrt_price), tickLower, tickUpper, parseAmount(amount, decimalsA), true);
      return { tickLower, tickUpper, quote };
    } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [lower, upper, amount, pool.sqrt_price, pool.tick_spacing, decimalsA, decimalsB]);
  return (
    <div className="panel">
      <h2>Add liquidity</h2>
      <div className="row">
        <label>Min price<input data-testid="range-lower" value={lower} onChange={(e) => setLower(e.target.value)} /></label>
        <label>Max price<input data-testid="range-upper" value={upper} onChange={(e) => setUpper(e.target.value)} /></label>
        <label>{pool.token_a.symbol} amount<input data-testid="lp-amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      </div>
      {'error' in preview ? <span className="muted" data-testid="lp-preview">{preview.error}</span> : (
        <span className="muted" data-testid="lp-preview">Ticks {preview.tickLower} to {preview.tickUpper}. Also needs {formatAmount(preview.quote.amountB, decimalsB)} {pool.token_b.symbol}</span>
      )}
      <button data-testid="lp-submit" disabled={'error' in preview} onClick={async () => {
        if ('error' in preview) return;
        await send(async () => {
          const live = await stack.sdk.getPool(pool.id);
          return stack.sdk.buildOpenPosition(live, { tickLower: preview.tickLower!, tickUpper: preview.tickUpper!, amount: parseAmount(amount, decimalsA), fixAmountA: true, slippageBps: 100 });
        }, 'Open position');
      }}>Open position</button>
    </div>
  );
}

function Swap({ stack, tokens, send }: { stack: Stack; tokens: ApiToken[]; send: Send }) {
  const [fromType, setFromType] = useState(stack.local.coins.ALPHA!);
  const [toType, setToType] = useState(stack.local.coins.BETA!);
  const [amount, setAmount] = useState('1');
  const [exactOut, setExactOut] = useState(false);
  const [slippage, setSlippage] = useState('50');
  const [trade, setTrade] = useState<Trade>();
  const [error, setError] = useState<string>();
  const [receipt, setReceipt] = useState<string>();
  const from = tokens.find((t) => sameCoin(t.coin_type, fromType));
  const to = tokens.find((t) => sameCoin(t.coin_type, toType));
  const rawAmount = useMemo(() => {
    try { return parseAmount(amount, (exactOut ? to : from)?.decimals ?? 0); } catch { return undefined; }
  }, [amount, from, to, exactOut]);

  useEffect(() => {
    setTrade(undefined); setError(undefined);
    if (!rawAmount || rawAmount === 0n || sameCoin(fromType, toType)) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const best = await stack.sdk.bestTrade({ coinIn: fromType, coinOut: toType, amount: rawAmount, byAmountIn: !exactOut });
        if (!live) return;
        setTrade(best);
        if (!best) setError('No route for this amount');
      } catch (e) { if (live) setError(String(e)); }
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [stack, fromType, toType, rawAmount, exactOut]);

  const bps = Number(slippage);
  return (
    <div className="panel" style={{ maxWidth: 520, justifySelf: 'center', width: '100%' }}>
      <h2>Swap</h2>
      <div className="row">
        <label>From<select data-testid="swap-from" value={fromType} onChange={(e) => setFromType(e.target.value)}>{Object.entries(stack.local.coins).map(([s, c]) => <option key={s} value={c}>{s}</option>)}</select></label>
        <label>To<select data-testid="swap-to" value={toType} onChange={(e) => setToType(e.target.value)}>{Object.entries(stack.local.coins).map(([s, c]) => <option key={s} value={c}>{s}</option>)}</select></label>
        <label>Amount<input data-testid="swap-amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label>Slippage (bps)<input data-testid="swap-slippage" value={slippage} onChange={(e) => setSlippage(e.target.value)} style={{ width: 90 }} /></label>
      </div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input data-testid="swap-exact-out" type="checkbox" checked={exactOut} onChange={(e) => setExactOut(e.target.checked)} /> Amount is what I receive</label>
      <div data-testid="swap-quote" className="muted">
        {error ?? (trade && from && to ? `${trade.kind === 'direct' ? 'Direct' : `Via ${tokens.find((t) => sameCoin(t.coin_type, (trade as Extract<Trade, { kind: 'route' }>).coinMiddle))?.symbol}`}: pay ${formatAmount(trade.amountIn, from.decimals ?? 0)} ${from.symbol}, get ${formatAmount(trade.amountOut, to.decimals ?? 0)} ${to.symbol}${trade.kind === 'direct' ? `, fee ${pct(trade.feeRate)}` : ''}` : 'Quoting…')}
      </div>
      <button data-testid="swap-submit" disabled={!trade || !rawAmount} onClick={async () => {
        const result = await send(() => stack.sdk.buildTrade(trade!, { byAmountIn: !exactOut, amount: rawAmount!, sender: stack.address, slippageBps: bps }), 'Swap');
        if (result && from && to) {
          const sum = (coin: string) => result.changes.filter((c) => sameCoin(c.coinType, coin)).reduce((s, c) => s + BigInt(c.amount), 0n);
          setReceipt(`Paid ${formatAmount(-sum(from.coin_type), from.decimals ?? 0)} ${from.symbol}, received ${formatAmount(sum(to.coin_type), to.decimals ?? 0)} ${to.symbol}. Quoted ${formatAmount(trade!.amountIn, from.decimals ?? 0)} and ${formatAmount(trade!.amountOut, to.decimals ?? 0)}.`);
        }
      }}>Swap</button>
      {receipt && <div className="muted" data-testid="swap-receipt">{receipt}</div>}
    </div>
  );
}

function PositionCard({ stack, position, pool, send, onOpen }: { stack: Stack; position: ApiPosition; pool: ApiPool; send: Send; onOpen: (id: string) => void }) {
  const pending = usePoll(() => stack.sdk.getPendingRewards({ pool: ref(pool), position: position.id }), [position.id], 6000);
  const decimalsA = pool.token_a.decimals ?? 0;
  const decimalsB = pool.token_b.decimals ?? 0;
  const rewardCoins = pool.rewards.map((r) => r.coin_type);
  const args = { position: position.id, tickLower: position.tick_lower, tickUpper: position.tick_upper };
  const burned = position.status === 'burned';
  return (
    <div className="panel" data-testid={`position-${pairName(pool)}`} data-position={position.id}>
      <div className="row">
        <h2 style={{ cursor: 'pointer' }} onClick={() => onOpen(pool.id)}>{pairName(pool)}</h2>
        <span className={`tag ${position.in_range ? 'good' : 'bad'}`}>{position.in_range ? 'in range' : 'out of range'}</span>
        {burned && <span className="tag bad">burned</span>}
        <span className="muted">{short(position.id)}</span>
      </div>
      <div className="stats">
        <div className="stat"><b>{usd(position.value_usd)}</b><span>Value</span></div>
        <div className="stat"><b>{Number(formatAmount(BigInt(position.amount_a), decimalsA)).toFixed(4)}</b><span>{pool.token_a.symbol}</span></div>
        <div className="stat"><b>{Number(formatAmount(BigInt(position.amount_b), decimalsB)).toFixed(4)}</b><span>{pool.token_b.symbol}</span></div>
        <div className="stat"><b data-testid="pending-fees">{pending ? `${formatAmount(pending.feeA, decimalsA)} / ${formatAmount(pending.feeB, decimalsB)}` : '…'}</b><span>Pending fees</span></div>
        {pool.rewards.length > 0 && <div className="stat"><b data-testid="pending-rewards">{pending?.rewards.map((r, i) => formatAmount(r, pool.rewards[i]?.decimals ?? 0)).join(', ')}</b><span>Pending {pool.rewards.map((r) => r.symbol).join(', ')}</span></div>}
      </div>
      {burned && (
        <div className="row">
          <button data-testid="collect-burned" onClick={() => send(() => buildCollectBurned(stack.sdk.config, { pool: ref(pool), burnedPosition: position.burned_position_id!, rewardCoins }), 'Collect')}>Collect</button>
        </div>
      )}
      {!burned && (
        <div className="row">
          <button data-testid="collect" onClick={() => send(() => stack.sdk.buildCollect(ref(pool), { position: position.id, rewardCoins }), 'Collect')}>Collect</button>
          <button className="ghost" data-testid="remove-half" onClick={() => send(async () => stack.sdk.buildRemoveLiquidity(await stack.sdk.getPool(pool.id), { ...args, liquidity: BigInt(position.liquidity) / 2n, slippageBps: 100 }), 'Remove half')}>Remove half</button>
          <button className="ghost" data-testid="close" onClick={() => send(async () => stack.sdk.buildClosePosition(await stack.sdk.getPool(pool.id), { ...args, liquidity: BigInt(position.liquidity), rewardCoins, slippageBps: 100 }), 'Close')}>Close</button>
          <button className="danger" data-testid="burn" onClick={() => send(() => buildBurnPosition(stack.sdk.config, { pool: ref(pool), position: position.id }), 'Burn')}>Burn</button>
        </div>
      )}
    </div>
  );
}

function ref(pool: ApiPool) {
  return { id: pool.id, coinTypeA: pool.token_a.coin_type, coinTypeB: pool.token_b.coin_type };
}

function Positions({ stack, send, refresh, onOpen }: { stack: Stack; send: Send; refresh: number; onOpen: (id: string) => void }) {
  const api = stack.sdk.api!;
  const positions = usePoll(() => api.positions(stack.address), [refresh], 3000);
  const pools = usePoll(() => api.pools({ limit: 200 }), [refresh]);
  if (!positions || !pools) return <p>Loading…</p>;
  if (positions.length === 0) return <div className="panel" data-testid="no-positions">No positions yet. Open one from a pool's page.</div>;
  return <>{positions.map((p) => {
    const pool = pools.find((x) => x.id === p.pool_id);
    return pool ? <PositionCard key={p.id} stack={stack} position={p} pool={pool} send={send} onOpen={onOpen} /> : null;
  })}</>;
}

function Launch({ stack, tokens, send }: { stack: Stack; tokens: ApiToken[]; send: Send }) {
  const [coinX, setCoinX] = useState(stack.local.coins.GAMMA!);
  const [coinY, setCoinY] = useState(stack.local.coins.BETA!);
  const [tier, setTier] = useState<'memeLaunch' | 'meme'>('memeLaunch');
  const [price, setPrice] = useState('1');
  const [amount, setAmount] = useState('10000');
  const sorted = sortCoins(coinX, coinY);
  const tokenA = tokens.find((t) => sameCoin(t.coin_type, sorted.coinTypeA));
  const tokenB = tokens.find((t) => sameCoin(t.coin_type, sorted.coinTypeB));
  return (
    <div className="panel" style={{ maxWidth: 560, justifySelf: 'center', width: '100%' }}>
      <h2>Launch a pool</h2>
      <div className="row">
        <label>Coin<select data-testid="launch-x" value={coinX} onChange={(e) => setCoinX(e.target.value)}>{Object.entries(stack.local.coins).map(([s, c]) => <option key={s} value={c}>{s}</option>)}</select></label>
        <label>Paired with<select data-testid="launch-y" value={coinY} onChange={(e) => setCoinY(e.target.value)}>{Object.entries(stack.local.coins).map(([s, c]) => <option key={s} value={c}>{s}</option>)}</select></label>
        <label>Tier<select data-testid="launch-tier" value={tier} onChange={(e) => setTier(e.target.value as typeof tier)}><option value="memeLaunch">Launch: 5% stepping down to 1%</option><option value="meme">Meme: 1%</option></select></label>
      </div>
      <div className="row">
        <label>Price ({tokenB?.symbol} per {tokenA?.symbol})<input data-testid="launch-price" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label>{tokenA?.symbol} to deposit<input data-testid="launch-amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      </div>
      <button data-testid="launch-submit" onClick={() => send(() => {
        const { tickSpacing } = FEE_TIERS[tier];
        const { tickLower, tickUpper } = fullRangeTicks(tickSpacing);
        const sqrtPrice = priceToSqrtPrice(price, tokenA!.decimals ?? 0, tokenB!.decimals ?? 0);
        const amountA = parseAmount(amount, tokenA!.decimals ?? 0);
        const quote = getLiquidityForAmount(sqrtPrice, tickLower, tickUpper, amountA, true);
        return buildCreatePool(stack.sdk.config, { ...sorted, tickSpacing, sqrtPrice, tickLower, tickUpper, amountA, amountB: addSlippage(quote.amountB, 100), fixAmountA: true });
      }, 'Launch')}>Launch full-range pool</button>
    </div>
  );
}

export type { PoolState };
