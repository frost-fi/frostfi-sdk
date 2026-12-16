// Run by backend/e2e/run.py against a live local chain, the real backend and the real contracts.
import { bcs } from '@mysten/sui/bcs';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { Transaction, coinWithBalance } from '@mysten/sui/transactions';
import { normalizeStructTag } from '@mysten/sui/utils';
import {
  AddLiquidityEventBcs, CreatePoolEventBcs, GlobalConfigBcs, PoolBcs, SwapEventBcs, TICK_SCORE_OFFSET, TickFieldBcs, i128, i32,
  DEFAULT_SLIPPAGE_BPS, FEE_TIERS, YetiSwapApi, YetiSwapSDK, addSlippage, buildBurnPosition, buildClaimRefFee, buildCollectBurned, buildCreatePool,
  addSwapPath, buildCreatePoolAndBurn, buildCreatePoolWithCap, buildMintPoolCreationCap, buildSetPoolCreationLock, buildRouteSwap, buildSwap, decodeError,
  fullRangeTicks, getAmountsForLiquidity, getLiquidityForAmount, isCoinOrderValid, priceToSqrtPrice, sortCoins, sqrtPriceToPrice,
  sqrtPriceToTick, subSlippage, tickToSqrtPrice, tickToU32,
} from '../src/index.js';
import type { PoolRef, Trade } from '../src/index.js';

const env = JSON.parse(process.env.YETISWAP_E2E!);
const client = new SuiGrpcClient({ network: 'localnet', baseUrl: env.grpc });
const keypair = Ed25519Keypair.fromSecretKey(env.deployer_key);
const sender = keypair.toSuiAddress();
const api = new YetiSwapApi(env.api);
const sdk = await YetiSwapSDK.fromApi(client, env.api);
const { ALPHA, BETA, GAMMA } = env as { ALPHA: string; BETA: string; GAMMA: string };
const failed: string[] = [];

function check(name: string, ok: boolean, detail: unknown = ''): void {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  [${detail}]`}`);
  if (!ok) failed.push(name);
}

async function send(tx: Transaction) {
  tx.setSender(sender);
  const result = await client.signAndExecuteTransaction({
    signer: keypair,
    transaction: tx,
    include: { effects: true, balanceChanges: true, events: true, objectTypes: true },
  });
  const executed = result.Transaction ?? result.FailedTransaction;
  await client.core.waitForTransaction({ digest: executed!.digest });
  return { ok: result.$kind === 'Transaction', tx: executed!, status: JSON.stringify(executed!.status) };
}

function delta(result: Awaited<ReturnType<typeof send>>, coinType: string): bigint {
  const wanted = normalizeStructTag(coinType);
  return (result.tx.balanceChanges ?? [])
    .filter((c) => normalizeStructTag(c.coinType) === wanted && c.address === sender)
    .reduce((sum, c) => sum + BigInt(c.amount), 0n);
}

// PositionInfo records share the Position prefix, so a plain type has to match to the end.
function matches(type: string | undefined, suffix: string): boolean {
  return !!type && (suffix.endsWith('<') ? type.includes(suffix) : type.endsWith(suffix));
}

function created(result: Awaited<ReturnType<typeof send>>, suffix: string): string {
  const types = result.tx.objectTypes ?? {};
  const change = (result.tx.effects?.changedObjects ?? []).find((o) => o.idOperation === 'Created' && matches(types[o.objectId], suffix));
  if (!change) throw new Error(`no ${suffix} created: ${result.status}`);
  return change.objectId;
}

