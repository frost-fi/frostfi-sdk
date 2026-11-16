// A believable FrostFi market for the demo build: seeded, so every visitor sees the same numbers,
// and anchored to the clock, so candles and trades keep moving like a live chain.
import type { ApiCandle, ApiDay, ApiDepth, ApiFeeChange, ApiGeneralStats, ApiPool, ApiPosition, ApiSwap, ApiToken, CandleInterval } from '@yetiswap/sdk';

export const DEMO_ACCOUNT = '0xf2057a1c0de5b7e3a9d4c18b06f2e9a7d35c41b8e60a9f27c4d1b3e58a6f0c92';

const hex = (seed: string, len = 64) => {
  let h = 2166136261;
  let out = '';
  while (out.length < len) {
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
    out += h.toString(16).padStart(8, '0');
    seed += out.length;
  }
  return out.slice(0, len);
};
/** A stable pseudo-random number in [0, 1) for any key. */
const rand = (key: string) => parseInt(hex(key, 8), 16) / 0x100000000;

const token = (symbol: string, name: string, decimals: number, price: number, type?: string, icon = ''): ApiToken => ({
  coin_type: type ?? `0x${hex(`coin-${symbol}`)}::${symbol.toLowerCase()}::${symbol}`,
  symbol, name, decimals, icon_url: icon, price_usd: price, verified: true,
});

export const TOKENS = {
  SUI: token('SUI', 'Sui', 9, 3.4127, '0x0000000000000000000000000000000000000000000000000000000000000002::sui::SUI', '/tokens/sui.svg'),
  USDC: token('USDC', 'USD Coin', 6, 1, undefined, '/tokens/usdc.svg'),
  USDT: token('USDT', 'Tether USD', 6, 1.0002, undefined, '/tokens/usdt.svg'),
  DEEP: token('DEEP', 'DeepBook', 6, 0.2114),
  WAL: token('WAL', 'Walrus', 9, 0.4831),
  LOFI: token('LOFI', 'Lofi the Yeti', 9, 0.03412, '0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI', '/brand/lofi-head.webp'),
  WBTC: token('WBTC', 'Wrapped Bitcoin', 8, 98210),
  WETH: token('WETH', 'Wrapped Ether', 8, 3612.4),
  NS: token('NS', 'SuiNS', 6, 0.1873),
  FROST: token('FROST', 'FrostFi', 9, 0.842, undefined, '/tokens/frost.svg'),
};
const T = TOKENS;

interface Seed { a: ApiToken; b: ApiToken; fee: number; spacing: number; tvl: number; vol: number; dynamic: boolean; rewards?: ApiToken; ageDays: number }
const SEEDS: Seed[] = [
  { a: T.SUI, b: T.USDC, fee: 2500, spacing: 60, tvl: 4_820_000, vol: 3_140_000, dynamic: true, rewards: T.FROST, ageDays: 120 },
  { a: T.USDT, b: T.USDC, fee: 100, spacing: 1, tvl: 2_310_000, vol: 4_020_000, dynamic: false, ageDays: 118 },
  { a: T.WBTC, b: T.USDC, fee: 2500, spacing: 60, tvl: 1_920_000, vol: 1_260_000, dynamic: true, ageDays: 96 },
  { a: T.WAL, b: T.SUI, fee: 2500, spacing: 60, tvl: 1_410_000, vol: 980_000, dynamic: true, rewards: T.FROST, ageDays: 64 },
  { a: T.SUI, b: T.USDC, fee: 500, spacing: 10, tvl: 1_180_000, vol: 2_210_000, dynamic: false, ageDays: 110 },
  { a: T.WETH, b: T.USDC, fee: 2500, spacing: 60, tvl: 1_090_000, vol: 640_000, dynamic: true, ageDays: 90 },
  { a: T.DEEP, b: T.SUI, fee: 10000, spacing: 200, tvl: 862_000, vol: 712_000, dynamic: true, ageDays: 80 },
  { a: T.LOFI, b: T.SUI, fee: 10000, spacing: 200, tvl: 640_000, vol: 890_000, dynamic: true, rewards: T.LOFI, ageDays: 41 },
  { a: T.FROST, b: T.SUI, fee: 2500, spacing: 60, tvl: 520_000, vol: 380_000, dynamic: true, rewards: T.FROST, ageDays: 30 },
  { a: T.DEEP, b: T.USDC, fee: 2500, spacing: 60, tvl: 418_000, vol: 205_000, dynamic: true, ageDays: 70 },
  { a: T.NS, b: T.SUI, fee: 10000, spacing: 200, tvl: 309_000, vol: 121_000, dynamic: true, ageDays: 52 },
];

