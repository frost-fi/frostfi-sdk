import { Q64, alignTick, sqrtPriceToTick } from './tick.js';

const SCALE_DIGITS = 36;

/** Exact price of whole coin A in whole coin B, as a decimal string. */
export function sqrtPriceToPrice(sqrtPrice: bigint, decimalsA: number, decimalsB: number): string {
  const scale = 10n ** BigInt(SCALE_DIGITS);
  const shift = decimalsA - decimalsB;
  let numerator = sqrtPrice * sqrtPrice * scale;
  let denominator = Q64 * Q64;
  if (shift >= 0) numerator *= 10n ** BigInt(shift);
  else denominator *= 10n ** BigInt(-shift);
  const digits = (numerator / denominator).toString().padStart(SCALE_DIGITS + 1, '0');
  const whole = digits.slice(0, -SCALE_DIGITS);
  const fraction = digits.slice(-SCALE_DIGITS).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

function isqrt(value: bigint): bigint {
  if (value < 2n) return value;
  let x = 1n << BigInt(Math.ceil(value.toString(2).length / 2));
  for (;;) {
    const next = (x + value / x) >> 1n;
    if (next >= x) return x;
    x = next;
  }
}

/** The sqrt price for a decimal price of whole coin A in whole coin B. */
export function priceToSqrtPrice(price: string, decimalsA: number, decimalsB: number): bigint {
  if (!/^\d+(\.\d+)?$/.test(price)) throw new Error(`invalid price "${price}"`);
  const [whole = '0', fraction = ''] = price.split('.');
  let numerator = BigInt(whole + fraction);
  let denominator = 10n ** BigInt(fraction.length);
  const shift = decimalsB - decimalsA;
  if (shift >= 0) numerator *= 10n ** BigInt(shift);
  else denominator *= 10n ** BigInt(-shift);
  if (numerator === 0n) throw new Error('price must be above zero');
  return isqrt(((numerator << 128n) / denominator));
}

/** The tick for a price, aligned to the pool's spacing. */
export function priceToTick(price: string, decimalsA: number, decimalsB: number, tickSpacing: number): number {
  return alignTick(sqrtPriceToTick(priceToSqrtPrice(price, decimalsA, decimalsB)), tickSpacing);
}

/** Coin A's price once decimals are applied, for display. */
export function formatAmount(raw: bigint, decimals: number): string {
  const digits = raw.toString().padStart(decimals + 1, '0');
  if (decimals === 0) return digits;
  const fraction = digits.slice(-decimals).replace(/0+$/, '');
  return fraction ? `${digits.slice(0, -decimals)}.${fraction}` : digits.slice(0, -decimals);
}

/** Parses a user-entered amount into raw units. Refuses more decimals than the coin has rather than rounding. */
export function parseAmount(value: string, decimals: number): bigint {
  if (!/^\d*\.?\d*$/.test(value) || value === '' || value === '.') throw new Error(`invalid amount "${value}"`);
  const [whole = '', fraction = ''] = value.split('.');
  if (fraction.length > decimals) throw new Error(`"${value}" has more than ${decimals} decimals`);
  return BigInt((whole || '0') + fraction.padEnd(decimals, '0'));
}
