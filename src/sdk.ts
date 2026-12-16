import type { ClientWithCoreApi } from '@mysten/sui/client';
import { bcs } from '@mysten/sui/bcs';
import { Transaction } from '@mysten/sui/transactions';
import { normalizeStructTag, normalizeSuiAddress } from '@mysten/sui/utils';
import { YetiSwapApi } from './api.js';
import { sameCoin } from './coins.js';
import type { YetiSwapConfig } from './config.js';
import { addSlippage, getAmountsForLiquidity, getLiquidityForAmount, subSlippage } from './math/liquidity.js';
import { type PendingRewards, type RouteQuote, type SwapQuote, getPendingRewards, quoteRoute, quoteSwap } from './quote.js';
import { buildAddLiquidityWithLiquidity, buildClosePosition, buildCollect, buildOpenPositionWithLiquidity, buildRemoveLiquidity } from './tx/liquidity.js';
import { buildRouteSwap, buildSwap, type SwapHop } from './tx/swap.js';
import type { PoolRef, PoolState } from './types.js';

/** A quote, and the request it answers: `amount` is the input when `byAmountIn`, else the output. */
export type Trade = { byAmountIn: boolean; amount: bigint } & (
  | { kind: 'direct'; quote: SwapQuote; amountIn: bigint; amountOut: bigint; feeRate: number }
  | { kind: 'route'; first: PoolRef; second: PoolRef; coinIn: string; coinMiddle: string; coinOut: string; quote: RouteQuote; amountIn: bigint; amountOut: bigint }
);

/** The default if a caller doesn't choose: 0.5%. */
export const DEFAULT_SLIPPAGE_BPS = 50;

/** The two coin types of a `Pool<A, B>` type, which may themselves be generic. */
function poolCoinTypes(type: string): [string, string] | undefined {
  const start = type.indexOf('::pool::Pool<');
  if (start < 0 || !type.endsWith('>')) return undefined;
  const inner = type.slice(start + '::pool::Pool<'.length, -1);
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '<') depth++;
    else if (inner[i] === '>') depth--;
    else if (inner[i] === ',' && depth === 0) return [inner.slice(0, i).trim(), inner.slice(i + 1).trim()];
  }
  return undefined;
}

function bits(value: unknown): number {
  return Number((value as { bits: number | string }).bits) | 0;
}

/** A `factory::PoolCreationCap` a wallet holds: it controls who can open pools with one coin. */
export interface HeldCreationCap {
  objectId: string;
  /** The coin it controls. */
  coinType: string;
  /** It is still the coin's registered cap. A revoked cap controls nothing. */
  valid: boolean;
}

/** A coin whose `TreasuryCap` a wallet holds, so it can reserve the coin's PoolCreationCap. */
export interface IssuedCoin {
  coinType: string;
  treasuryCapId: string;
  /** The coin's one PoolCreationCap has been reserved already, by any wallet. */
  capExists: boolean;
  /** Only the YetiSwap team can reserve the coin's cap now: its cap was revoked. */
  teamOnly: boolean;
}

/** `std::type_name::TypeName` as a table key: the type with full-length addresses and no `0x`. */
function typeNameKey(coinType: string): Uint8Array {
  return bcs.string().serialize(normalizeStructTag(coinType).replace(/0x/g, '')).toBytes();
}

/** A `TypeName` read from an object's JSON (`{ name }` or the bare string) as a coin type. */
function coinTypeOfTypeName(value: unknown): string {
  const name = typeof value === 'string' ? value : String((value as { name?: string } | null)?.name ?? '');
  return normalizeStructTag(name.replace(/(^|[<,\s])([0-9a-fA-F]{64})::/g, (_, lead: string, address: string) => `${lead}0x${address}::`));
}

export class YetiSwapSDK {
  readonly client: ClientWithCoreApi;
  readonly config: YetiSwapConfig;
  readonly api?: YetiSwapApi;

  constructor(options: { client: ClientWithCoreApi; config: YetiSwapConfig; api?: YetiSwapApi }) {
    this.client = options.client;
    this.config = options.config;
    this.api = options.api;
  }

  /** Takes the deployment's addresses from the backend. */
  static async fromApi(client: ClientWithCoreApi, apiUrl: string): Promise<YetiSwapSDK> {
    const api = new YetiSwapApi(apiUrl);
    const config = await api.config();
    return new YetiSwapSDK({ client, config, api });
  }