const Q64 = 2 ** 64;
/** Price of A in B in raw units, as the pool stores it. */
const rawPrice = (s: Seed) => (s.a.price_usd! / s.b.price_usd!) * 10 ** (s.b.decimals! - s.a.decimals!);
const tickOf = (raw: number) => Math.floor(Math.log(raw) / Math.log(1.0001));

const now = () => Date.now();
const DAY = 86_400_000;

function makePool(s: Seed): ApiPool {
  const id = `0x${hex(`pool-${s.a.symbol}-${s.b.symbol}-${s.fee}`)}`;
  // Dynamic pools sit a little above their base fee, as if the market had been moving.
  const fee = s.dynamic ? Math.round(s.fee * (1 + rand(`fee-${id}`) * 0.9)) : s.fee;
  const fees = s.vol * (fee / 1_000_000);
  const fee_apr = (fees * 365) / s.tvl;
  const rewardDay = s.rewards ? s.tvl * (0.04 + rand(`rw-${id}`) * 0.12) / 365 : 0;
  const reward_apr = s.rewards ? (rewardDay * 365) / s.tvl : 0;
  const half = s.tvl / 2;
  return {
    id, token_a: s.a, token_b: s.b, tick_spacing: s.spacing, fee_rate: fee, base_fee_rate: s.fee, dynamic_fee_enabled: s.dynamic,
    sqrt_price: BigInt(Math.round(Math.sqrt(rawPrice(s)) * Q64)).toString(),
    reserve_a: BigInt(Math.round((half / s.a.price_usd!) * 10 ** s.a.decimals!)).toString(),
    reserve_b: BigInt(Math.round((half / s.b.price_usd!) * 10 ** s.b.decimals!)).toString(),
    paused: false, url: '', created_at: now() - s.ageDays * DAY,
    tvl_usd: s.tvl, volume_24h_usd: s.vol, fees_24h_usd: fees, swaps_24h: Math.round(s.vol / (180 + rand(`sw-${id}`) * 900)),
    fee_apr, reward_apr, total_apr: fee_apr + reward_apr,
    rewards: s.rewards
      ? [{ coin_type: s.rewards.coin_type, symbol: s.rewards.symbol, decimals: s.rewards.decimals, per_day: rewardDay / s.rewards.price_usd!, price_usd: s.rewards.price_usd, apr: reward_apr, budget_left: (rewardDay / s.rewards.price_usd!) * 40 }]
      : [],
  };
}

export const POOLS: ApiPool[] = SEEDS.map(makePool);
const seedOf = (id: string) => SEEDS[POOLS.findIndex((p) => p.id === id)];
export const poolById = (id: string) => POOLS.find((p) => p.id === id);

export function listPools(opts: { search?: string; sort?: string; limit?: number; offset?: number; verified_only?: boolean }): ApiPool[] {
  let out = [...POOLS];
  const q = opts.search?.trim().toLowerCase();
  if (q) out = out.filter((p) => p.id.toLowerCase().includes(q) || `${p.token_a.symbol}/${p.token_b.symbol} ${p.token_a.name} ${p.token_b.name}`.toLowerCase().includes(q));
  const by: Record<string, (p: ApiPool) => number> = { tvl: (p) => p.tvl_usd ?? 0, volume: (p) => p.volume_24h_usd, fees: (p) => p.fees_24h_usd, newest: (p) => p.created_at };
  out.sort((x, y) => (by[opts.sort ?? 'tvl'] ?? by.tvl)(y) - (by[opts.sort ?? 'tvl'] ?? by.tvl)(x));
  return out.slice(opts.offset ?? 0, (opts.offset ?? 0) + (opts.limit ?? 100));
}

