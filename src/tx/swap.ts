import { Transaction, coinWithBalance, type TransactionObjectArgument } from '@mysten/sui/transactions';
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

/** One pool of a composed swap, and which way it trades. */
export interface SwapHop {
  pool: PoolRef;
  /** True when the hop sells the pool's coin A. */
  a2b: boolean;
}

/**
 * Adds an exact-in swap through one or more pools to `tx` and returns the output coin, for composing with other
 * steps in the same transaction (another venue's swap, a transfer). Nothing is sent to anyone.
 *
 * The first hop spends `input` in full, or `amountIn` taken from the wallet when `input` is not given. Every later hop
 * spends the whole output of the hop before it, so the path never leaves coins in between. Only the last hop checks
 * `minOut`; the earlier hops are bounded by it. Each hop's leftover input is zero by construction and is destroyed.
 */
export function addSwapPath(
  config: YetiSwapConfig,
  params: { hops: SwapHop[]; input?: TransactionObjectArgument; amountIn: bigint; minOut: bigint; partner?: string },
  tx: Transaction,
): TransactionObjectArgument {
  const { hops, partner } = params;
  if (!hops.length) throw new Error('a swap path needs at least one pool');
  let coin: TransactionObjectArgument = params.input ?? tx.add(coinIn(hopCoinIn(hops[0]!), params.amountIn));
  hops.forEach((hop, i) => {
    const { pool, a2b } = hop;
    const last = i === hops.length - 1;
    const zeroOther = tx.moveCall({ target: '0x2::coin::zero', typeArguments: [a2b ? pool.coinTypeB : pool.coinTypeA] });
    const [coinA, coinB] = tx.moveCall({
      target: partner ? `${config.integratePackage}::router_with_partner::swap_with_partner` : `${config.integratePackage}::router::swap`,
      typeArguments: [pool.coinTypeA, pool.coinTypeB],
      arguments: [
        tx.object(config.globalConfig),
        tx.object(pool.id),
        ...(partner ? [tx.object(partner)] : []),
        a2b ? coin : zeroOther,
        a2b ? zeroOther : coin,
        tx.pure.bool(a2b),
        tx.pure.bool(true),
        // the first hop from the wallet spends exactly `amountIn`; every other hop spends its whole input coin
        tx.pure.u64(i === 0 && !params.input ? params.amountIn : 0n),
        tx.pure.u128(a2b ? MIN_SQRT_PRICE : MAX_SQRT_PRICE),
        tx.pure.bool(i > 0 || !!params.input),
        tx.pure.u64(last ? params.minOut : 0n),
        tx.object(CLOCK),
      ],
    });
    tx.moveCall({ target: '0x2::coin::destroy_zero', typeArguments: [hopCoinIn(hop)], arguments: [a2b ? coinA! : coinB!] });
    coin = a2b ? coinB! : coinA!;
  });
  return coin;
}

const hopCoinIn = (hop: SwapHop) => (hop.a2b ? hop.pool.coinTypeA : hop.pool.coinTypeB);