console.log('  -- math against the contract\'s own functions');
{
  const ticks = [-443636, -300001, -100000, -6601, -1, 0, 1, 2, 6601, 100000, 300001, 443635];
  const integerMate = env.integer_mate as string;
  const clmm = sdk.config.clmmPackage;
  const tx = new Transaction();
  for (const tick of ticks) {
    const i32 = tx.moveCall({ target: `${integerMate}::i32::from_u32`, arguments: [tx.pure.u32(tickToU32(tick))] });
    tx.moveCall({ target: `${clmm}::tick_math::get_sqrt_price_at_tick`, arguments: [i32] });
  }
  tx.setSender(sender);
  const sim = await client.core.simulateTransaction({ transaction: tx, checksEnabled: false, include: { commandResults: true } });
  const prices = (sim.commandResults ?? []).filter((_, i) => i % 2 === 1).map((c) => BigInt(bcs.u128().parse(c.returnValues[0]!.bcs)));
  check('tick to price matches on 12 ticks across the range', prices.length === 12 && ticks.every((t, i) => tickToSqrtPrice(t) === prices[i]));

  const samples = [4295048016n, 123456789012345n, 18446744073709551616n, 18446744073709551617n, 999999999999999999999n, 79226673515401279992447579055n];
  const tickTx = new Transaction();
  for (const price of samples) tickTx.moveCall({ target: `${clmm}::tick_math::get_tick_at_sqrt_price`, arguments: [tickTx.pure.u128(price)] });
  tickTx.setSender(sender);
  const tickSim = await client.core.simulateTransaction({ transaction: tickTx, checksEnabled: false, include: { commandResults: true } });
  const chainTicks = (tickSim.commandResults ?? []).map((c) => bcs.struct('I32', { bits: bcs.u32() }).parse(c.returnValues[0]!.bcs).bits | 0);
  check('price to tick matches at the edges', samples.every((p, i) => sqrtPriceToTick(p) === chainTicks[i]), chainTicks.join(','));

  const cases: [bigint, number, number, bigint, boolean][] = [
    [18446744073709551616n, -6600, 6600, 1_000_000_007n, true],
    [18446744073709551616n, -6600, 6600, 1_000_000_007n, false],
    [tickToSqrtPrice(-3333) + 12345n, -6600, 6600, 987_654_321n, true],
    [tickToSqrtPrice(3333) - 777n, -220, 6600, 987_654_321n, false],
    [tickToSqrtPrice(-300000), -300060, 300060, 123_456n, true],
    [tickToSqrtPrice(300000), -300060, 300060, 123_456n, false],
    [tickToSqrtPrice(-7000), -6600, 6600, 5_000n, true],
    [tickToSqrtPrice(7000), -6600, 6600, 5_000n, false],
  ];
  const liquidityTx = new Transaction();
  const i32 = (t: number) => liquidityTx.moveCall({ target: `${integerMate}::i32::from_u32`, arguments: [liquidityTx.pure.u32(tickToU32(t))] });
  for (const [price, lower, upper, amount, fixA] of cases) {
    liquidityTx.moveCall({
      target: `${clmm}::clmm_math::get_liquidity_by_amount`,
      arguments: [i32(lower), i32(upper), i32(sqrtPriceToTick(price)), liquidityTx.pure.u128(price), liquidityTx.pure.u64(amount), liquidityTx.pure.bool(fixA)],
    });
  }
  liquidityTx.setSender(sender);
  const liquiditySim = await client.core.simulateTransaction({ transaction: liquidityTx, checksEnabled: false, include: { commandResults: true } });
  const results = (liquiditySim.commandResults ?? []).filter((c) => c.returnValues.length === 3);
  let matches = results.length === cases.length;
  cases.forEach(([price, lower, upper, amount, fixA], i) => {
    const mine = getLiquidityForAmount(price, lower, upper, amount, fixA);
    const theirs = results[i];
    if (!theirs) return;
    const [l, a, b] = [bcs.u128().parse(theirs.returnValues[0]!.bcs), bcs.u64().parse(theirs.returnValues[1]!.bcs), bcs.u64().parse(theirs.returnValues[2]!.bcs)];
    if (mine.liquidity !== BigInt(l) || mine.amountA !== BigInt(a) || mine.amountB !== BigInt(b)) {
      matches = false;
      console.log('    differs:', i, mine, l, a, b);
    }
  });
  check('liquidity sizing matches on 8 cases, in and out of range', matches, results.length);
}

console.log('  -- coin order and pool creation');
const pool1 = await sdk.getPool(env.POOL1);
check('getPool reads a live pool', pool1.tickSpacing === 60 && pool1.sqrtPrice > 0n && pool1.coinTypeA.endsWith('::beta::BETA'), pool1.feeRate);
check('getPool matches the backend', (await api.pool(env.POOL1)).sqrt_price === pool1.sqrtPrice.toString());
check('sortCoins agrees with deployed pools', isCoinOrderValid(pool1.coinTypeA, pool1.coinTypeB) && !sortCoins(BETA, ALPHA).swapped);

const { coinTypeA: gA, coinTypeB: gB } = sortCoins(ALPHA, GAMMA);
const { tickLower, tickUpper } = fullRangeTicks(FEE_TIERS.volatile.tickSpacing);
const launchPrice = priceToSqrtPrice('0.5', 8, 9);
const launchQuote = getLiquidityForAmount(launchPrice, tickLower, tickUpper, 10_000_000_000_000n, true);
const launch = await send(buildCreatePool(sdk.config, {
  coinTypeA: gA, coinTypeB: gB, tickSpacing: FEE_TIERS.volatile.tickSpacing, sqrtPrice: launchPrice,
  tickLower, tickUpper, amountA: 10_000_000_000_000n, amountB: addSlippage(launchQuote.amountB, 50), fixAmountA: true,
}));
check('a full-range pool created through the SDK', launch.ok, launch.status.slice(0, 120));
const poolGA = await sdk.getPool(created(launch, '::pool::Pool<'));
check('it starts at the fee of its tier', poolGA.feeRate === FEE_TIERS.volatile.feeRate, poolGA.feeRate);
check('at the requested price', Math.abs(Number(sqrtPriceToPrice(poolGA.sqrtPrice, 8, 9)) / 0.5 - 1) < 1e-9, sqrtPriceToPrice(poolGA.sqrtPrice, 8, 9));