  /**
   * What a wallet holds to manage coins' pool creation: its PoolCreationCaps (each checked against the factory, so a
   * revoked one shows as not valid) and the coins whose TreasuryCap it holds (with whether their cap is reserved, and
   * whether only the team can reserve it now). Whether a coin's creation is locked is in `Pools.locked_coins`.
   */
  async getIssuerHoldings(owner: string): Promise<{ caps: HeldCreationCap[]; issued: IssuedCoin[] }> {
    const { object: pools } = await this.client.core.getObject({ objectId: this.config.pools, include: { json: true } });
    const fields = pools.json as { creation_caps?: { id?: string }; admin_only_caps?: { id?: string } };
    const capsTable = fields.creation_caps?.id, adminOnly = fields.admin_only_caps?.id;
    // struct types keep the package that first defined them, which the Pools object's own type names
    const origin = pools.type.match(/^(0x[0-9a-fA-F]+)::factory::Pools$/)?.[1] ?? this.config.clmmPackage;
    const [capObjects, treasuries] = await Promise.all([
      this.listOwned(owner, `${origin}::factory::PoolCreationCap`),
      this.listOwned(owner, '0x2::coin::TreasuryCap'),
    ]);
    const entry = async (table: string | undefined, coinType: string) => {
      if (!table) return null;
      try {
        const { dynamicField } = await this.client.core.getDynamicField({ parentId: table, name: { type: '0x1::type_name::TypeName', bcs: typeNameKey(coinType) } });
        return dynamicField.value.bcs;
      } catch (e) {
        if (e instanceof Error && /not found/i.test(e.message)) return null;
        throw e;
      }
    };
    const caps = await Promise.all(capObjects.map(async (o): Promise<HeldCreationCap> => {
      const coinType = coinTypeOfTypeName((o.json as { coin_type?: unknown } | null)?.coin_type);
      const registered = await entry(capsTable, coinType);
      return { objectId: o.objectId, coinType, valid: !!registered && normalizeSuiAddress(bcs.Address.parse(registered)) === normalizeSuiAddress(o.objectId) };
    }));
    const issued = await Promise.all(treasuries.flatMap((o) => {
      const m = o.type.match(/^0x0*2::coin::TreasuryCap<(.+)>$/);
      if (!m) return [];
      const coinType = normalizeStructTag(m[1]!);
      return [Promise.all([entry(capsTable, coinType), entry(adminOnly, coinType)])
        .then(([cap, team]): IssuedCoin => ({ coinType, treasuryCapId: o.objectId, capExists: !!cap, teamOnly: !!team }))];
    }));
    return { caps, issued };
  }

