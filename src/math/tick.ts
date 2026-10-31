import { NEGATIVE_TICK, POSITIVE_TICK } from './tickConstants.js';

export const MIN_TICK = -443636;
export const MAX_TICK = 443636;
export const MIN_SQRT_PRICE = 4295048016n;
export const MAX_SQRT_PRICE = 79226673515401279992447579055n;
export const Q64 = 1n << 64n;

/** tick_math::get_sqrt_price_at_tick. */
export function tickToSqrtPrice(tick: number): bigint {
  if (!Number.isInteger(tick) || tick < MIN_TICK || tick > MAX_TICK) {
    throw new RangeError(`tick ${tick} is out of bounds`);
  }
  const abs = Math.abs(tick);
  const ladder = tick < 0 ? NEGATIVE_TICK : POSITIVE_TICK;
  let result = abs & 1 ? ladder.odd : ladder.even;
  for (const [bit, value] of ladder.steps) {
    if (abs & bit) result = (result * value) >> ladder.shift;
  }
  return tick < 0 ? result : result >> 32n;
}

/** The tick a price sits in: the highest tick whose sqrt price is at or below it. */
export function sqrtPriceToTick(sqrtPrice: bigint): number {
  if (sqrtPrice < MIN_SQRT_PRICE || sqrtPrice > MAX_SQRT_PRICE) {
    throw new RangeError(`sqrt price ${sqrtPrice} is out of bounds`);
  }
  let low = MIN_TICK;
  let high = MAX_TICK;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (tickToSqrtPrice(middle) <= sqrtPrice) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Ticks travel to Move as a u32 holding the I32's bits. */
export function tickToU32(tick: number): number {
  return tick >>> 0;
}

/** Rounds a tick down to a multiple of the pool's spacing. */
export function alignTick(tick: number, tickSpacing: number): number {
  return Math.floor(tick / tickSpacing) * tickSpacing;
}

/** The widest valid range for a pool. */
export function fullRangeTicks(tickSpacing: number): { tickLower: number; tickUpper: number } {
  const edge = Math.floor(MAX_TICK / tickSpacing) * tickSpacing;
  return { tickLower: -edge, tickUpper: edge };
}
