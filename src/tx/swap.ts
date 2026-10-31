import { Transaction, coinWithBalance } from '@mysten/sui/transactions';
import { normalizeStructTag } from '@mysten/sui/utils';
import { sameCoin } from '../coins.js';
import { CLOCK, type YetiSwapConfig } from '../config.js';
import { MAX_SQRT_PRICE, MIN_SQRT_PRICE } from '../math/tick.js';
import type { PoolRef } from '../types.js';

const SUI = normalizeStructTag('0x2::sui::SUI');

/** Spends from the gas coin for SUI, from the wallet's coins for anything else. */
export function coinIn(coinType: string, balance: bigint) {
  return coinWithBalance({ type: coinType, balance, useGasCoin: normalizeStructTag(coinType) === SUI });
}

export interface SwapParams {
  pool: PoolRef;
  a2b: boolean;
  byAmountIn: boolean;
  /** The input if byAmountIn, otherwise the output. */
  amount: bigint;
  /** Minimum out if byAmountIn, otherwise maximum in. */
  amountLimit: bigint;
  sqrtPriceLimit?: bigint;
  partner?: string;
}

export function buildSwap(config: YetiSwapConfig, params: SwapParams, tx = new Transaction()): Transaction {
  const { pool, a2b, byAmountIn, amount, amountLimit, partner } = params;
  const coinType = a2b ? pool.coinTypeA : pool.coinTypeB;
  const limit = params.sqrtPriceLimit ?? (a2b ? MIN_SQRT_PRICE : MAX_SQRT_PRICE);
  const name = `swap_${a2b ? 'a2b' : 'b2a'}${partner ? '_with_partner' : ''}`;
  tx.moveCall({
    target: `${config.integratePackage}::pool_script::${name}`,
    typeArguments: [pool.coinTypeA, pool.coinTypeB],
    arguments: [
      tx.object(config.globalConfig),
      tx.object(pool.id),
      ...(partner ? [tx.object(partner)] : []),
      tx.add(coinIn(coinType, byAmountIn ? amount : amountLimit)),
      tx.pure.bool(byAmountIn),
      tx.pure.u64(amount),
      tx.pure.u64(amountLimit),
      tx.pure.u128(limit),
      tx.object(CLOCK),
    ],
  });
  return tx;
}

export interface RouteParams {
  /** Holds the input coin and the middle coin. */
  first: PoolRef;
  /** Holds the middle coin and the output coin. */
  second: PoolRef;
  coinIn: string;
  coinMiddle: string;
  coinOut: string;
  byAmountIn: boolean;
  amount: bigint;
  amountLimit: bigint;
  partner?: string;
  /** Receives the output and any unspent input. */
  recipient: string;
}

/** A two-hop swap. The router picks its function from which way round each pool holds the coins. */
export function buildRouteSwap(config: YetiSwapConfig, params: RouteParams, tx = new Transaction()): Transaction {
  const { first, second, byAmountIn, amount, amountLimit, partner, recipient } = params;
  const firstForward = sameCoin(first.coinTypeA, params.coinIn);
  const secondForward = sameCoin(second.coinTypeA, params.coinMiddle);
  const shape = `swap_${firstForward ? 'ab' : 'ba'}_${secondForward ? 'bc' : 'cb'}`;
  const module = partner ? 'router_with_partner' : 'router';
  const name = partner ? `${shape}_with_partner` : shape;
  const typeArguments = [params.coinIn, params.coinMiddle, params.coinOut];
  const coinTo = tx.moveCall({ target: '0x2::coin::zero', typeArguments: [params.coinOut] });
  const [left, out] = tx.moveCall({
    target: `${config.integratePackage}::${module}::${name}`,
    typeArguments,
    arguments: [
      tx.object(config.globalConfig),
      tx.object(first.id),
      tx.object(second.id),
      ...(partner ? [tx.object(partner)] : []),
      tx.add(coinIn(params.coinIn, byAmountIn ? amount : amountLimit)),
      coinTo,
      tx.pure.bool(byAmountIn),
      tx.pure.u64(byAmountIn ? amount : 0n),
      tx.pure.u64(byAmountIn ? 0n : amount),
      tx.pure.u128(firstForward ? MIN_SQRT_PRICE : MAX_SQRT_PRICE),
      tx.pure.u128(secondForward ? MIN_SQRT_PRICE : MAX_SQRT_PRICE),
      tx.pure.u64(amountLimit),
      tx.object(CLOCK),
    ],
  });
  if (byAmountIn) {
    tx.moveCall({ target: '0x2::coin::destroy_zero', typeArguments: [params.coinIn], arguments: [left!] });
    tx.transferObjects([out!], recipient);
  } else {
    tx.transferObjects([left!, out!], recipient);
  }
  return tx;
}