const second = sortCoins(BETA, GAMMA);
const poolGB = await sdk.getPool(created(await send(buildCreatePool(sdk.config, {
  ...second, tickSpacing: 60, sqrtPrice: 1n << 64n, tickLower: -6600, tickUpper: 6600,
  amountA: 100_000_000_000_000n, amountB: 200_000_000_000_000n, fixAmountA: true,
})), '::pool::Pool<'));
const triangle: PoolRef[] = [pool1, poolGA, poolGB];

console.log('  -- swaps: the quote must equal what executes');
for (const [name, a2b, byAmountIn] of [['a to b, exact in', true, true], ['b to a, exact in', false, true], ['a to b, exact out', true, false], ['b to a, exact out', false, false]] as const) {
  const pool = await sdk.getPool(env.POOL1);
  const amount = 1_234_567_890n;
  const quote = await sdk.quoteSwap({ pool, a2b, byAmountIn, amount });
  const limit = byAmountIn ? subSlippage(quote.amountOut, 50) : addSlippage(quote.amountIn, 50);
  const result = await send(buildSwap(sdk.config, { pool, a2b, byAmountIn, amount, amountLimit: limit }));
  const [coinIn, coinOut] = a2b ? [pool.coinTypeA, pool.coinTypeB] : [pool.coinTypeB, pool.coinTypeA];
  const paid = -delta(result, coinIn);
  const got = delta(result, coinOut);
  check(name, result.ok && paid === quote.amountIn && got === quote.amountOut, `in ${paid}/${quote.amountIn} out ${got}/${quote.amountOut}`);
}
{
  const pool = await sdk.getPool(env.POOL1);
  const quote = await sdk.quoteSwap({ pool, a2b: true, byAmountIn: true, amount: 1_000_000n });
  const tooHigh = await client.signAndExecuteTransaction({
    signer: keypair,
    transaction: buildSwap(sdk.config, { pool, a2b: true, byAmountIn: true, amount: 1_000_000n, amountLimit: quote.amountOut + 1n }),
  }).then((r) => JSON.stringify((r.FailedTransaction ?? r.Transaction)?.status), (e) => String(e));
  const decoded = decodeError(tooHigh);
  check('a tight limit is refused, with a readable reason', decoded?.name === 'EAmountLimitExceeded', decoded?.message ?? tooHigh.slice(0, 200));
}

console.log('  -- two-hop routes: every shape, both ways');
for (const [coinIn, coinOut] of [[ALPHA, GAMMA], [GAMMA, ALPHA], [BETA, GAMMA], [GAMMA, BETA], [ALPHA, BETA], [BETA, ALPHA]] as [string, string][]) {
  for (const byAmountIn of [true, false]) {
    const amount = 500_000_000n;
    const label = `${coinIn.split('::').pop()} to ${coinOut.split('::').pop()}, exact ${byAmountIn ? 'in' : 'out'}`;
    const routes = await routesOnly(coinIn, coinOut, amount, byAmountIn);
    if (!routes) {
      check(label, false, 'no route');
      continue;
    }
    const result = await send(sdk.buildTrade(routes, { byAmountIn, amount, sender, slippageBps: 100 }));
    const paid = -delta(result, coinIn);
    const got = delta(result, coinOut);
    const exact = byAmountIn ? paid === routes.amountIn && got === routes.amountOut : got === amount && paid <= addSlippage(routes.amountIn, 100);
    check(label, result.ok && exact, result.ok ? `in ${paid} out ${got} quoted ${routes.amountIn}/${routes.amountOut}` : result.status.slice(0, 180));
  }
}

