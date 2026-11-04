// Byte layouts of the contracts' objects and events, for indexers that decode chain data themselves.
// Field order matters in BCS: these mirror the Move structs exactly, and the SDK's live test decodes real objects
// and events with them.
import { bcs } from '@mysten/sui/bcs';

const ID = bcs.Address;
const I32 = bcs.struct('I32', { bits: bcs.u32() });
const I128 = bcs.struct('I128', { bits: bcs.u128() });
const TypeName = bcs.struct('TypeName', { name: bcs.string() });
const OptionU64 = bcs.struct('OptionU64', { is_none: bcs.bool(), v: bcs.u64() });
const Balance = bcs.struct('Balance', { value: bcs.u64() });

/** A signed 32-bit value as the contracts store it: two's complement in a u32. */
export function i32(value: { bits: number }): number {
  return value.bits | 0;
}

/** A signed 128-bit value as the contracts store it: two's complement in a u128. */
export function i128(value: { bits: string | bigint }): bigint {
  return BigInt.asIntN(128, BigInt(value.bits));
}

// Every linked table here is keyed by an ID or an address, which share a layout.
const LinkedTable = bcs.struct('LinkedTable', { id: ID, head: bcs.option(ID), tail: bcs.option(ID), size: bcs.u64() });

const SkipList = bcs.struct('SkipList', {
  id: ID,
  head: bcs.vector(OptionU64),
  tail: OptionU64,
  level: bcs.u64(),
  max_level: bcs.u64(),
  list_p: bcs.u64(),
  size: bcs.u64(),
  random: bcs.struct('Random', { seed: bcs.u64() }),
});

/** `tick::Tick`. */
export const TickBcs = bcs.struct('Tick', {
  index: I32,
  sqrt_price: bcs.u128(),
  liquidity_net: I128,
  liquidity_gross: bcs.u128(),
  fee_growth_outside_a: bcs.u128(),
  fee_growth_outside_b: bcs.u128(),
  rewards_growth_outside: bcs.vector(bcs.u128()),
});

/**
 * One initialized tick, as a dynamic field of the pool's tick list: `Field<u64, skip_list::Node<tick::Tick>>`.
 * The name is the tick's score, `tick + 443636`.
 */
export const TickFieldBcs = bcs.struct('Field', {
  id: ID,
  name: bcs.u64(),
  value: bcs.struct('Node', { score: bcs.u64(), nexts: bcs.vector(OptionU64), prev: OptionU64, value: TickBcs }),
});

/** Added to a tick index to get its key in the pool's tick list. */
export const TICK_SCORE_OFFSET = 443636;

/** `pool::Pool<A, B>`. `tick_manager.ticks.id` is the parent of the pool's ticks. */
export const PoolBcs = bcs.struct('Pool', {
  id: ID,
  coin_a: Balance,
  coin_b: Balance,
  tick_spacing: bcs.u32(),
  fee_rate: bcs.u64(),
  liquidity: bcs.u128(),
  current_sqrt_price: bcs.u128(),
  current_tick_index: I32,
  fee_growth_global_a: bcs.u128(),
  fee_growth_global_b: bcs.u128(),
  fee_protocol_coin_a: bcs.u64(),
  fee_protocol_coin_b: bcs.u64(),
  tick_manager: bcs.struct('TickManager', { tick_spacing: bcs.u32(), ticks: SkipList }),
  rewarder_manager: bcs.struct('RewarderManager', {
    rewarders: bcs.vector(
      bcs.struct('Rewarder', {
        reward_coin: TypeName,
        emissions_per_second: bcs.u128(),
        growth_global: bcs.u128(),
        reward_budget: bcs.u128(),
      }),
    ),
    last_updated_time: bcs.u64(),
  }),
  position_manager: bcs.struct('PositionManager', { tick_spacing: bcs.u32(), position_index: bcs.u64(), positions: LinkedTable }),
  is_pause: bcs.bool(),
  index: bcs.u64(),
  url: bcs.string(),
});

/** `config::GlobalConfig`. Swaps abort while `is_emergency_paused` is set. */
export const GlobalConfigBcs = bcs.struct('GlobalConfig', {
  id: ID,
  protocol_fee_rate: bcs.u64(),
  fee_tiers: bcs.struct('VecMap', {
    contents: bcs.vector(bcs.struct('Entry', { key: bcs.u32(), value: bcs.struct('FeeTier', { tick_spacing: bcs.u32(), fee_rate: bcs.u64() }) })),
  }),
  acl: bcs.struct('ACL', { permissions: LinkedTable }),
  package_version: bcs.u64(),
  is_emergency_paused: bcs.bool(),
});

/** `factory::CreatePoolEvent`. Coin types are written without a `0x` prefix. */
export const CreatePoolEventBcs = bcs.struct('CreatePoolEvent', {
  pool_id: ID,
  coin_type_a: bcs.string(),
  coin_type_b: bcs.string(),
  tick_spacing: bcs.u32(),
});

/** `pool::SwapEvent`. `amount_in` includes the fee. `partner` is `0x0` without one. */
export const SwapEventBcs = bcs.struct('SwapEvent', {
  atob: bcs.bool(),
  pool: ID,
  partner: ID,
  amount_in: bcs.u64(),
  amount_out: bcs.u64(),
  protocol_fee_amount: bcs.u64(),
  ref_fee_amount: bcs.u64(),
  fee_amount: bcs.u64(),
  vault_a_amount: bcs.u64(),
  vault_b_amount: bcs.u64(),
  before_sqrt_price: bcs.u128(),
  after_sqrt_price: bcs.u128(),
  steps: bcs.u64(),
});

const liquidityEvent = (name: string) =>
  bcs.struct(name, {
    pool: ID,
    position: ID,
    tick_lower: I32,
    tick_upper: I32,
    liquidity: bcs.u128(),
    after_liquidity: bcs.u128(),
    amount_a: bcs.u64(),
    amount_b: bcs.u64(),
  });

/** `pool::AddLiquidityEvent`. `liquidity` is what was added, `after_liquidity` the position's new total. */
export const AddLiquidityEventBcs = liquidityEvent('AddLiquidityEvent');
/** `pool::RemoveLiquidityEvent`. */
export const RemoveLiquidityEventBcs = liquidityEvent('RemoveLiquidityEvent');

/** `pool::UpdateFeeRateEvent`: a pool's swap fee changed. */
export const UpdateFeeRateEventBcs = bcs.struct('UpdateFeeRateEvent', { pool: ID, old_fee_rate: bcs.u64(), new_fee_rate: bcs.u64() });

/** `pool::PausePoolEvent` and `pool::UnpausePoolEvent`. */
export const PausePoolEventBcs = bcs.struct('PausePoolEvent', { pool_id: ID });
export const UnpausePoolEventBcs = bcs.struct('UnpausePoolEvent', { pool_id: ID });

/** `config::EmergencyPauseEvent`: every pool stops, or starts again. */
export const EmergencyPauseEventBcs = bcs.struct('EmergencyPauseEvent', { paused: bcs.bool(), sender: bcs.Address });

/** `config::SetPackageVersion`: calls into the old package version stop working. */
export const SetPackageVersionBcs = bcs.struct('SetPackageVersion', { new_version: bcs.u64(), old_version: bcs.u64() });

/** `config::UpdateFeeRateEvent`: the protocol's share of every swap fee changed, out of 10,000. */
export const UpdateProtocolFeeRateEventBcs = bcs.struct('UpdateFeeRateEvent', { old_fee_rate: bcs.u64(), new_fee_rate: bcs.u64() });