export const poolsByCoins = (a: string, b: string) => POOLS.filter((p) => (p.token_a.coin_type === a && p.token_b.coin_type === b) || (p.token_a.coin_type === b && p.token_b.coin_type === a));

export function stats(): ApiGeneralStats {
  return {
    pools: POOLS.length,
    tvl_usd: POOLS.reduce((s, p) => s + (p.tvl_usd ?? 0), 0),
    volume_24h_usd: POOLS.reduce((s, p) => s + p.volume_24h_usd, 0),
    fees_24h_usd: POOLS.reduce((s, p) => s + p.fees_24h_usd, 0),
    swaps_24h: POOLS.reduce((s, p) => s + p.swaps_24h, 0),
  };
}

function days(n: number, scale: { tvl: number; vol: number; fee: number; swaps: number }, key: string): ApiDay[] {
  const today = Math.floor(now() / DAY) * DAY;
  return Array.from({ length: n }, (_, i) => {
    const age = n - 1 - i;
    const growth = 0.55 + 0.45 * (1 - age / n);
    const wave = 0.75 + rand(`${key}-d${today - age * DAY}`) * 0.5;
    return { day: today - age * DAY, volume_usd: scale.vol * growth * wave, fees_usd: scale.fee * growth * wave, swaps: Math.round(scale.swaps * growth * wave), tvl_usd: scale.tvl * growth * (0.97 + rand(`${key}-t${age}`) * 0.06) };
  });
}

export function dailyStats(n = 30): ApiDay[] {
  const s = stats();
  return days(n, { tvl: s.tvl_usd, vol: s.volume_24h_usd, fee: s.fees_24h_usd, swaps: s.swaps_24h }, 'all');
}

export function poolHistory(id: string, n = 30): ApiDay[] {
  const p = poolById(id);
  if (!p) return [];
  return days(n, { tvl: p.tvl_usd ?? 0, vol: p.volume_24h_usd, fee: p.fees_24h_usd, swaps: p.swaps_24h }, id);
}

const STEP: Record<CandleInterval, number> = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '30m': 1800e3, '1h': 3600e3, '4h': 14400e3, '1d': DAY };

/**
 * Log-price as a smooth function of absolute time plus per-bucket noise, so every request agrees
 * with the last one and the newest candle closes at today's price.
 */
function logMove(id: string, t: number, vol: number) {
  const ph = rand(`ph-${id}`) * 1000;
  const h = t / 3600e3;
  return vol * (Math.sin(h / 9 + ph) * 2.2 + Math.sin(h / 2.7 + ph * 2) * 1.1 + Math.sin(h / 0.8 + ph * 3) * 0.5 + Math.sin(h / 41 + ph) * 3.4);
}

export function candles(id: string, interval: CandleInterval, limit = 300, invert = false): ApiCandle[] {
  const s = seedOf(id);
  const p = poolById(id);
  if (!s || !p) return [];
  const step = STEP[interval] ?? STEP['15m'];
  const last = Math.floor(now() / step) * step;
  const stable = s.a.symbol.startsWith('USD') && s.b.symbol.startsWith('USD');
  const vol = stable ? 0.0004 : 0.012 + rand(`v-${id}`) * 0.02;
  const base = s.a.price_usd! / s.b.price_usd!;
  const at = (t: number) => base * Math.exp(logMove(id, t, vol) - logMove(id, now(), vol) + (rand(`n-${id}-${interval}-${t}`) - 0.5) * vol * 0.6);
  const perBar = (p.volume_24h_usd / DAY) * step;
  const out: ApiCandle[] = [];
  for (let i = Math.min(limit, 1000) - 1; i >= 0; i--) {
    const t = last - i * step;
    let open = at(t - step), close = i === 0 ? base : at(t);
    const wick = vol * 0.35 * (0.3 + rand(`w-${id}-${interval}-${t}`));
    let high = Math.max(open, close) * (1 + wick * rand(`h-${id}-${t}`));
    let low = Math.min(open, close) * (1 - wick * rand(`l-${id}-${t}`));
    if (invert) [open, close, high, low] = [1 / open, 1 / close, 1 / low, 1 / high];
    const v = perBar * (0.3 + rand(`vb-${id}-${interval}-${t}`) * 1.4);
    out.push({ time: t, open, high, low, close, volume_a: v / s.a.price_usd!, volume_b: v / s.b.price_usd!, volume_usd: v, trades: Math.max(1, Math.round(v / 600)) });
  }
  return out;
}

