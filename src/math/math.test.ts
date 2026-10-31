import { describe, expect, it } from 'vitest';
import { addSlippage, getAmountsForLiquidity, getDeltaA, getDeltaB, getLiquidityForAmount, subSlippage } from './liquidity.js';
import { formatAmount, parseAmount, priceToSqrtPrice, priceToTick, sqrtPriceToPrice } from './price.js';
import { MAX_SQRT_PRICE, MAX_TICK, MIN_SQRT_PRICE, MIN_TICK, Q64, alignTick, fullRangeTicks, sqrtPriceToTick, tickToSqrtPrice, tickToU32 } from './tick.js';

describe('ticks', () => {
  it('matches the contract at the anchors', () => {
    expect(tickToSqrtPrice(0)).toBe(Q64);
    expect(tickToSqrtPrice(MIN_TICK)).toBe(MIN_SQRT_PRICE);
    expect(tickToSqrtPrice(MAX_TICK)).toBe(MAX_SQRT_PRICE);
  });

  it('rises strictly with the tick', () => {
    let previous = 0n;
    for (let tick = MIN_TICK; tick <= MAX_TICK; tick += 977) {
      const price = tickToSqrtPrice(tick);
      expect(price).toBeGreaterThan(previous);
      previous = price;
    }
  });

  it('inverts exactly', () => {
    for (const tick of [MIN_TICK, -300000, -6600, -1, 0, 1, 6600, 300000, MAX_TICK - 1]) {
      expect(sqrtPriceToTick(tickToSqrtPrice(tick))).toBe(tick);
      expect(sqrtPriceToTick(tickToSqrtPrice(tick + 1) - 1n)).toBe(tick);
    }
  });

  it('refuses values the contract would', () => {
    expect(() => tickToSqrtPrice(MAX_TICK + 1)).toThrow();
    expect(() => tickToSqrtPrice(1.5)).toThrow();
    expect(() => sqrtPriceToTick(MIN_SQRT_PRICE - 1n)).toThrow();
  });

  it('encodes negatives the way an I32 holds them', () => {
    expect(tickToU32(-6600)).toBe(2 ** 32 - 6600);
    expect(tickToU32(6600)).toBe(6600);
  });

  it('aligns down, including below zero', () => {
    expect(alignTick(-101, 60)).toBe(-120);
    expect(alignTick(101, 60)).toBe(60);
    expect(alignTick(120, 60)).toBe(120);
  });

  it('gives a full range on valid ticks', () => {
    const { tickLower, tickUpper } = fullRangeTicks(220);
    expect(tickLower % 220 === 0 && tickUpper % 220 === 0).toBe(true);
    expect(tickUpper).toBeLessThanOrEqual(MAX_TICK);
    expect(tickUpper + 220).toBeGreaterThan(MAX_TICK);
  });
});

describe('prices', () => {
  it('applies decimals', () => {
    expect(sqrtPriceToPrice(Q64, 6, 9)).toBe('0.001');
    expect(sqrtPriceToPrice(Q64, 9, 6)).toBe('1000');
    expect(sqrtPriceToPrice(Q64 * 2n, 9, 9)).toBe('4');
  });

  it('round-trips a price', () => {
    for (const price of ['0.000123', '1', '4.5', '98765.4321']) {
      const back = Number(sqrtPriceToPrice(priceToSqrtPrice(price, 9, 6), 9, 6));
      expect(Math.abs(back - Number(price)) / Number(price)).toBeLessThan(1e-12);
    }
  });

  it('finds aligned ticks from prices', () => {
    expect(priceToTick('1', 9, 9, 60)).toBe(0);
    expect(priceToTick('1.05', 9, 9, 60) % 60).toBe(0);
    expect(() => priceToSqrtPrice('0', 9, 9)).toThrow();
    expect(() => priceToSqrtPrice('abc', 9, 9)).toThrow();
  });

  it('formats and parses amounts without floats', () => {
    expect(formatAmount(1500000n, 6)).toBe('1.5');
    expect(formatAmount(5n, 6)).toBe('0.000005');
    expect(formatAmount(1000000n, 6)).toBe('1');
    expect(formatAmount(42n, 0)).toBe('42');
    expect(parseAmount('1.5', 6)).toBe(1500000n);
    expect(parseAmount('.5', 6)).toBe(500000n);
    expect(parseAmount('18446744073709.551615', 6)).toBe(18446744073709551615n);
    expect(() => parseAmount('1.1234567', 6)).toThrow();
    expect(() => parseAmount('1,5', 6)).toThrow();
    expect(() => parseAmount('', 6)).toThrow();
  });
});

describe('liquidity', () => {
  const lower = -6600;
  const upper = 6600;

  it('rounds in the pool\'s favour', () => {
    const a = tickToSqrtPrice(-100);
    const b = tickToSqrtPrice(100);
    expect(getDeltaA(a, b, 1_000_003n, true) - getDeltaA(a, b, 1_000_003n, false)).toBe(1n);
    expect(getDeltaB(a, b, 1_000_003n, true) - getDeltaB(a, b, 1_000_003n, false)).toBe(1n);
  });

  it('fixing either coin agrees in range', () => {
    const quote = getLiquidityForAmount(Q64, lower, upper, 1_000_000_000n, true);
    const other = getLiquidityForAmount(Q64, lower, upper, quote.amountB, false);
    expect(Number(other.amountA)).toBeCloseTo(1_000_000_000, -2);
  });

  it('a range above the price takes only coin A, below only coin B', () => {
    const above = tickToSqrtPrice(lower - 100);
    expect(getLiquidityForAmount(above, lower, upper, 1000n, true).amountB).toBe(0n);
    expect(() => getLiquidityForAmount(above, lower, upper, 1000n, false)).toThrow(/coin A/);
    const below = tickToSqrtPrice(upper + 100);
    expect(getLiquidityForAmount(below, lower, upper, 1000n, false).amountA).toBe(0n);
    expect(() => getLiquidityForAmount(below, lower, upper, 1000n, true)).toThrow(/coin B/);
  });

  it('what goes in comes back, less rounding', () => {
    const quote = getLiquidityForAmount(Q64, lower, upper, 1_000_000_000n, true);
    const out = getAmountsForLiquidity(Q64, lower, upper, quote.liquidity, false);
    expect(out.amountA).toBeLessThanOrEqual(quote.amountA);
    expect(quote.amountA - out.amountA).toBeLessThanOrEqual(1n);
  });

  it('refuses nonsense', () => {
    expect(() => getLiquidityForAmount(Q64, lower, upper, 0n, true)).toThrow();
    expect(() => getLiquidityForAmount(Q64, upper, lower, 1n, true)).toThrow();
  });
});

describe('slippage', () => {
  it('always rounds against the trader', () => {
    expect(subSlippage(1000n, 50)).toBe(995n);
    expect(addSlippage(1000n, 50)).toBe(1005n);
    expect(subSlippage(199n, 50)).toBe(198n);
    expect(addSlippage(199n, 50)).toBe(200n);
  });

  it('refuses bad input', () => {
    expect(() => subSlippage(1n, -1)).toThrow();
    expect(() => subSlippage(1n, 1.5)).toThrow();
    expect(() => addSlippage(1n, 10_001)).toThrow();
  });
});