async function routesOnly(coinIn: string, coinOut: string, amount: bigint, byAmountIn: boolean): Promise<Trade | undefined> {
  const a = normalizeStructTag(coinIn);
  const b = normalizeStructTag(coinOut);
  const pools = triangle.map((p) => ({ ...p, coinTypeA: normalizeStructTag(p.coinTypeA), coinTypeB: normalizeStructTag(p.coinTypeB) }));
  const first = pools.find((p) => [p.coinTypeA, p.coinTypeB].includes(a) && ![p.coinTypeA, p.coinTypeB].includes(b));
  const second = pools.find((p) => [p.coinTypeA, p.coinTypeB].includes(b) && ![p.coinTypeA, p.coinTypeB].includes(a));
  return sdk.bestTrade({ coinIn, coinOut, amount, byAmountIn, pools: [first!, second!] });
}

console.log('  -- best route');
{
  const trade = await sdk.bestTrade({ coinIn: ALPHA, coinOut: BETA, amount: 1_000_000_000n, byAmountIn: true });
  check('bestTrade finds a path from the backend\'s pools', trade !== undefined, trade?.kind);
  const direct = await sdk.quoteSwap({ pool: pool1, a2b: false, byAmountIn: true, amount: 1_000_000_000n });
  check('it is at least as good as the direct pool', trade !== undefined && trade.amountOut >= direct.amountOut);
}

console.log('  -- composed swap paths');
{
  // a two-hop trade composed hop by hop: the second hop spends the whole output of the first
  const trade = (await routesOnly(ALPHA, GAMMA, 1_000_000_000n, true))!;
  const tx = new Transaction();
  const out = addSwapPath(sdk.config, { hops: YetiSwapSDK.tradeHops(trade), amountIn: trade.amountIn, minOut: subSlippage(trade.amountOut, 50) }, tx);
  tx.transferObjects([out], sender);
  const path = await send(tx);
  check('a composed two-hop path pays exactly the quote', path.ok && -delta(path, ALPHA) === trade.amountIn && delta(path, GAMMA) === trade.amountOut && delta(path, BETA) === 0n,
    path.ok ? `in ${-delta(path, ALPHA)} out ${delta(path, GAMMA)} quoted ${trade.amountIn}/${trade.amountOut}` : path.status.slice(0, 180));

  // a coin produced earlier in the transaction (as another venue's swap would hand over) is spent in full
  const a2b = normalizeStructTag(poolGB.coinTypeA) === normalizeStructTag(BETA);
  const handed = 700_000_000n;
  const quote = await sdk.quoteSwap({ pool: poolGB, a2b, byAmountIn: true, amount: handed });
  const fed = new Transaction();
  const got = addSwapPath(sdk.config, { hops: [{ pool: poolGB, a2b }], input: fed.add(coinWithBalance({ type: BETA, balance: handed })), amountIn: 0n, minOut: quote.amountOut }, fed);
  fed.transferObjects([got], sender);
  const feed = await send(fed);
  check('a handed-over coin is spent in full', feed.ok && -delta(feed, BETA) === handed && delta(feed, GAMMA) === quote.amountOut,
    feed.ok ? `in ${-delta(feed, BETA)} out ${delta(feed, GAMMA)} quoted ${quote.amountOut}` : feed.status.slice(0, 180));

  // the last hop's minimum bounds the whole path
  const again = (await routesOnly(ALPHA, GAMMA, 1_000_000_000n, true))!;
  const strict = new Transaction();
  strict.transferObjects([addSwapPath(sdk.config, { hops: YetiSwapSDK.tradeHops(again), amountIn: again.amountIn, minOut: again.amountOut + 1n }, strict)], sender);
  const refused = await send(strict).catch((e) => ({ ok: false, status: String(e) }));
  check('a path below its minimum aborts', !refused.ok, refused.status.slice(0, 160));
}