export function depth(id: string): ApiDepth {
  const s = seedOf(id);
  if (!s) return { current_tick: 0, active_liquidity: '0', ticks: [] };
  const raw = rawPrice(s);
  const current = tickOf(raw);
  const width = s.spacing * 4;
  const start = Math.floor(current / width) * width - width * 30;
  const scale = 10 ** ((s.a.decimals! + s.b.decimals!) / 2);
  const ticks = Array.from({ length: 61 }, (_, i) => {
    const tick = start + i * width;
    const d = (i - 30) / 9;
    const liq = (Math.exp(-d * d) * 0.85 + 0.12 + Math.exp(-(((i - 38) / 4) ** 2)) * 0.25) * (0.8 + rand(`dp-${id}-${i}`) * 0.4);
    const price = 1.0001 ** tick / 10 ** (s.b.decimals! - s.a.decimals!);
    return { tick, liquidity: BigInt(Math.round(liq * s.tvl * scale)).toString(), price };
  });
  return { current_tick: current, active_liquidity: ticks[30].liquidity, ticks };
}

function makeSwap(p: ApiPool, key: string, t: number, sender?: string): ApiSwap {
  const usdValue = 40 + rand(`${key}-v`) ** 3 * 24_000;
  const atob = rand(`${key}-d`) < 0.5;
  const tin = atob ? p.token_a : p.token_b, tout = atob ? p.token_b : p.token_a;
  const fee = usdValue * (p.fee_rate / 1e6);
  return {
    digest: hex(`${key}-dg`, 44), event_seq: 0, sender: sender ?? `0x${hex(`${key}-s`)}`, atob,
    amount_in: BigInt(Math.round((usdValue / tin.price_usd!) * 10 ** tin.decimals!)).toString(),
    amount_out: BigInt(Math.round(((usdValue - fee) / tout.price_usd!) * 10 ** tout.decimals!)).toString(),
    fee_amount: BigInt(Math.round((fee / tin.price_usd!) * 10 ** tin.decimals!)).toString(),
    after_sqrt_price: p.sqrt_price, volume_usd: usdValue, timestamp_ms: t, pool_id: p.id,
  };
}

export function poolSwaps(id: string, limit = 25): ApiSwap[] {
  const p = poolById(id);
  if (!p) return [];
  const gap = Math.max(8_000, DAY / Math.max(1, p.swaps_24h));
  const last = Math.floor(now() / gap) * gap;
  return Array.from({ length: limit }, (_, i) => makeSwap(p, `${id}-${last - i * gap}`, last - i * gap - rand(`${id}-j${i}`) * gap * 0.8));
}

export function accountSwaps(limit = 20): ApiSwap[] {
  const base = Math.floor(now() / 3600e3) * 3600e3;
  return Array.from({ length: Math.min(limit, 12) }, (_, i) => {
    const p = POOLS[Math.floor(rand(`acct-${i}`) * 8)];
    return makeSwap(p, `acct-${i}`, base - i * 5.3 * 3600e3, DEMO_ACCOUNT);
  });
}

export function feeHistory(id: string, limit = 12): ApiFeeChange[] {
  const p = poolById(id);
  if (!p?.dynamic_fee_enabled) return [];
  const last = Math.floor(now() / 1800e3) * 1800e3;
  let fee = p.fee_rate;
  return Array.from({ length: limit }, (_, i) => {
    const before = Math.max(p.base_fee_rate, Math.round(fee * (0.8 + rand(`fh-${id}-${i}`) * 0.35)));
    const row = { fee_before: before, fee_after: fee, volatility: rand(`fv-${id}-${i}`) * 0.08, turnover: rand(`ft-${id}-${i}`) * 2, created_at: last - i * 2.6 * 3600e3 };
    fee = before;
    return row;
  });
}

