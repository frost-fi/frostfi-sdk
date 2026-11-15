import { FEE_DENOMINATOR, formatAmount } from '@yetiswap/sdk';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });

export function usd(value: number | null | undefined, { full = false } = {}): string {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value === 0) return '$0';
  if (Math.abs(value) < 0.01) return '<$0.01';
  if (!full && Math.abs(value) >= 100_000) return `$${compact.format(value)}`;
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function pct(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(digits)}%`;
}

export function feePct(rate: number): string {
  const p = (rate / FEE_DENOMINATOR) * 100;
  return `${Number(p.toFixed(3))}%`;
}

/** A number for reading, not for typing back in: significant digits and thousands separators. */
export function num(value: number | string | null | undefined, sig = 6): string {
  if (value == null || value === '') return '—';
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(n)) return '—';
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e9) return compact.format(n);
  if (abs >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: Math.max(0, sig - Math.floor(Math.log10(abs)) - 1) });
  if (abs < 1e-8) return n.toExponential(2);
  return n.toLocaleString('en-US', { maximumSignificantDigits: sig });
}

export function amount(raw: bigint | string, decimals: number | null | undefined, sig = 6): string {
  return num(formatAmount(BigInt(raw), decimals ?? 0), sig);
}

export const short = (id: string, head = 6, tail = 4) => (id.length > head + tail + 1 ? `${id.slice(0, head)}…${id.slice(-tail)}` : id);

export function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** The price of A in B from a pool's sqrt price, adjusted for decimals. For display only. */
export function poolPrice(sqrtPrice: string | bigint, decimalsA: number | null, decimalsB: number | null): number {
  const s = Number(BigInt(sqrtPrice)) / 2 ** 64;
  return s * s * 10 ** ((decimalsA ?? 0) - (decimalsB ?? 0));
}

/** The price at a tick, adjusted for decimals. For display only. */
export function tickPrice(tick: number, decimalsA: number | null, decimalsB: number | null): number {
  return 1.0001 ** tick * 10 ** ((decimalsA ?? 0) - (decimalsB ?? 0));
}

/** A typed amount as raw units, or undefined while it isn't a valid positive number. */
export function toRaw(value: string, decimals: number | null | undefined): bigint | undefined {
  if (!/^\d*\.?\d*$/.test(value) || value === '' || value === '.') return undefined;
  const d = decimals ?? 0;
  const [whole = '', fraction = ''] = value.split('.');
  if (fraction.length > d) return undefined;
  const raw = BigInt((whole || '0') + fraction.padEnd(d, '0'));
  return raw > 0n ? raw : undefined;
}

export const toInput = (raw: bigint, decimals: number | null | undefined) => formatAmount(raw, decimals ?? 0);