console.log('  -- position lifecycle');
{
  const pool = await sdk.getPool(env.POOL1);
  const range = { tickLower: -6600, tickUpper: 6600 };
  const open = await send(sdk.buildOpenPosition(pool, { ...range, amount: 5_000_000_000n, fixAmountA: true }));
  const position = created(open, '::position::Position');
  // The SDK sizes the position at the quoted liquidity less the slippage, so both coins come in below the request.
  const quote = getLiquidityForAmount(pool.sqrtPrice, range.tickLower, range.tickUpper, 5_000_000_000n, true);
  const expected = getAmountsForLiquidity(pool.sqrtPrice, range.tickLower, range.tickUpper, subSlippage(quote.liquidity, DEFAULT_SLIPPAGE_BPS), true);
  check('open: fixed coin matches the SDK and stays within the request', -delta(open, pool.coinTypeA) === expected.amountA && expected.amountA <= 5_000_000_000n, `${-delta(open, pool.coinTypeA)} vs ${expected.amountA}`);
  check('open: other coin matches the SDK', -delta(open, pool.coinTypeB) === expected.amountB, `${-delta(open, pool.coinTypeB)} vs ${expected.amountB}`);

  const live = await sdk.getPool(env.POOL1);
  const added = await send(sdk.buildAddLiquidity(live, { position, ...range, amount: 1_000_000_000n, fixAmountA: false }));
  check('add liquidity', added.ok, added.status.slice(0, 120));

  for (const a2b of [true, false]) await send(buildSwap(sdk.config, { pool, a2b, byAmountIn: true, amount: 300_000_000_000n, amountLimit: 0n }));
  const pending = await sdk.getPendingRewards({ pool, position });
  check('pending fees accrued', pending.feeA > 0n && pending.feeB > 0n, `${pending.feeA}/${pending.feeB}`);
  const collected = await send(sdk.buildCollect(pool, { position }));
  check('collect pays exactly what was pending', delta(collected, pool.coinTypeA) === pending.feeA && delta(collected, pool.coinTypeB) === pending.feeB, `${delta(collected, pool.coinTypeA)}/${pending.feeA}`);

  const { object } = await client.core.getObject({ objectId: position, include: { json: true } });
  const liquidity = BigInt((object.json as { liquidity: string }).liquidity);
  const current = await sdk.getPool(env.POOL1);
  const removed = await send(sdk.buildRemoveLiquidity(current, { position, ...range, liquidity: liquidity / 2n }));
  const out = getAmountsForLiquidity(current.sqrtPrice, range.tickLower, range.tickUpper, liquidity / 2n, false);
  check('remove pays what the SDK computes', delta(removed, pool.coinTypeA) === out.amountA && delta(removed, pool.coinTypeB) === out.amountB, `${delta(removed, pool.coinTypeA)} vs ${out.amountA}`);

  const close = await send(sdk.buildClosePosition(await sdk.getPool(env.POOL1), { position, ...range, liquidity: liquidity - liquidity / 2n }));
  check('close', close.ok, close.status.slice(0, 120));
  const gone = await client.core.getObject({ objectId: position }).then(() => false, () => true);
  check('the position object is gone', gone);

  const toBurn = created(await send(sdk.buildOpenPosition(await sdk.getPool(env.POOL1), { ...range, amount: 1_000_000_000n, fixAmountA: true })), '::position::Position');
  const burn = await send(buildBurnPosition(sdk.config, { pool, position: toBurn }));
  const burned = created(burn, '::lp_burn::BurnedPosition');
  check('burn', burn.ok);
  await send(buildSwap(sdk.config, { pool, a2b: true, byAmountIn: true, amount: 100_000_000_000n, amountLimit: 0n }));
  const fees = await send(buildCollectBurned(sdk.config, { pool, burnedPosition: burned }));
  check('a burned position still earns fees', fees.ok && delta(fees, pool.coinTypeA) > 0n, delta(fees, pool.coinTypeA));
}

console.log('  -- rewards');
{
  const pool = await sdk.getPool(env.POOL2);
  const rewardCoin = normalizeStructTag(ALPHA);
  const before = await sdk.getPendingRewards({ pool, position: env.POSITION2 });
  check('rewards are pending', before.rewards.length === 1 && before.rewards[0]! > 0n, before.rewards[0]);
  const collected = await send(sdk.buildCollect(pool, { position: env.POSITION2, rewardCoins: [rewardCoin] }));
  check('collecting pays at least what was pending', collected.ok && delta(collected, rewardCoin) >= before.rewards[0]!, `${delta(collected, rewardCoin)} vs ${before.rewards[0]}`);
}

console.log('  -- partners');
{
  const pool = await sdk.getPool(env.POOL1);
  const partner = env.PARTNER as string;
  const direct = await send(buildSwap(sdk.config, { pool, a2b: true, byAmountIn: true, amount: 2_000_000_000n, amountLimit: 0n, partner }));
  check('a partner swap', direct.ok, direct.status.slice(0, 120));
  const first = pool;
  const route = await send(buildRouteSwap(sdk.config, {
    first, second: poolGB, coinIn: ALPHA, coinMiddle: BETA, coinOut: GAMMA, byAmountIn: true, amount: 1_000_000_000n, amountLimit: 0n, partner, recipient: sender,
  }));
  check('a partner route', route.ok, route.status.slice(0, 160));
  const claimed = await send(buildClaimRefFee(sdk.config, { coinType: pool.coinTypeA, partner, partnerCap: env.PARTNER_CAP }));
  check('referral fees can be claimed', claimed.ok && delta(claimed, pool.coinTypeA) > 0n, delta(claimed, pool.coinTypeA));
}

