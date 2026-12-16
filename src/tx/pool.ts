import { Transaction } from '@mysten/sui/transactions';
import { isCoinOrderValid } from '../coins.js';
import { CLOCK, type YetiSwapConfig } from '../config.js';
import { tickToU32 } from '../math/tick.js';
import { coinIn } from './swap.js';

export interface CreatePoolParams {
  coinTypeA: string;
  coinTypeB: string;
  tickSpacing: number;
  sqrtPrice: bigint;
  url?: string;
  tickLower: number;
  tickUpper: number;
  /** The fixed coin's exact amount and the other coin's maximum. */
  amountA: bigint;
  amountB: bigint;
  fixAmountA: boolean;
  /**
   * A PoolCreatorCap you hold. Pool creation is permissioned, so you need one unless creation has been opened
   * to everyone. Ask the YetiSwap team for one.
   */
  poolCreatorCap?: string;
}

/** Creates a pool with its first position. */
export function buildCreatePool(config: YetiSwapConfig, params: CreatePoolParams, tx = new Transaction()): Transaction {
  const { coinTypeA, coinTypeB } = params;
  if (!isCoinOrderValid(coinTypeA, coinTypeB)) throw new Error('coins are in the wrong order: use sortCoins');
  const creator = params.poolCreatorCap;
  tx.moveCall({
    target: `${config.integratePackage}::pool_script::create_pool_with_liquidity${creator ? '_by_creator' : ''}`,
    typeArguments: [coinTypeA, coinTypeB],
    arguments: [
      tx.object(config.globalConfig),
      tx.object(config.pools),
      ...(creator ? [tx.object(creator)] : []),
      tx.pure.u32(params.tickSpacing),
      tx.pure.u128(params.sqrtPrice),
      tx.pure.string(params.url ?? ''),
      tx.add(coinIn(coinTypeA, params.amountA)),
      tx.add(coinIn(coinTypeB, params.amountB)),
      tx.pure.u32(tickToU32(params.tickLower)),
      tx.pure.u32(tickToU32(params.tickUpper)),
      tx.pure.u64(params.amountA),
      tx.pure.u64(params.amountB),
      tx.pure.bool(params.fixAmountA),
      tx.object(CLOCK),
    ],
  });
  return tx;
}

export interface CreatePoolAndBurnParams extends CreatePoolParams {
  /**
   * The coin's PoolCreationCap, from buildMintPoolCreationCap. Leave it out for a pair where you hold no issuer
   * cap; neither coin may then be locked by its issuer.
   */
  poolCreationCap?: string;
  /** Receives the BurnedPosition, which collects the fees, and any unused coin. */
  recipient: string;
}

/** Creates a pool and locks its liquidity in one call, so it's locked from the first trade. There's no undo. */
export function buildCreatePoolAndBurn(config: YetiSwapConfig, params: CreatePoolAndBurnParams, tx = new Transaction()): Transaction {
  const { coinTypeA, coinTypeB } = params;
  if (!isCoinOrderValid(coinTypeA, coinTypeB)) throw new Error('coins are in the wrong order: use sortCoins');
  const creator = params.poolCreatorCap;
  const [burned, leftA, leftB] = tx.moveCall({
    target: `${config.clmmPackage}::lp_burn::create_pool_and_burn${creator ? '_by_creator' : ''}${params.poolCreationCap ? '' : '_no_cap'}`,
    typeArguments: [coinTypeA, coinTypeB],
    arguments: [
      tx.object(config.pools),
      tx.object(config.globalConfig),
      ...(creator ? [tx.object(creator)] : []),
      ...(params.poolCreationCap ? [tx.object(params.poolCreationCap)] : []),
      tx.pure.u32(params.tickSpacing),
      tx.pure.u128(params.sqrtPrice),
      tx.pure.string(params.url ?? ''),
      tx.pure.u32(tickToU32(params.tickLower)),
      tx.pure.u32(tickToU32(params.tickUpper)),
      tx.add(coinIn(coinTypeA, params.amountA)),
      tx.add(coinIn(coinTypeB, params.amountB)),
      tx.pure.u64(params.amountA),
      tx.pure.u64(params.amountB),
      tx.pure.bool(params.fixAmountA),
      tx.object(CLOCK),
    ],
  });
  tx.transferObjects([burned!, leftA!, leftB!], params.recipient);
  return tx;
}

