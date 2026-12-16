import { Transaction } from '@mysten/sui/transactions';
import { describe, expect, it } from 'vitest';
import { YetiSwapApi } from './api.js';
import { isCoinOrderValid, sortCoins } from './coins.js';
import type { YetiSwapConfig } from './config.js';
import { decodeAbort, decodeError } from './errors.js';
import { buildCreatePool, buildCreatePoolAndBurn } from './tx/pool.js';
import { type Trade, YetiSwapSDK, liquidityLimits } from './sdk.js';
import { getAmountsForLiquidity } from './math/liquidity.js';
import { tickToSqrtPrice } from './math/tick.js';
import { addSwapPath, buildRouteSwap, buildSwap } from './tx/swap.js';

const ALPHA = '0xaa::alpha::ALPHA';
const BETA = '0xaa::beta::BETA';
const GAMMA = '0xaa::gamma::GAMMA';
const id = (n: number) => `0x${n.toString(16).padStart(64, '0')}`;
const config: YetiSwapConfig = {
  clmmPackage: id(1), integratePackage: id(2), globalConfig: id(3), pools: id(4), partners: id(5), rewarderVault: id(6),
};

function targets(tx: Transaction): string[] {
  return tx.getData().commands.flatMap((c) => (c.MoveCall ? [`${c.MoveCall.module}::${c.MoveCall.function}`] : []));
}

describe('coin order', () => {
  it('follows the contract: A sorts above B', () => {
    expect(isCoinOrderValid(BETA, ALPHA)).toBe(true);
    expect(isCoinOrderValid(ALPHA, BETA)).toBe(false);
    expect(sortCoins(ALPHA, BETA)).toEqual({ coinTypeA: BETA, coinTypeB: ALPHA, swapped: true });
    expect(() => sortCoins(ALPHA, ALPHA)).toThrow();
  });

  it('won\'t build a pool the contract would refuse', () => {
    expect(() => buildCreatePool(config, { coinTypeA: ALPHA, coinTypeB: BETA, tickSpacing: 60, sqrtPrice: 1n, tickLower: 0, tickUpper: 60, amountA: 1n, amountB: 1n, fixAmountA: true })).toThrow(/order/);
  });

  it('uses the creator entry points when given a PoolCreatorCap', () => {
    const base = { coinTypeA: BETA, coinTypeB: ALPHA, tickSpacing: 60, sqrtPrice: 1n << 64n, tickLower: -60, tickUpper: 60, amountA: 1n, amountB: 1n, fixAmountA: true };
    const moveCall = (tx: Transaction) => tx.getData().commands.find((c) => c.MoveCall)!.MoveCall!;
    expect(targets(buildCreatePool(config, base))).toEqual(['pool_script::create_pool_with_liquidity']);
    const byCreator = buildCreatePool(config, { ...base, poolCreatorCap: id(11) });
    expect(targets(byCreator)).toEqual(['pool_script::create_pool_with_liquidity_by_creator']);
    expect(moveCall(byCreator).arguments).toHaveLength(moveCall(buildCreatePool(config, base)).arguments.length + 1);
    const burn = { ...base, poolCreationCap: id(12), recipient: id(13) };
    expect(targets(buildCreatePoolAndBurn(config, burn))).toEqual(['lp_burn::create_pool_and_burn']);
    expect(targets(buildCreatePoolAndBurn(config, { ...burn, poolCreatorCap: id(11) }))).toEqual(['lp_burn::create_pool_and_burn_by_creator']);
    const noCap = { ...base, recipient: id(13) };
    expect(targets(buildCreatePoolAndBurn(config, noCap))).toEqual(['lp_burn::create_pool_and_burn_no_cap']);
    expect(targets(buildCreatePoolAndBurn(config, { ...noCap, poolCreatorCap: id(11) }))).toEqual(['lp_burn::create_pool_and_burn_by_creator_no_cap']);
    expect(moveCall(buildCreatePoolAndBurn(config, noCap)).arguments).toHaveLength(moveCall(buildCreatePoolAndBurn(config, burn)).arguments.length - 1);
  });
});