console.log('  -- permissioned pool creation');
{
  // A wallet with no role, like a launchpad's.
  const outsider = new Ed25519Keypair();
  const who = outsider.toSuiAddress();
  const fund = new Transaction();
  const [gas] = fund.splitCoins(fund.gas, [5_000_000_000n]);
  fund.transferObjects([gas!, coinWithBalance({ type: GAMMA, balance: 1_000_000_000_000n }), coinWithBalance({ type: ALPHA, balance: 2_000_000_000_000n })], who);
  check('a wallet with no role is funded', (await send(fund)).ok);
  const asOutsider = async (tx: Transaction) => {
    tx.setSender(who);
    const r = await client.signAndExecuteTransaction({ signer: outsider, transaction: tx, include: { effects: true, objectTypes: true } })
      .catch((e) => ({ $kind: 'Error' as const, error: String(e) }));
    if (r.$kind === 'Error') return { ok: false, reason: r.error };
    const executed = r.Transaction ?? r.FailedTransaction;
    await client.core.waitForTransaction({ digest: executed!.digest });
    return { ok: r.$kind === 'Transaction', reason: JSON.stringify(executed!.status), tx: executed! };
  };
  const pair = sortCoins(GAMMA, ALPHA);
  const params = { ...pair, tickSpacing: 2, sqrtPrice: 1n << 64n, tickLower: -6600, tickUpper: 6600, amountA: 1_000_000_000n, amountB: 2_000_000_000n, fixAmountA: true };

  const blocked = await asOutsider(buildCreatePool(sdk.config, params));
  check('anyone without a cap is refused, with a clear reason', !blocked.ok && decodeError(blocked.reason)?.name === 'EPoolCreationPermissioned', decodeError(blocked.reason)?.message ?? blocked.reason.slice(0, 200));

  const grant = new Transaction();
  const cap = grant.moveCall({ target: `${sdk.config.clmmPackage}::factory::mint_pool_creator_cap`, arguments: [grant.object(sdk.config.pools), grant.object(sdk.config.globalConfig)] });
  grant.transferObjects([cap], who);
  const granted = await send(grant);
  const creatorCap = created(granted, '::factory::PoolCreatorCap');
  check('the pool manager grants a creator cap', granted.ok);

  const made = await asOutsider(buildCreatePool(sdk.config, { ...params, poolCreatorCap: creatorCap }));
  check('its holder creates a pool', made.ok, made.reason.slice(0, 200));
  const newPool = (made.tx?.effects?.changedObjects ?? []).find((o) => o.idOperation === 'Created' && matches(made.tx?.objectTypes?.[o.objectId], '::pool::Pool<'));
  check('which anyone can then trade and LP in', !!newPool && (await sdk.getPool(newPool.objectId)).liquidity > 0n);

  const revoke = new Transaction();
  revoke.moveCall({ target: `${sdk.config.clmmPackage}::factory::revoke_pool_creator_cap`, arguments: [revoke.object(sdk.config.pools), revoke.object(sdk.config.globalConfig), revoke.pure.id(creatorCap)] });
  check('the pool manager revokes it', (await send(revoke)).ok);
  const dead = await asOutsider(buildCreatePool(sdk.config, { ...params, tickSpacing: 60, poolCreatorCap: creatorCap }));
  check('and it can never create again', !dead.ok && decodeError(dead.reason)?.name === 'EPoolCreatorCapRevoked', decodeError(dead.reason)?.message ?? dead.reason.slice(0, 200));
}

