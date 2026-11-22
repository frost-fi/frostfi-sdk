import { Transaction } from '@mysten/sui/transactions';
import { CLOCK, type YetiSwapConfig } from '../config.js';
import { tickToU32 } from '../math/tick.js';
import type { PoolRef } from '../types.js';
import { coinIn } from './swap.js';

const target = (config: YetiSwapConfig, module: string, name: string) => `${config.integratePackage}::${module}::${name}`;
const types = (pool: PoolRef) => [pool.coinTypeA, pool.coinTypeB];

export interface OpenPositionParams {
  pool: PoolRef;
  tickLower: number;
  tickUpper: number;
  /** The fixed coin's exact amount and the other coin's maximum, whichever way fixAmountA points. */
  amountA: bigint;
  amountB: bigint;
  fixAmountA: boolean;
  /**
   * The least liquidity the deposit must mint, or the call aborts. The other coin's maximum stops a price move one
   * way; this stops the other. Take it from `getLiquidityForAmount` less your slippage. Defaults to 0: no bound.
   */
  minLiquidity?: bigint;
}

/**
 * Opens a position sized from one coin. Unused coin comes back to the sender. Pass `minLiquidity` for any deposit
 * that can be front-run: without it a price move that lowers the other coin's need is never rejected.
 */
export function buildOpenPosition(config: YetiSwapConfig, params: OpenPositionParams, tx = new Transaction()): Transaction {
  const { pool, amountA, amountB } = params;
  tx.moveCall({
    target: target(config, 'pool_script', 'open_position_with_liquidity_by_fix_coin'),
    typeArguments: types(pool),
    arguments: [
      tx.object(config.globalConfig),
      tx.object(pool.id),
      tx.pure.u32(tickToU32(params.tickLower)),
      tx.pure.u32(tickToU32(params.tickUpper)),
      tx.add(coinIn(pool.coinTypeA, amountA)),
      tx.add(coinIn(pool.coinTypeB, amountB)),
      tx.pure.u64(amountA),
      tx.pure.u64(amountB),
      tx.pure.bool(params.fixAmountA),
      tx.pure.u128(params.minLiquidity ?? 0n),
      tx.object(CLOCK),
    ],
  });
  return tx;
}

export interface AddLiquidityParams {
  pool: PoolRef;
  position: string;
  amountA: bigint;
  amountB: bigint;
  fixAmountA: boolean;
  /** As in `OpenPositionParams`. */
  minLiquidity?: bigint;
}

export function buildAddLiquidity(config: YetiSwapConfig, params: AddLiquidityParams, tx = new Transaction()): Transaction {
  const { pool, amountA, amountB } = params;
  tx.moveCall({
    target: target(config, 'pool_script', 'add_liquidity_by_fix_coin'),
    typeArguments: types(pool),
    arguments: [
      tx.object(config.globalConfig),
      tx.object(pool.id),
      tx.object(params.position),
      tx.add(coinIn(pool.coinTypeA, amountA)),
      tx.add(coinIn(pool.coinTypeB, amountB)),
      tx.pure.u64(amountA),
      tx.pure.u64(amountB),
      tx.pure.bool(params.fixAmountA),
      tx.pure.u128(params.minLiquidity ?? 0n),
      tx.object(CLOCK),
    ],
  });
  return tx;
}

export interface LiquidityLimits {
  liquidity: bigint;
  /** The most of each coin the call may take. With liquidity fixed, a price move either way raises one of them. */
  maxAmountA: bigint;
  maxAmountB: bigint;
}

/** Opens a position with a fixed liquidity, spending at most the two maximums. Unused coin comes back to the sender. */
export function buildOpenPositionWithLiquidity(
  config: YetiSwapConfig,
  params: LiquidityLimits & { pool: PoolRef; tickLower: number; tickUpper: number },
  tx = new Transaction(),
): Transaction {
  const { pool, maxAmountA, maxAmountB } = params;
  tx.moveCall({
    target: target(config, 'pool_script', 'open_position_with_liquidity'),
    typeArguments: types(pool),
    arguments: [
      tx.object(config.globalConfig),
      tx.object(pool.id),
      tx.pure.u32(tickToU32(params.tickLower)),
      tx.pure.u32(tickToU32(params.tickUpper)),
      tx.add(coinIn(pool.coinTypeA, maxAmountA)),
      tx.add(coinIn(pool.coinTypeB, maxAmountB)),
      tx.pure.u64(maxAmountA),
      tx.pure.u64(maxAmountB),
      tx.pure.u128(params.liquidity),
      tx.object(CLOCK),
    ],
  });
  return tx;
}

