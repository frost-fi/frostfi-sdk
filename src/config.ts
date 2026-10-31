/** Where a deployment lives. /config on the backend serves exactly this. */
export interface YetiSwapConfig {
  /** Latest clmm_pool package: where calls go. */
  clmmPackage: string;
  /** Latest integrate package. */
  integratePackage: string;
  globalConfig: string;
  pools: string;
  partners: string;
  rewarderVault: string;
}

/** The tiers a deployment offers, by what a pool is for. */
export const FEE_TIERS = {
  stable: { tickSpacing: 2, feeRate: 100 },
  low: { tickSpacing: 10, feeRate: 500 },
  standard: { tickSpacing: 60, feeRate: 2_500 },
  /** A memecoin that also trades elsewhere. */
  meme: { tickSpacing: 200, feeRate: 10_000 },
  /** A coin launching here: created at 5%, stepping down to 1% over the first hour. */
  memeLaunch: { tickSpacing: 220, feeRate: 50_000 },
} as const;

export const FEE_DENOMINATOR = 1_000_000;
export const CLOCK = '0x6';