console.log('  -- issuer lock');
{
  const mint = await send(buildMintPoolCreationCap(sdk.config, { coinType: GAMMA, treasuryCap: env.TREASURY_GAMMA, lock: true }));
  check('an issuer can lock pool creation for a coin', mint.ok, mint.status.slice(0, 160));
  const sorted = sortCoins(GAMMA, BETA);
  const refused = await client.signAndExecuteTransaction({
    signer: keypair,
    transaction: buildCreatePool(sdk.config, { ...sorted, tickSpacing: 2, sqrtPrice: 1n << 64n, tickLower: -6600, tickUpper: 6600, amountA: 1_000_000n, amountB: 2_000_000n, fixAmountA: true }),
  }).then((r) => JSON.stringify((r.FailedTransaction ?? r.Transaction)?.status), (e) => String(e));
  check('then nobody else can create its pools, and the reason is clear', decodeError(refused)?.name === 'EPoolCreationCapRequired', decodeError(refused)?.message ?? refused.slice(0, 200));

  const launched = await send(buildCreatePoolAndBurn(sdk.config, {
    ...sorted, tickSpacing: 2, sqrtPrice: 1n << 64n, tickLower: -6600, tickUpper: 6600,
    amountA: 1_000_000_000n, amountB: 2_000_000_000n, fixAmountA: true,
    poolCreationCap: created(mint, '::factory::PoolCreationCap'), recipient: sender,
  }));
  check('the cap holder creates the pool and burns in one transaction', launched.ok, launched.status.slice(0, 160));
  check('leaving a burned position and no plain one', !!created(launched, '::lp_burn::BurnedPosition') && !(launched.tx.effects?.changedObjects ?? []).some((o) => o.idOperation === 'Created' && matches(launched.tx.objectTypes?.[o.objectId], '::position::Position')));

  const cap = created(mint, '::factory::PoolCreationCap');
  const held = await sdk.getIssuerHoldings(sender);
  const gamma = normalizeStructTag(GAMMA);
  check('the issuer read finds the cap, valid, for its coin', held.caps.some((c) => c.objectId === cap && c.valid && c.coinType === gamma), JSON.stringify(held.caps));
  check('and the coin it issues, with its cap reserved', held.issued.some((c) => c.coinType === gamma && c.treasuryCapId === env.TREASURY_GAMMA && c.capExists && !c.teamOnly), JSON.stringify(held.issued));

  // with the cap, the issuer creates a plain pool for the locked coin, on a pair and tier with no pool yet; leftover
  // seed comes back
  const capParams = (pair: { coinTypeA: string; coinTypeB: string }, tickSpacing: number) => ({
    ...pair, tickSpacing, sqrtPrice: 1n << 64n, tickLower: -6600, tickUpper: 6600,
    amountA: 1_000_000_000n, amountB: 3_000_000_000n, fixAmountA: true, poolCreationCap: cap, recipient: sender,
  });
  let free: { pair: { coinTypeA: string; coinTypeB: string }; tickSpacing: number } | undefined;
  for (const other of [BETA, ALPHA]) for (const tickSpacing of [2, 60, 200]) {
    if (free) break;
    const pair = sortCoins(GAMMA, other);
    const probe = buildCreatePoolWithCap(sdk.config, capParams(pair, tickSpacing));
    probe.setSender(sender);
    const ok = await client.simulateTransaction({ transaction: probe }).then((r) => r.$kind === 'Transaction', () => false);
    if (ok) free = { pair, tickSpacing };
  }
  if (!free) throw new Error('every GAMMA pair and tier already has a pool');
  const withCap = await send(buildCreatePoolWithCap(sdk.config, capParams(free.pair, free.tickSpacing)));
  check('the cap holder creates a plain pool for the locked coin', withCap.ok && !!created(withCap, '::position::Position'), withCap.status.slice(0, 160));
  check('and keeps the seed the position did not use', withCap.ok && -delta(withCap, free.pair.coinTypeB) < 3_000_000_000n, -delta(withCap, free.pair.coinTypeB));

  const unlocked = await send(buildSetPoolCreationLock(sdk.config, { coinType: GAMMA, poolCreationCap: cap, lock: false }));
  check('the issuer unlocks creation', unlocked.ok, unlocked.status.slice(0, 160));
  // that pair and tier is taken now, so a plain create there is refused for that, and no longer for the lock
  const plain = buildCreatePool(sdk.config, { ...free.pair, tickSpacing: free.tickSpacing, sqrtPrice: 1n << 64n, tickLower: -6600, tickUpper: 6600, amountA: 1_000_000n, amountB: 2_000_000n, fixAmountA: true });
  plain.setSender(sender);
  const why = await client.simulateTransaction({ transaction: plain }).then((r) => JSON.stringify((r.FailedTransaction ?? r.Transaction)?.status), (e) => String(e));
  check('then the lock no longer refuses anyone', !!decodeError(why) && decodeError(why)?.name !== 'EPoolCreationCapRequired', decodeError(why)?.name ?? why.slice(0, 160));
  const relocked = await send(buildSetPoolCreationLock(sdk.config, { coinType: GAMMA, poolCreationCap: cap, lock: true }));
  check('and the issuer can lock it again', relocked.ok, relocked.status.slice(0, 160));

}