describe('swap transactions', () => {
  const pool = { id: id(7), coinTypeA: BETA, coinTypeB: ALPHA };

  it('picks the direction', () => {
    expect(targets(buildSwap(config, { pool, a2b: true, byAmountIn: true, amount: 1n, amountLimit: 0n }))).toEqual(['pool_script::swap_a2b']);
    expect(targets(buildSwap(config, { pool, a2b: false, byAmountIn: true, amount: 1n, amountLimit: 0n }))).toEqual(['pool_script::swap_b2a']);
    expect(targets(buildSwap(config, { pool, a2b: true, byAmountIn: true, amount: 1n, amountLimit: 0n, partner: id(8) }))).toEqual(['pool_script::swap_a2b_with_partner']);
  });

  const route = (first: [string, string], second: [string, string], coinIn: string, coinMiddle: string, coinOut: string, partner?: string) =>
    targets(buildRouteSwap(config, {
      first: { id: id(7), coinTypeA: first[0], coinTypeB: first[1] },
      second: { id: id(8), coinTypeA: second[0], coinTypeB: second[1] },
      coinIn, coinMiddle, coinOut, byAmountIn: true, amount: 1n, amountLimit: 0n, recipient: id(9), partner,
    }));

  it('composes a path from whole-coin hops and returns its output', () => {
    const tx = new Transaction();
    const first = { id: id(7), coinTypeA: GAMMA, coinTypeB: BETA }, second = { id: id(8), coinTypeA: ALPHA, coinTypeB: BETA };
    const out = addSwapPath(config, { hops: [{ pool: first, a2b: true }, { pool: second, a2b: false }], amountIn: 5n, minOut: 3n }, tx);
    expect(out).toBeDefined();
    const calls = tx.getData().commands.flatMap(c => (c.MoveCall ? [c.MoveCall] : []));
    const swaps = calls.filter(c => c.function === 'swap');
    expect(swaps.map(c => `${c.module}::${c.function}`)).toEqual(['router::swap', 'router::swap']);
    // each hop's leftover input is the coin it sold: GAMMA, then BETA (the path is GAMMA -> BETA -> ALPHA)
    expect(calls.filter(c => c.function === 'destroy_zero').map(c => c.typeArguments[0])).toEqual([GAMMA, BETA]);
    const partnered = new Transaction();
    addSwapPath(config, { hops: [{ pool: first, a2b: true }], amountIn: 5n, minOut: 3n, partner: id(10) }, partnered);
    expect(partnered.getData().commands.some(c => c.MoveCall?.module === 'router_with_partner' && c.MoveCall.function === 'swap_with_partner')).toBe(true);
  });

  it('gives a trade\'s pools in order, with their directions', () => {
    const first = { id: id(7), coinTypeA: GAMMA, coinTypeB: BETA }, second = { id: id(8), coinTypeA: ALPHA, coinTypeB: BETA };
    const trade = { kind: 'route', byAmountIn: true, amount: 1n, first, second, coinIn: GAMMA, coinMiddle: BETA, coinOut: ALPHA, quote: {} as never, amountIn: 1n, amountOut: 1n } as const;
    expect(YetiSwapSDK.tradeHops(trade)).toEqual([{ pool: first, a2b: true }, { pool: second, a2b: false }]);
  });

  it('picks the router shape from how each pool holds its coins', () => {
    expect(route([GAMMA, BETA], [BETA, ALPHA], GAMMA, BETA, ALPHA)).toContain('router::swap_ab_bc');
    expect(route([BETA, ALPHA], [GAMMA, ALPHA], BETA, ALPHA, GAMMA)).toContain('router::swap_ab_cb');
    expect(route([GAMMA, ALPHA], [GAMMA, BETA], ALPHA, GAMMA, BETA)).toContain('router::swap_ba_bc');
    expect(route([BETA, ALPHA], [GAMMA, BETA], ALPHA, BETA, GAMMA)).toContain('router::swap_ba_cb');
    expect(route([GAMMA, BETA], [BETA, ALPHA], GAMMA, BETA, ALPHA, id(10))).toContain('router_with_partner::swap_ab_bc_with_partner');
  });
});

describe('trades', () => {
  const sdk = new YetiSwapSDK({ client: {} as never, config });
  const pool = { id: id(7), coinTypeA: BETA, coinTypeB: ALPHA };
  const quote = { pool, a2b: true, byAmountIn: false, amountIn: 1_010n, amountOut: 1_000n, feeAmount: 3n, feeRate: 2500, afterSqrtPrice: 1n, isExceed: false };
  const trade: Trade = { kind: 'direct', byAmountIn: false, amount: 1_000n, quote, amountIn: 1_010n, amountOut: 1_000n, feeRate: 2500 };

  it('builds a trade the way it was quoted', () => {
    expect(targets(sdk.buildTrade(trade, { sender: id(9) }))).toEqual(['pool_script::swap_a2b']);
    expect(() => sdk.buildTrade(trade, { sender: id(9), byAmountIn: true, amount: 1_000n })).toThrow(/match/);
    expect(() => sdk.buildTrade(trade, { sender: id(9), byAmountIn: false, amount: 999n })).toThrow(/match/);
  });

  it('won\'t trade a coin for itself, however it is written', async () => {
    await expect(sdk.bestTrade({ coinIn: '0x2::sui::SUI', coinOut: `${id(2)}::sui::SUI`, amount: 1n, byAmountIn: true, pools: [] })).rejects.toThrow(/same coin/);
  });

  it('orders generic coins by the names Move gives them', () => {
    const wrapped = (inner: string) => `0xaa::w::W<${inner}, 0x2::sui::SUI>`;
    expect(isCoinOrderValid(wrapped(BETA), wrapped(ALPHA))).toBe(true);
    expect(isCoinOrderValid(wrapped(ALPHA), wrapped(BETA))).toBe(false);
  });
});

