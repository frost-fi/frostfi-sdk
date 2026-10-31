import { bcs } from '@mysten/sui/bcs';
import type { ClientWithCoreApi } from '@mysten/sui/client';
import { Transaction } from '@mysten/sui/transactions';
import { CLOCK, type YetiSwapConfig } from './config.js';
import type { PoolRef } from './types.js';

// Simulations need a sender but spend nothing, so any address works.
const SIMULATION_SENDER = '0x0000000000000000000000000000000000000000000000000000000000000000';

const Address = bcs.bytes(32);
const StepResult = bcs.struct('SwapStepResult', {
  current_sqrt_price: bcs.u128(),
  target_sqrt_price: bcs.u128(),
  current_liquidity: bcs.u128(),
  amount_in: bcs.u64(),
  amount_out: bcs.u64(),
  fee_amount: bcs.u64(),
  remainder_amount: bcs.u64(),
});
const CalculatedSwapResultEvent = bcs.struct('CalculatedSwapResultEvent', {
  data: bcs.struct('CalculatedSwapResult', {
    amount_in: bcs.u64(),
    amount_out: bcs.u64(),
    fee_amount: bcs.u64(),
    fee_rate: bcs.u64(),
    ref_fee_amount: bcs.u64(),
    protocol_fee_amount: bcs.u64(),
    after_sqrt_price: bcs.u128(),
    is_exceed: bcs.bool(),
    step_results: bcs.vector(StepResult),
  }),
});
const RouterResultEvent = bcs.struct('CalculatedRouterSwapResultEvent', {
  data: bcs.struct('CalculatedRouterSwapResult', {
    amount_in: bcs.u64(),
    amount_medium: bcs.u64(),
    amount_out: bcs.u64(),
    is_exceed: bcs.bool(),
    current_sqrt_price_ab: bcs.u128(),
    current_sqrt_price_cd: bcs.u128(),
    target_sqrt_price_ab: bcs.u128(),
    target_sqrt_price_cd: bcs.u128(),
  }),
});
const PositionFeesEvent = bcs.struct('FetchPositionFeesEvent', {
  position_id: Address,
  fee_owned_a: bcs.u64(),
  fee_owned_b: bcs.u64(),
});
const PositionRewardsEvent = bcs.struct('FetchPositionRewardsEvent', {
  data: bcs.vector(bcs.u64()),
  position_id: Address,
});

async function simulate(client: ClientWithCoreApi, tx: Transaction) {
  tx.setSender(SIMULATION_SENDER);
  const result = await client.core.simulateTransaction({
    transaction: tx,
    checksEnabled: false,
    include: { events: true },
  });
  const executed = result.Transaction ?? result.FailedTransaction;
  if (result.$kind === 'FailedTransaction') {
    throw new Error(`simulation failed: ${JSON.stringify(executed?.status)}`);
  }
  return executed!.events ?? [];
}

function eventBytes(events: Awaited<ReturnType<typeof simulate>>, suffix: string): Uint8Array {
  const event = events.find((e) => e.eventType.endsWith(`::${suffix}`));
  if (!event) throw new Error(`simulation returned no ${suffix}`);
  return event.bcs;
}

export interface SwapQuote {
  pool: PoolRef;
  a2b: boolean;
  byAmountIn: boolean;
  /** Everything the trader pays, fee included. */
  amountIn: bigint;
  amountOut: bigint;
  feeAmount: bigint;
  feeRate: number;
  afterSqrtPrice: bigint;
  /** The pool ran out of liquidity before filling the amount. */
  isExceed: boolean;
}

/** Quotes a swap with the contract's own calculation at the live state, including the fee rate right now. */
export async function quoteSwap(
  client: ClientWithCoreApi,
  config: YetiSwapConfig,
  params: { pool: PoolRef; a2b: boolean; byAmountIn: boolean; amount: bigint },
): Promise<SwapQuote> {
  const { pool, a2b, byAmountIn, amount } = params;
  const tx = new Transaction();
  tx.moveCall({
    target: `${config.integratePackage}::fetcher_script::calculate_swap_result`,
    typeArguments: [pool.coinTypeA, pool.coinTypeB],
    arguments: [tx.object(config.globalConfig), tx.object(pool.id), tx.pure.bool(a2b), tx.pure.bool(byAmountIn), tx.pure.u64(amount)],
  });
  const { data } = CalculatedSwapResultEvent.parse(eventBytes(await simulate(client, tx), 'CalculatedSwapResultEvent'));
  return {
    pool,
    a2b,
    byAmountIn,
    amountIn: BigInt(data.amount_in) + BigInt(data.fee_amount),
    amountOut: BigInt(data.amount_out),
    feeAmount: BigInt(data.fee_amount),
    feeRate: Number(data.fee_rate),
    afterSqrtPrice: BigInt(data.after_sqrt_price),
    isExceed: data.is_exceed,
  };
}

export interface RouteQuote {
  amountIn: bigint;
  amountMiddle: bigint;
  amountOut: bigint;
  isExceed: boolean;
}

/** Quotes a two-hop swap. Each pool's direction is its own. */
export async function quoteRoute(
  client: ClientWithCoreApi,
  config: YetiSwapConfig,
  params: { first: PoolRef; second: PoolRef; firstA2b: boolean; secondA2b: boolean; byAmountIn: boolean; amount: bigint },
): Promise<RouteQuote> {
  const { first, second } = params;
  const tx = new Transaction();
  tx.moveCall({
    target: `${config.integratePackage}::router::calculate_router_swap_result`,
    typeArguments: [first.coinTypeA, first.coinTypeB, second.coinTypeA, second.coinTypeB],
    arguments: [
      tx.object(first.id),
      tx.object(second.id),
      tx.pure.bool(params.firstA2b),
      tx.pure.bool(params.secondA2b),
      tx.pure.bool(params.byAmountIn),
      tx.pure.u64(params.amount),
    ],
  });
  const { data } = RouterResultEvent.parse(eventBytes(await simulate(client, tx), 'CalculatedRouterSwapResultEvent'));
  return {
    amountIn: BigInt(data.amount_in),
    amountMiddle: BigInt(data.amount_medium),
    amountOut: BigInt(data.amount_out),
    isExceed: data.is_exceed,
  };
}

export interface PendingRewards {
  feeA: bigint;
  feeB: bigint;
  /** In the pool's rewarder order. */
  rewards: bigint[];
}

/** What a position can collect right now, from the contract's own calculation. */
export async function getPendingRewards(
  client: ClientWithCoreApi,
  config: YetiSwapConfig,
  params: { pool: PoolRef; position: string },
): Promise<PendingRewards> {
  const { pool, position } = params;
  const tx = new Transaction();
  const shared = [tx.object(config.globalConfig), tx.object(pool.id), tx.pure.id(position)] as const;
  const typeArguments = [pool.coinTypeA, pool.coinTypeB];
  tx.moveCall({ target: `${config.integratePackage}::fetcher_script::fetch_position_fees`, typeArguments, arguments: [...shared] });
  tx.moveCall({ target: `${config.integratePackage}::fetcher_script::fetch_position_rewards`, typeArguments, arguments: [...shared, tx.object(CLOCK)] });
  const events = await simulate(client, tx);
  const fees = PositionFeesEvent.parse(eventBytes(events, 'FetchPositionFeesEvent'));
  const rewards = PositionRewardsEvent.parse(eventBytes(events, 'FetchPositionRewardsEvent'));
  return { feeA: BigInt(fees.fee_owned_a), feeB: BigInt(fees.fee_owned_b), rewards: rewards.data.map(BigInt) };
}