/** Lets a coin's issuer stop anyone else creating pools for it. Needs the coin's TreasuryCap. */
export function buildMintPoolCreationCap(
  config: YetiSwapConfig,
  params: { coinType: string; treasuryCap: string; lock: boolean },
  tx = new Transaction(),
): Transaction {
  tx.moveCall({
    target: `${config.integratePackage}::pool_creator::mint_pool_creation_cap`,
    typeArguments: [params.coinType],
    arguments: [tx.object(config.globalConfig), tx.object(config.pools), tx.object(params.treasuryCap), tx.pure.bool(params.lock)],
  });
  return tx;
}

export interface CreatePoolWithCapParams extends Omit<CreatePoolParams, 'url'> {
  /** Your PoolCreationCap for the pair's locked coin. It must cover every locked coin of the pair. */
  poolCreationCap: string;
  url?: string;
  /** Receives any coin the first position didn't use. The position goes to the sender. */
  recipient: string;
}

/**
 * Creates a pool for a pair with a coin whose pool creation its issuer has locked, using that coin's PoolCreationCap.
 * The position goes to the sender. `amountA` and `amountB` are what the first position may take: the fixed coin's
 * exact amount and the other coin's maximum.
 */
export function buildCreatePoolWithCap(config: YetiSwapConfig, params: CreatePoolWithCapParams, tx = new Transaction()): Transaction {
  const { coinTypeA, coinTypeB } = params;
  if (!isCoinOrderValid(coinTypeA, coinTypeB)) throw new Error('coins are in the wrong order: use sortCoins');
  const creator = params.poolCreatorCap;
  const coinA = tx.add(coinIn(coinTypeA, params.amountA));
  const coinB = tx.add(coinIn(coinTypeB, params.amountB));
  tx.moveCall({
    target: `${config.integratePackage}::pool_creator::create_pool_with_cap${creator ? '_by_creator' : ''}`,
    typeArguments: [coinTypeA, coinTypeB],
    arguments: [
      tx.object(config.globalConfig),
      tx.object(config.pools),
      ...(creator ? [tx.object(creator)] : []),
      tx.object(params.poolCreationCap),
      tx.pure.u32(params.tickSpacing),
      tx.pure.u128(params.sqrtPrice),
      tx.pure.string(params.url ?? ''),
      tx.pure.u32(tickToU32(params.tickLower)),
      tx.pure.u32(tickToU32(params.tickUpper)),
      coinA,
      coinB,
      tx.pure.bool(params.fixAmountA),
      tx.object(CLOCK),
    ],
  });
  // the call takes what the position needs from each coin and leaves the rest
  tx.transferObjects([coinA, coinB], params.recipient);
  return tx;
}

/** Locks or unlocks pool creation for a coin, with its PoolCreationCap. While locked, a new pool with the coin needs the cap. */
export function buildSetPoolCreationLock(
  config: YetiSwapConfig,
  params: { coinType: string; poolCreationCap: string; lock: boolean },
  tx = new Transaction(),
): Transaction {
  tx.moveCall({
    target: `${config.integratePackage}::pool_creator::${params.lock ? 'lock' : 'unlock'}_pool_creation`,
    typeArguments: [params.coinType],
    arguments: [tx.object(config.globalConfig), tx.object(config.pools), tx.object(params.poolCreationCap)],
  });
  return tx;
}

/** Claims a partner's referral fees for one coin. */
export function buildClaimRefFee(
  config: YetiSwapConfig,
  params: { coinType: string; partner: string; partnerCap: string },
  tx = new Transaction(),
): Transaction {
  tx.moveCall({
    target: `${config.integratePackage}::partner_script::claim_ref_fee`,
    typeArguments: [params.coinType],
    arguments: [tx.object(config.globalConfig), tx.object(params.partnerCap), tx.object(params.partner)],
  });
  return tx;
}
