# @yetiswap/sdk

TypeScript SDK for YetiSwap on Sui. Builds on `@mysten/sui` with its gRPC client, and has no other dependencies.

```ts
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { YetiSwapSDK } from '@yetiswap/sdk';

const client = new SuiGrpcClient({ network: 'mainnet', baseUrl: 'https://fullnode.mainnet.sui.io:443' });
const sdk = await YetiSwapSDK.fromApi(client, 'https://api.example.com'); // takes the addresses from /config
```

## Swap

```ts
const amount = parseAmount('10', 9);
const trade = await sdk.bestTrade({ coinIn, coinOut, amount, byAmountIn: true }); // direct pools and two-hop routes
if (!trade) throw new Error('no route');

const tx = sdk.buildTrade(trade, { byAmountIn: true, amount, sender, slippageBps: 50 });
```

Quotes run the contract's own calculation in a simulation, at the live state and the fee right now, so they match
what executes unless the pool moves first. That's what the slippage limit is for. Sign and send `tx` with your wallet.

To use the output in the same transaction instead of sending it, for example in a swap on another venue,
`addSwapPath(sdk.config, { hops: YetiSwapSDK.tradeHops(trade), amountIn, minOut }, tx)` returns the output coin.

## Liquidity

```ts
const pool = await sdk.getPool(poolId);
const tickLower = priceToTick('0.8', 9, 6, pool.tickSpacing);
const tickUpper = priceToTick('1.2', 9, 6, pool.tickSpacing);

sdk.buildOpenPosition(pool, { tickLower, tickUpper, amount, fixAmountA: true });
sdk.buildAddLiquidity(pool, { position, tickLower, tickUpper, amount, fixAmountA: true });
sdk.buildRemoveLiquidity(pool, { position, tickLower, tickUpper, liquidity });
sdk.buildCollect(pool, { position, rewardCoins });
sdk.buildClosePosition(pool, { position, tickLower, tickUpper, liquidity, rewardCoins });

await sdk.getPendingRewards({ pool, position }); // exactly what collecting would pay
```

### Bins in one transaction

A range split into bins is one position per bin. These open, collect or close several positions in one pool in a
single transaction, so the wallet asks once and either all of them go through or none do.

```ts
sdk.buildOpenPositions(pool, bins.map((b) => ({ tickLower: b.lower, tickUpper: b.upper, amount: b.amount, fixAmountA: b.fixA })));
sdk.buildCollectMany(pool, { positions: ids, rewardCoins });
sdk.buildClosePositions(pool, { positions: bins.map((p) => ({ position: p.id, tickLower: p.tick_lower, tickUpper: p.tick_upper, liquidity: BigInt(p.liquidity) })), rewardCoins });
```

Positions from the API carry `group`, the transaction that opened them. Bins opened together share it, so an app
can show them as one deposit. In React, `usePositionActions(pool)` has `openMany`, `collectMany` and `closeMany`.

`buildBurnPosition` locks a position's liquidity for good. Nothing can bring it back. Fees and rewards stay
collectable with `buildCollectBurned`.

## Creating a pool

```ts
// Pools take their coins in one order only. When sortCoins swaps them, swap the amounts and invert the price.
const { coinTypeA, coinTypeB, swapped } = sortCoins(coinX, coinY); // X has 9 decimals, Y has 6
const { tickLower, tickUpper } = fullRangeTicks(FEE_TIERS.volatile.tickSpacing);

buildCreatePool(sdk.config, {
  coinTypeA, coinTypeB, tickLower, tickUpper,
  tickSpacing: FEE_TIERS.volatile.tickSpacing,
  sqrtPrice: swapped ? priceToSqrtPrice('1000', 6, 9) : priceToSqrtPrice('0.001', 9, 6), // 0.001 Y per X
  amountA: swapped ? amountY : amountX,
  amountB: swapped ? amountX : amountY,
  fixAmountA: !swapped,
  poolCreatorCap, // creation is permissioned: the PoolCreatorCap the YetiSwap team gave you
});
```

`buildMintPoolCreationCap` lets the issuer stop anyone else creating pools for the coin. With that cap,
`buildCreatePoolWithCap` still creates its pools, `buildSetPoolCreationLock` unlocks or locks creation again, and
`sdk.getIssuerHoldings(address)` lists the caps and TreasuryCaps a wallet holds.

## Backend data

`sdk.api` is a typed client for the backend: `pools`, `candles`, `depth`, `poolHistory`, `poolSwaps`, `accountSwaps`,
`positions`, `tokens`, `verifiedTokens`, `feeHistory`, `stats` and `dailyStats`.

## React and Next.js

[`@yetiswap/react`](react) adds hooks and Next.js server helpers on top of this SDK.

## Errors

`decodeError(text)` turns a failed transaction's status into the contract's error name and a sentence for the user.

## Maths

Everything in `src/math` mirrors the Move code in BigInt, and is tested against the contracts on a local chain:
the maths against the contract's own functions, every quote against what executed, all four router shapes both
ways, and the full position lifecycle.