/** Adds a fixed liquidity to a position, spending at most the two maximums. */
export function buildAddLiquidityWithLiquidity(
  config: YetiSwapConfig,
  params: LiquidityLimits & { pool: PoolRef; position: string },
  tx = new Transaction(),
): Transaction {
  const { pool, maxAmountA, maxAmountB } = params;
  tx.moveCall({
    target: target(config, 'pool_script', 'add_liquidity'),
    typeArguments: types(pool),
    arguments: [
      tx.object(config.globalConfig),
      tx.object(pool.id),
      tx.object(params.position),
      tx.add(coinIn(pool.coinTypeA, maxAmountA)),
      tx.add(coinIn(pool.coinTypeB, maxAmountB)),
      tx.pure.u64(maxAmountA),
      tx.pure.u64(maxAmountB),
      tx.pure.u128(params.liquidity),
      tx.object(CLOCK),
    ],
  });
  return tx;
}

export interface RemoveLiquidityParams {
  pool: PoolRef;
  position: string;
  liquidity: bigint;
  minAmountA: bigint;
  minAmountB: bigint;
}

export function buildRemoveLiquidity(config: YetiSwapConfig, params: RemoveLiquidityParams, tx = new Transaction()): Transaction {
  tx.moveCall({
    target: target(config, 'pool_script', 'remove_liquidity'),
    typeArguments: types(params.pool),
    arguments: [
      tx.object(config.globalConfig),
      tx.object(params.pool.id),
      tx.object(params.position),
      tx.pure.u128(params.liquidity),
      tx.pure.u64(params.minAmountA),
      tx.pure.u64(params.minAmountB),
      tx.object(CLOCK),
    ],
  });
  return tx;
}

export interface CollectParams {
  pool: PoolRef;
  position: string;
  /** Coin types of the pool's rewarders, in any order. */
  rewardCoins?: string[];
}

/** Collects fees and every reward. Closing a position requires rewards to be collected first. */
export function buildCollect(config: YetiSwapConfig, params: CollectParams, tx = new Transaction()): Transaction {
  const { pool, position } = params;
  tx.moveCall({
    target: target(config, 'pool_script', 'collect_fee'),
    typeArguments: types(pool),
    arguments: [tx.object(config.globalConfig), tx.object(pool.id), tx.object(position)],
  });
  for (const reward of params.rewardCoins ?? []) {
    tx.moveCall({
      target: target(config, 'pool_script', 'collect_reward'),
      typeArguments: [...types(pool), reward],
      arguments: [tx.object(config.globalConfig), tx.object(pool.id), tx.object(position), tx.object(config.rewarderVault), tx.object(CLOCK)],
    });
  }
  return tx;
}

export interface ClosePositionParams extends CollectParams {
  minAmountA: bigint;
  minAmountB: bigint;
}

/** Collects rewards, then closes: withdraws everything, including fees, and deletes the position. */
export function buildClosePosition(config: YetiSwapConfig, params: ClosePositionParams, tx = new Transaction()): Transaction {
  const { pool, position } = params;
  for (const reward of params.rewardCoins ?? []) {
    tx.moveCall({
      target: target(config, 'pool_script', 'collect_reward'),
      typeArguments: [...types(pool), reward],
      arguments: [tx.object(config.globalConfig), tx.object(pool.id), tx.object(position), tx.object(config.rewarderVault), tx.object(CLOCK)],
    });
  }
  tx.moveCall({
    target: target(config, 'pool_script', 'close_position'),
    typeArguments: types(pool),
    arguments: [
      tx.object(config.globalConfig),
      tx.object(pool.id),
      tx.object(position),
      tx.pure.u64(params.minAmountA),
      tx.pure.u64(params.minAmountB),
      tx.object(CLOCK),
    ],
  });
  return tx;
}

/**
 * Locks a position's liquidity for good. There is no way back: the principal can never be withdrawn. Fees and
 * rewards stay collectable by whoever holds the BurnedPosition.
 */
export function buildBurnPosition(config: YetiSwapConfig, params: { pool: PoolRef; position: string }, tx = new Transaction()): Transaction {
  tx.moveCall({
    target: target(config, 'lp_burn_script', 'burn_position'),
    typeArguments: types(params.pool),
    arguments: [tx.object(config.globalConfig), tx.object(params.pool.id), tx.object(params.position)],
  });
  return tx;
}

export function buildCollectBurned(
  config: YetiSwapConfig,
  params: { pool: PoolRef; burnedPosition: string; rewardCoins?: string[] },
  tx = new Transaction(),
): Transaction {
  const { pool, burnedPosition } = params;
  tx.moveCall({
    target: target(config, 'lp_burn_script', 'collect_fee'),
    typeArguments: types(pool),
    arguments: [tx.object(config.globalConfig), tx.object(pool.id), tx.object(burnedPosition)],
  });
  for (const reward of params.rewardCoins ?? []) {
    tx.moveCall({
      target: target(config, 'lp_burn_script', 'collect_reward'),
      typeArguments: [...types(pool), reward],
      arguments: [tx.object(config.globalConfig), tx.object(pool.id), tx.object(burnedPosition), tx.object(config.rewarderVault), tx.object(CLOCK)],
    });
  }
  return tx;
}