export function positions(): ApiPosition[] {
  const make = (i: number, inRange: boolean, valueUsd: number, widthMul: number): ApiPosition => {
    const s = SEEDS[i], p = POOLS[i];
    const cur = tickOf(rawPrice(s));
    const w = s.spacing * widthMul;
    const centre = inRange ? Math.round(cur / s.spacing) * s.spacing : Math.round(cur / s.spacing) * s.spacing + w * 2;
    const shareA = inRange ? 0.5 : 1;
    return {
      id: `0x${hex(`pos-${i}`)}`, pool_id: p.id, owner: DEMO_ACCOUNT, tick_lower: centre - w, tick_upper: centre + w,
      liquidity: BigInt(Math.round(valueUsd * 1e9)).toString(), status: 'open', opened_at: now() - (12 + i * 5) * DAY, group: `0x${hex(`grp-${i}`)}`, burned_position_id: null, in_range: inRange,
      amount_a: BigInt(Math.round(((valueUsd * shareA) / s.a.price_usd!) * 10 ** s.a.decimals!)).toString(),
      amount_b: BigInt(Math.round(((valueUsd * (1 - shareA)) / s.b.price_usd!) * 10 ** s.b.decimals!)).toString(),
      value_usd: valueUsd,
    };
  };
  // A seven-bin Curve deposit on SUI / USDC: USDC below the price, SUI above, both in the active bin.
  const curve = (i: number, n: number, total: number, widthMul: number): ApiPosition[] => {
    const s = SEEDS[i], p = POOLS[i];
    const w = s.spacing * widthMul;
    const active = Math.floor(tickOf(rawPrice(s)) / w) * w;
    const half = Math.floor(n / 2);
    const weights = Array.from({ length: n }, (_, k) => Math.exp(-(((k - half) / (half || 1)) ** 2) * 1.6));
    const sum = weights.reduce((a, b) => a + b, 0);
    return weights.map((wt, k) => {
      const lower = active + (k - half) * w, side = k < half ? 'B' : k > half ? 'A' : 'AB';
      const v = (total * wt) / sum, shareA = side === 'A' ? 1 : side === 'B' ? 0 : 0.5;
      return {
        id: `0x${hex(`bin-${i}-${k}`)}`, pool_id: p.id, owner: DEMO_ACCOUNT, tick_lower: lower, tick_upper: lower + w,
        liquidity: BigInt(Math.round(v * 1e9)).toString(), status: 'open', opened_at: now() - 3 * DAY, group: `0x${hex(`grp-bins-${i}`)}`, burned_position_id: null,
        in_range: side === 'AB',
        amount_a: BigInt(Math.round(((v * shareA) / s.a.price_usd!) * 10 ** s.a.decimals!)).toString(),
        amount_b: BigInt(Math.round(((v * (1 - shareA)) / s.b.price_usd!) * 10 ** s.b.decimals!)).toString(),
        value_usd: v,
      };
    });
  };
  return [...curve(0, 7, 9_840.5, 2), make(0, true, 18_402.1, 12), make(7, true, 6_408.3, 30), make(6, false, 2_115.75, 15)];
}

export const BALANCES: Record<string, number> = { SUI: 2_840.5, USDC: 12_450.2, USDT: 1_200, DEEP: 18_400, WAL: 3_210, LOFI: 920_000, WBTC: 0.042, WETH: 0.8, FROST: 4_100, NS: 0 };

export const CONFIG = {
  clmm_package: `0x${hex('clmm')}`, integrate_package: `0x${hex('integrate')}`, global_config: `0x${hex('global')}`,
  pools: `0x${hex('pools')}`, partners: `0x${hex('partners')}`, rewarder_vault: `0x${hex('vault')}`,
};
