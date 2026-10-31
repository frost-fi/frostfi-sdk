import { normalizeStructTag } from '@mysten/sui/utils';

/** The coin type as Move's type_name renders it: no 0x, full-length address. */
function typeNameBytes(coinType: string): Uint8Array {
  return new TextEncoder().encode(normalizeStructTag(coinType).replace(/^0x/, ''));
}

/** Pools take their coins in one order only: A's type name must sort above B's (factory::new_pool_key). */
export function isCoinOrderValid(coinTypeA: string, coinTypeB: string): boolean {
  const a = typeNameBytes(coinTypeA);
  const b = typeNameBytes(coinTypeB);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i]! !== b[i]!) return a[i]! > b[i]!;
  }
  return a.length > b.length;
}

/** Puts two coins in pool order. */
export function sortCoins(coinX: string, coinY: string): { coinTypeA: string; coinTypeB: string; swapped: boolean } {
  if (normalizeStructTag(coinX) === normalizeStructTag(coinY)) throw new Error('a pool needs two different coins');
  return isCoinOrderValid(coinX, coinY)
    ? { coinTypeA: coinX, coinTypeB: coinY, swapped: false }
    : { coinTypeA: coinY, coinTypeB: coinX, swapped: true };
}

export function sameCoin(x: string, y: string): boolean {
  return normalizeStructTag(x) === normalizeStructTag(y);
}
