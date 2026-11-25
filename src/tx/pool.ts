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
