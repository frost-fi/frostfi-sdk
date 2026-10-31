/** Enough about a pool to build a transaction. */
export interface PoolRef {
  id: string;
  coinTypeA: string;
  coinTypeB: string;
}

/** A pool read live from the chain. */
export interface PoolState extends PoolRef {
  sqrtPrice: bigint;
  feeRate: number;
  tickSpacing: number;
  liquidity: bigint;
  reserveA: bigint;
  reserveB: bigint;
  paused: boolean;
  currentTick: number;
}