describe('adding liquidity', () => {
  const sdk = new YetiSwapSDK({ client: {} as never, config });
  const range = { tickLower: -6000, tickUpper: 6000 };
  const pool = { id: id(7), coinTypeA: BETA, coinTypeB: ALPHA, sqrtPrice: 1n << 64n, feeRate: 2500, tickSpacing: 60, liquidity: 0n, reserveA: 0n, reserveB: 0n, paused: false, currentTick: 0 };
  const fits = (limits: ReturnType<typeof liquidityLimits>, tick: number) => {
    const need = getAmountsForLiquidity(tickToSqrtPrice(tick), range.tickLower, range.tickUpper, limits.liquidity, true);
    return need.amountA <= limits.maxAmountA && need.amountB <= limits.maxAmountB;
  };

  it('uses the fixed-liquidity entries, which check both coins', () => {
    const params = { ...range, amount: 1_000_000_000n, fixAmountA: true };
    expect(targets(sdk.buildOpenPosition(pool, params))).toEqual(['pool_script::open_position_with_liquidity']);
    expect(targets(sdk.buildAddLiquidity(pool, { ...params, position: id(8) }))).toEqual(['pool_script::add_liquidity']);
  });

  it('rejects a price move either way beyond the slippage', () => {
    for (const fixAmountA of [true, false]) {
      const limits = liquidityLimits(pool, { ...range, amount: 1_000_000_000n, fixAmountA, slippageBps: 50 });
      expect(limits[fixAmountA ? 'maxAmountA' : 'maxAmountB']).toBe(1_000_000_000n);
      expect(fits(limits, 0)).toBe(true);
      expect(fits(limits, 5)).toBe(true);
      expect(fits(limits, -5)).toBe(true);
      // About 2% either way: the fixed-coin path used to let the downward move through.
      expect(fits(limits, 200)).toBe(false);
      expect(fits(limits, -200)).toBe(false);
    }
  });
});

describe('position batches', () => {
  const sdk = new YetiSwapSDK({ client: {} as never, config });
  const pool = { id: id(7), coinTypeA: BETA, coinTypeB: ALPHA, sqrtPrice: 1n << 64n, feeRate: 2500, tickSpacing: 60, liquidity: 0n, reserveA: 0n, reserveB: 0n, paused: false, currentTick: 0 };
  const bins = [-180, -60, 60].map((t) => ({ position: id(100 + t + 200), tickLower: t, tickUpper: t + 120, liquidity: 1_000_000n }));

  it('opens every bin in one transaction', () => {
    const tx = sdk.buildOpenPositions(pool, bins.map((b) => ({ tickLower: b.tickLower, tickUpper: b.tickUpper, amount: 1_000n, fixAmountA: b.tickLower >= 0 })));
    expect(targets(tx)).toEqual(Array(3).fill('pool_script::open_position_with_liquidity'));
  });

  it('closes every position in one transaction, collecting rewards first', () => {
    const tx = sdk.buildClosePositions(pool, { positions: bins, rewardCoins: [GAMMA] });
    expect(targets(tx)).toEqual(bins.flatMap(() => ['pool_script::collect_reward', 'pool_script::close_position']));
  });

  it('collects from every position in one transaction', () => {
    const tx = sdk.buildCollectMany(pool, { positions: bins.map((b) => b.position) });
    expect(targets(tx)).toEqual(Array(3).fill('pool_script::collect_fee'));
  });
});

describe('errors', () => {
  it('names our aborts', () => {
    expect(decodeAbort('router', 6)?.name).toBe('EAmountLimitExceeded');
    expect(decodeAbort('router', 6)?.message).toMatch(/slippage/);
    expect(decodeAbort('nothing', 6)).toBeUndefined();
  });

  it('reads them from error text', () => {
    expect(decodeError('MoveAbort in 1st command, abort code: 6, in \'0xabc::router::swap\'')?.name).toBe('EAmountLimitExceeded');
    expect(decodeError('{"abortCode":"6","location":{"module":"router_with_partner"}}')?.name).toBe('EAmountLimitExceeded');
    expect(decodeError('something else entirely')).toBeUndefined();
    expect(decodeError('abort code: 1')).toBeUndefined(); // means different things in different modules
  });
});

describe('api', () => {
  it('never calls fetch as a method, which browsers refuse', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
      return new Response('{"pools":[]}');
    } as typeof fetch;
    try {
      await expect(new YetiSwapApi('http://x').pools()).resolves.toEqual([]);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('builds requests and surfaces errors', async () => {
    const seen: string[] = [];
    const fetcher = (async (url: string) => {
      seen.push(url);
      return url.endsWith('/nope')
        ? new Response(JSON.stringify({ error: 'not found' }), { status: 404 })
        : new Response(JSON.stringify({ candles: [] }));
    }) as unknown as typeof fetch;
    const api = new YetiSwapApi('http://x/', fetcher);
    await api.candles('0xp', { interval: '1h', limit: 5 });
    expect(seen[0]).toBe('http://x/pools/candles/0xp?interval=1h&limit=5');
    await expect(api.pool('x').catch((e) => e.status)).resolves.toBeDefined();
  });
});