  private async listOwned(owner: string, type: string) {
    const out = [];
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof this.client.core.listOwnedObjects<{ json: true }>>> = await this.client.core.listOwnedObjects({ owner, type, cursor, limit: 50, include: { json: true } });
      out.push(...page.objects);
      cursor = page.hasNextPage ? page.cursor : null;
    } while (cursor);
    return out;
  }

  /** Reads a pool from the chain. */
  async getPool(id: string): Promise<PoolState> {
    const { object } = await this.client.core.getObject({ objectId: id, include: { json: true } });
    const fields = object.json as Record<string, unknown>;
    const coins = poolCoinTypes(object.type);
    if (!coins) throw new Error(`${id} is not a pool`);
    return {
      id,
      coinTypeA: coins[0],
      coinTypeB: coins[1],
      sqrtPrice: BigInt(fields.current_sqrt_price as string),
      feeRate: Number(fields.fee_rate),
      tickSpacing: Number(fields.tick_spacing),
      liquidity: BigInt(fields.liquidity as string),
      reserveA: BigInt(fields.coin_a as string),
      reserveB: BigInt(fields.coin_b as string),
      paused: Boolean(fields.is_pause),
      currentTick: bits(fields.current_tick_index),
    };
  }

  quoteSwap(params: { pool: PoolRef; a2b: boolean; byAmountIn: boolean; amount: bigint }): Promise<SwapQuote> {
    return quoteSwap(this.client, this.config, params);
  }

  getPendingRewards(params: { pool: PoolRef; position: string }): Promise<PendingRewards> {
    return getPendingRewards(this.client, this.config, params);
  }

  /** Finds the best way from one coin to another: every direct pool and every two-hop path. */
  async bestTrade(params: { coinIn: string; coinOut: string; amount: bigint; byAmountIn: boolean; pools?: PoolRef[] }): Promise<Trade | undefined> {
    const { coinIn, coinOut, amount, byAmountIn } = params;
    if (sameCoin(coinIn, coinOut)) throw new Error('coinIn and coinOut are the same coin');
    const pools = params.pools ?? (await this.listPoolRefs());
    const has = (pool: PoolRef, coin: string) => sameCoin(pool.coinTypeA, coin) || sameCoin(pool.coinTypeB, coin);
    const other = (pool: PoolRef, coin: string) => (sameCoin(pool.coinTypeA, coin) ? pool.coinTypeB : pool.coinTypeA);

    const attempts: Promise<Trade | undefined>[] = [];
    for (const pool of pools) {
      if (has(pool, coinIn) && has(pool, coinOut)) {
        attempts.push(
          this.quoteSwap({ pool, a2b: sameCoin(pool.coinTypeA, coinIn), byAmountIn, amount })
            .then((quote): Trade => ({ kind: 'direct', byAmountIn, amount, quote, amountIn: quote.amountIn, amountOut: quote.amountOut, feeRate: quote.feeRate }))
            .catch(() => undefined),
        );
      }
    }
    for (const first of pools) {
      if (!has(first, coinIn) || has(first, coinOut)) continue;
      const coinMiddle = other(first, coinIn);
      for (const second of pools) {
        if (second.id === first.id || !has(second, coinMiddle) || !has(second, coinOut)) continue;
        attempts.push(
          quoteRoute(this.client, this.config, {
            first,
            second,
            firstA2b: sameCoin(first.coinTypeA, coinIn),
            secondA2b: sameCoin(second.coinTypeA, coinMiddle),
            byAmountIn,
            amount,
          })
            .then((quote): Trade => ({ kind: 'route', byAmountIn, amount, first, second, coinIn, coinMiddle, coinOut, quote, amountIn: quote.amountIn, amountOut: quote.amountOut }))
            .catch(() => undefined),
        );
      }
    }
    const trades = (await Promise.all(attempts)).filter((t): t is Trade => t !== undefined && !isExceeded(t));
    trades.sort((x, y) => {
      const better = byAmountIn ? y.amountOut - x.amountOut : x.amountIn - y.amountIn;
      return better > 0n ? 1 : better < 0n ? -1 : 0;
    });
    return trades[0];
  }

  private async listPoolRefs(): Promise<PoolRef[]> {
    if (!this.api) throw new Error('pass pools, or create the SDK with an API');
    const pools = await this.api.pools({ limit: 200, sort: 'tvl' });
    return pools.filter((p) => !p.paused).map((p) => ({ id: p.id, coinTypeA: p.token_a.coin_type, coinTypeB: p.token_b.coin_type }));
  }

  /**
   * The pools a quoted exact-in trade trades through, in order, for `addSwapPath`. Composing a FrostFi trade with
   * another venue's swap in one transaction starts here.
   */
  static tradeHops(trade: Trade): SwapHop[] {
    if (trade.kind === 'direct') return [{ pool: trade.quote.pool, a2b: trade.quote.a2b }];
    return [
      { pool: trade.first, a2b: sameCoin(trade.first.coinTypeA, trade.coinIn) },
      { pool: trade.second, a2b: sameCoin(trade.second.coinTypeA, trade.coinMiddle) },
    ];
  }

  /** Builds a quoted trade with a slippage limit. `byAmountIn` and `amount` come from the trade, and must match it if given. */
  buildTrade(trade: Trade, options: { byAmountIn?: boolean; amount?: bigint; sender: string; slippageBps?: number; partner?: string }, tx = new Transaction()): Transaction {
    const { byAmountIn, amount } = trade;
    const { sender, partner } = options;
    if ((options.byAmountIn ?? byAmountIn) !== byAmountIn || (options.amount ?? amount) !== amount) {
      throw new Error('byAmountIn and amount must match the quoted trade');
    }
    const slippage = options.slippageBps ?? DEFAULT_SLIPPAGE_BPS;
    const amountLimit = byAmountIn ? subSlippage(trade.amountOut, slippage) : addSlippage(trade.amountIn, slippage);
    if (trade.kind === 'direct') {
      return buildSwap(this.config, { pool: trade.quote.pool, a2b: trade.quote.a2b, byAmountIn, amount, amountLimit, partner }, tx);
    }
    return buildRouteSwap(this.config, { ...trade, byAmountIn, amount, amountLimit, partner, recipient: sender }, tx);
  }

  /**
   * Opens a position sized from one coin. The price may move by about the slippage either way before the call
   * aborts, so a sandwich can't push the deposit to a worse price. To leave that room, the fixed coin goes in at up
   * to `amount` and about `amount` less the slippage at an unchanged price; unused coin comes back.
   */
  buildOpenPosition(
    pool: PoolState,
    params: { tickLower: number; tickUpper: number; amount: bigint; fixAmountA: boolean; slippageBps?: number },
    tx = new Transaction(),
  ): Transaction {
    return buildOpenPositionWithLiquidity(this.config, { pool, tickLower: params.tickLower, tickUpper: params.tickUpper, ...liquidityLimits(pool, params) }, tx);
  }

  /** Adds to a position sized from one coin, with the same two-sided price bound as `buildOpenPosition`. */
  buildAddLiquidity(
    pool: PoolState,
    params: { position: string; tickLower: number; tickUpper: number; amount: bigint; fixAmountA: boolean; slippageBps?: number },
    tx = new Transaction(),
  ): Transaction {
    return buildAddLiquidityWithLiquidity(this.config, { pool, position: params.position, ...liquidityLimits(pool, params) }, tx);
  }

  /** Removes liquidity, setting the minimums from the live price and the slippage. */
  buildRemoveLiquidity(
    pool: PoolState,
    params: { position: string; tickLower: number; tickUpper: number; liquidity: bigint; slippageBps?: number },
    tx = new Transaction(),
  ): Transaction {
    const { amountA, amountB } = getAmountsForLiquidity(pool.sqrtPrice, params.tickLower, params.tickUpper, params.liquidity, false);
    const slippage = params.slippageBps ?? DEFAULT_SLIPPAGE_BPS;
    return buildRemoveLiquidity(this.config, { pool, position: params.position, liquidity: params.liquidity, minAmountA: subSlippage(amountA, slippage), minAmountB: subSlippage(amountB, slippage) }, tx);
  }

  buildCollect(pool: PoolRef, params: { position: string; rewardCoins?: string[] }, tx = new Transaction()): Transaction {
    return buildCollect(this.config, { pool, ...params }, tx);
  }

  buildClosePosition(
    pool: PoolState,
    params: { position: string; tickLower: number; tickUpper: number; liquidity: bigint; rewardCoins?: string[]; slippageBps?: number },
    tx = new Transaction(),
  ): Transaction {
    const { amountA, amountB } = getAmountsForLiquidity(pool.sqrtPrice, params.tickLower, params.tickUpper, params.liquidity, false);
    const slippage = params.slippageBps ?? DEFAULT_SLIPPAGE_BPS;
    return buildClosePosition(this.config, { pool, position: params.position, rewardCoins: params.rewardCoins, minAmountA: subSlippage(amountA, slippage), minAmountB: subSlippage(amountB, slippage) }, tx);
  }

  /**
   * Opens several positions in one pool in a single transaction, so a multi-bin deposit takes one wallet
   * approval. Each range gets its own position, with the same price bound as `buildOpenPosition`. Either every
   * position opens or none does.
   */
  buildOpenPositions(
    pool: PoolState,
    ranges: { tickLower: number; tickUpper: number; amount: bigint; fixAmountA: boolean; slippageBps?: number }[],
    tx = new Transaction(),
  ): Transaction {
    for (const range of ranges) this.buildOpenPosition(pool, range, tx);
    return tx;
  }

  /** Collects fees and rewards from several positions in one pool in a single transaction. */
  buildCollectMany(pool: PoolRef, params: { positions: string[]; rewardCoins?: string[] }, tx = new Transaction()): Transaction {
    for (const position of params.positions) this.buildCollect(pool, { position, rewardCoins: params.rewardCoins }, tx);
    return tx;
  }

  /**
   * Closes several positions in one pool in a single transaction: each one's rewards, fees and liquidity come
   * back and the position is deleted. Either all of them close or none do.
   */
  buildClosePositions(
    pool: PoolState,
    params: { positions: { position: string; tickLower: number; tickUpper: number; liquidity: bigint }[]; rewardCoins?: string[]; slippageBps?: number },
    tx = new Transaction(),
  ): Transaction {
    for (const p of params.positions) this.buildClosePosition(pool, { ...p, rewardCoins: params.rewardCoins, slippageBps: params.slippageBps }, tx);
    return tx;
  }
}

function isExceeded(trade: Trade): boolean {
  return trade.quote.isExceed;
}

/**
 * Liquidity for the fixed coin less the slippage, with the fixed coin capped at `amount` and the other at its quote
 * plus the slippage. With liquidity fixed, a price move either way raises one coin's need, so both caps bound it.
 */
export function liquidityLimits(
  pool: PoolState,
  params: { tickLower: number; tickUpper: number; amount: bigint; fixAmountA: boolean; slippageBps?: number },
): { liquidity: bigint; maxAmountA: bigint; maxAmountB: bigint } {
  const { amount, fixAmountA } = params;
  const slippage = params.slippageBps ?? DEFAULT_SLIPPAGE_BPS;
  const quote = getLiquidityForAmount(pool.sqrtPrice, params.tickLower, params.tickUpper, amount, fixAmountA);
  const liquidity = (quote.liquidity * BigInt(10_000 - slippage)) / 10_000n;
  if (liquidity === 0n) throw new RangeError('amount is too small for this range and slippage');
  return fixAmountA
    ? { liquidity, maxAmountA: amount, maxAmountB: addSlippage(quote.amountB, slippage) }
    : { liquidity, maxAmountA: addSlippage(quote.amountA, slippage), maxAmountB: amount };
}