console.log('  -- decoding chain data, as an indexer would');
{
  const clmm = sdk.config.clmmPackage;
  const read = async (id: string) => (await client.core.getObject({ objectId: id, include: { content: true } })).object.content;
  const raw = PoolBcs.parse(await read(env.POOL1));
  const live = await sdk.getPool(env.POOL1);
  check('a pool decodes from its bytes', BigInt(raw.current_sqrt_price) === live.sqrtPrice && BigInt(raw.liquidity) === live.liquidity
    && i32(raw.current_tick_index) === live.currentTick && Number(raw.fee_rate) === live.feeRate && raw.tick_spacing === live.tickSpacing
    && BigInt(raw.coin_a.value) === live.reserveA && BigInt(raw.coin_b.value) === live.reserveB && raw.is_pause === live.paused);

  const ticks: (typeof TickFieldBcs.$inferType)[] = [];
  let cursor: string | null = null;
  do {
    const page = await client.core.listDynamicFields({ parentId: raw.tick_manager.ticks.values.id, cursor });
    const { objects } = await client.core.getObjects({ objectIds: page.dynamicFields.map((f) => f.fieldId), include: { content: true } });
    for (const o of objects) if (!(o instanceof Error)) ticks.push(TickFieldBcs.parse(o.content));
    cursor = page.hasNextPage ? page.cursor : null;
  } while (cursor);
  check('every tick decodes, keyed by its score', ticks.length === Number(raw.tick_manager.ticks.values.size) && ticks.length > 0
    && ticks.every((t) => Number(t.name) === i32(t.value.index) + TICK_SCORE_OFFSET), ticks.length);
  const net = ticks.map((t) => ({ index: i32(t.value.index), net: i128(t.value.liquidity_net) }));
  const active = net.filter((t) => t.index <= live.currentTick).reduce((sum, t) => sum + t.net, 0n);
  check('liquidity rebuilt from the ticks equals the pool\'s', active === live.liquidity && net.reduce((s, t) => s + t.net, 0n) === 0n, `${active} vs ${live.liquidity}`);

  const config = GlobalConfigBcs.parse(await read(sdk.config.globalConfig));
  check('the global config decodes', config.protocol_fee_rate === '2000' && config.package_version === '1' && !config.is_emergency_paused
    && config.fee_tiers.contents.some((t) => t.key === 60 && t.value.fee_rate === '2500'));

  const swap = await send(buildSwap(sdk.config, { pool: live, a2b: true, byAmountIn: true, amount: 777_777n, amountLimit: 1n }));
  const events = swap.tx.events ?? [];
  const swapEvent = events.find((e) => e.eventType === `${clmm}::pool::SwapEvent`);
  const decoded = swapEvent && SwapEventBcs.parse(swapEvent.bcs);
  const after = await sdk.getPool(env.POOL1);
  check('a swap event decodes, and its amounts are what moved', !!decoded && decoded.pool === live.id && decoded.atob
    && BigInt(decoded.amount_in) === -delta(swap, live.coinTypeA) && BigInt(decoded.amount_out) === delta(swap, live.coinTypeB)
    && BigInt(decoded.after_sqrt_price) === after.sqrtPrice && BigInt(decoded.vault_a_amount) === after.reserveA
    && decoded.partner === '0x' + '0'.repeat(64), decoded?.amount_in);

  const creation = launch.tx.events ?? [];
  const createEvent = creation.find((e) => e.eventType === `${clmm}::factory::CreatePoolEvent`);
  const pool = createEvent && CreatePoolEventBcs.parse(createEvent.bcs);
  check('a pool creation decodes', !!pool && pool.pool_id === poolGA.id && pool.tick_spacing === FEE_TIERS.volatile.tickSpacing
    && normalizeStructTag(pool.coin_type_a) === normalizeStructTag(poolGA.coinTypeA) && !pool.coin_type_a.startsWith('0x'), pool?.coin_type_a);
  const addEvent = creation.find((e) => e.eventType === `${clmm}::pool::AddLiquidityEvent`);
  const add = addEvent && AddLiquidityEventBcs.parse(addEvent.bcs);
  check('the first liquidity decodes', !!add && add.pool === poolGA.id && i32(add.tick_lower) === tickLower && i32(add.tick_upper) === tickUpper
    && BigInt(add.liquidity) === poolGA.liquidity && BigInt(add.amount_a) === poolGA.reserveA);
}

console.log('  -- backend client');
{
  const pools = await api.pools({ sort: 'tvl', limit: 2 });
  check('pools, paged and sorted', pools.length === 2);
  const candles = await api.candles(env.POOL1, { interval: '1m', limit: 10 });
  check('candles', candles.length > 0 && candles[0]!.open > 0);
  check('depth', (await api.depth(env.POOL1)).ticks.length > 0);
  check('daily history', (await api.poolHistory(env.POOL1)).length > 0);
  check('account trades', (await api.accountSwaps(sender, { limit: 5 })).length === 5);
  check('positions', (await api.positions(sender)).length > 0);
  check('tokens', (await api.tokens()).length >= 3);
  check('stats', (await api.stats()).pools >= 6);
  check('a 404 is a typed error', await api.pool('0xdead').then(() => false, (e) => e.status === 404));
}

if (failed.length) process.exitCode = 1;
