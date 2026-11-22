import { Q64, sqrtPriceToTick, tickToSqrtPrice } from './tick.js';

const MAX_U64 = (1n << 64n) - 1n;

function diff(a: bigint, b: bigint): bigint {
  return a > b ? a - b : b - a;
}

function divRound(a: bigint, b: bigint, roundUp: boolean): bigint {
  return roundUp ? (a + b - 1n) / b : a / b;
}

function toU64(value: bigint): bigint {
  if (value > MAX_U64) throw new RangeError('amount exceeds u64');
  return value;
}

/** clmm_math::get_delta_a. */
export function getDeltaA(sqrtPriceA: bigint, sqrtPriceB: bigint, liquidity: bigint, roundUp: boolean): bigint {
  const gap = diff(sqrtPriceA, sqrtPriceB);
  if (gap === 0n || liquidity === 0n) return 0n;
  return toU64(divRound((liquidity * gap) << 64n, sqrtPriceA * sqrtPriceB, roundUp));
}

/** clmm_math::get_delta_b. */
export function getDeltaB(sqrtPriceA: bigint, sqrtPriceB: bigint, liquidity: bigint, roundUp: boolean): bigint {
  const gap = diff(sqrtPriceA, sqrtPriceB);
  if (gap === 0n || liquidity === 0n) return 0n;
  const product = liquidity * gap;
  if (roundUp && (product & MAX_U64) > 0n) return toU64((product >> 64n) + 1n);
  return toU64(product >> 64n);
}

/** clmm_math::get_liquidity_from_a. */
export function getLiquidityFromA(sqrtPriceA: bigint, sqrtPriceB: bigint, amount: bigint, roundUp: boolean): bigint {
  const gap = diff(sqrtPriceA, sqrtPriceB);
  if (gap === 0n) throw new RangeError('zero price range');
  return divRound(sqrtPriceA * sqrtPriceB * amount, gap << 64n, roundUp);
}

/** clmm_math::get_liquidity_from_b. */
export function getLiquidityFromB(sqrtPriceA: bigint, sqrtPriceB: bigint, amount: bigint, roundUp: boolean): bigint {
  const gap = diff(sqrtPriceA, sqrtPriceB);
  if (gap === 0n) throw new RangeError('zero price range');
  return divRound(amount << 64n, gap, roundUp);
}

export interface PositionAmounts {
  amountA: bigint;
  amountB: bigint;
}

/** clmm_math::get_amount_by_liquidity: the coins a liquidity amount holds at this price. */
export function getAmountsForLiquidity(
  sqrtPrice: bigint,
  tickLower: number,
  tickUpper: number,
  liquidity: bigint,
  roundUp: boolean,
): PositionAmounts {
  if (liquidity === 0n) return { amountA: 0n, amountB: 0n };
  const tick = sqrtPriceToTick(sqrtPrice);
  const lower = tickToSqrtPrice(tickLower);
  const upper = tickToSqrtPrice(tickUpper);
  if (tick < tickLower) return { amountA: getDeltaA(lower, upper, liquidity, roundUp), amountB: 0n };
  if (tick < tickUpper) {
    return {
      amountA: getDeltaA(sqrtPrice, upper, liquidity, roundUp),
      amountB: getDeltaB(lower, sqrtPrice, liquidity, roundUp),
    };
  }
  return { amountA: 0n, amountB: getDeltaB(lower, upper, liquidity, roundUp) };
}

export interface LiquidityQuote extends PositionAmounts {
  liquidity: bigint;
}

/**
 * clmm_math::get_liquidity_by_amount: fix one coin's amount and see what the position takes. Liquidity rounds down,
 * so the fixed coin can take slightly less than `amount`: both amounts are what that liquidity costs, rounded up.
 */
export function getLiquidityForAmount(
  sqrtPrice: bigint,
  tickLower: number,
  tickUpper: number,
  amount: bigint,
  fixAmountA: boolean,
): LiquidityQuote {
  if (amount <= 0n) throw new RangeError('amount must be above zero');
  if (tickLower >= tickUpper) throw new RangeError('tickLower must be below tickUpper');
  const tick = sqrtPriceToTick(sqrtPrice);
  const lower = tickToSqrtPrice(tickLower);
  const upper = tickToSqrtPrice(tickUpper);
  if (fixAmountA) {
    if (tick < tickLower) {
      const liquidity = getLiquidityFromA(lower, upper, amount, false);
      return { liquidity, amountA: getDeltaA(lower, upper, liquidity, true), amountB: 0n };
    }
    if (tick >= tickUpper || sqrtPrice >= upper) {
      throw new RangeError('the price is above this range, so it holds only coin B: fix coin B instead');
    }
    const liquidity = getLiquidityFromA(sqrtPrice, upper, amount, false);
    return { liquidity, amountA: getDeltaA(sqrtPrice, upper, liquidity, true), amountB: getDeltaB(sqrtPrice, lower, liquidity, true) };
  }
  if (tick >= tickUpper) {
    const liquidity = getLiquidityFromB(lower, upper, amount, false);
    return { liquidity, amountA: 0n, amountB: getDeltaB(lower, upper, liquidity, true) };
  }
  if (tick < tickLower || sqrtPrice <= lower) {
    throw new RangeError('the price is below this range, so it holds only coin A: fix coin A instead');
  }
  const liquidity = getLiquidityFromB(lower, sqrtPrice, amount, false);
  return { liquidity, amountA: getDeltaA(sqrtPrice, upper, liquidity, true), amountB: getDeltaB(lower, sqrtPrice, liquidity, true) };
}

/** Lower limit after slippage: for a minimum received. */
export function subSlippage(amount: bigint, bps: number): bigint {
  checkBps(bps);
  return (amount * BigInt(10_000 - bps)) / 10_000n;
}

/** Upper limit after slippage: for a maximum spent. */
export function addSlippage(amount: bigint, bps: number): bigint {
  checkBps(bps);
  return (amount * BigInt(10_000 + bps) + 9_999n) / 10_000n;
}

function checkBps(bps: number): void {
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) throw new RangeError('slippage is in whole bps, 0 to 10000');
}

export { Q64 };
