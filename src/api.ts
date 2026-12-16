import type { YetiSwapConfig } from './config.js';

export interface ApiToken {
  coin_type: string;
  symbol: string;
  name: string;
  decimals: number | null;
  icon_url: string;
  price_usd: number | null;
  verified: boolean;
}

export interface ApiReward {
  coin_type: string;
  symbol: string;
  decimals: number | null;
  per_day: number;
  price_usd: number | null;
  apr: number | null;
  budget_left: number;
}

export interface ApiPool {
  id: string;
  token_a: ApiToken;
  token_b: ApiToken;
  tick_spacing: number;
  fee_rate: number;
  base_fee_rate: number;
  dynamic_fee_enabled: boolean;
  sqrt_price: string;
  reserve_a: string;
  reserve_b: string;
  paused: boolean;
  url: string;
  created_at: number;
  tvl_usd: number | null;
  volume_24h_usd: number;
  fees_24h_usd: number;
  swaps_24h: number;
  fee_apr: number | null;
  reward_apr: number;
  total_apr: number | null;
  rewards: ApiReward[];
  /** Active liquidity (the contract's L at the current tick), summed from indexed positions. */
  liquidity?: string;
  /** The part of `liquidity` held by burned positions. */
  burned_liquidity?: string;
}

export interface ApiSwap {
  digest: string;
  event_seq: number;
  sender: string;
  atob: boolean;
  amount_in: string;
  amount_out: string;
  fee_amount: string;
  after_sqrt_price: string;
  volume_usd: number;
  timestamp_ms: number;
  pool_id?: string;
}

export interface ApiPosition {
  id: string;
  pool_id: string;
  owner: string;
  tick_lower: number;
  tick_upper: number;
  liquidity: string;
  status: 'open' | 'closed' | 'burned';
  opened_at: number;
  /** The transaction that opened the position. Positions opened together, like the bins of one deposit, share it. */
  group: string;
  /** Set once burned: this is the object that collects its fees and rewards. */
  burned_position_id: string | null;
  in_range: boolean;
  amount_a: string;
  amount_b: string;
  value_usd: number | null;
}

export interface ApiCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume_a: number;
  volume_b: number;
  volume_usd: number;
  trades: number;
}

export interface ApiDay {
  day: number;
  volume_usd: number;
  fees_usd: number;
  swaps: number;
  tvl_usd: number | null;
}

export interface ApiDepth {
  current_tick: number;
  active_liquidity: string;
  ticks: { tick: number; liquidity: string; price: number }[];
}

export interface ApiFeeChange {
  fee_before: number;
  fee_after: number;
  volatility: number;
  turnover: number;
  created_at: number;
}

export interface ApiGeneralStats {
  pools: number;
  tvl_usd: number;
  volume_24h_usd: number;
  fees_24h_usd: number;
  swaps_24h: number;
}

export type CandleInterval = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d';
export type PoolSort = 'volume' | 'tvl' | 'fees' | 'newest';

export interface Page {
  limit?: number;
  offset?: number;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Typed access to the YetiSwap backend. */
export class YetiSwapApi {
  private readonly baseUrl: string;
  private readonly fetcher: typeof fetch;

  // Wrapped because browsers reject window.fetch when it's called as a method of something else.
  constructor(baseUrl: string, fetcher: typeof fetch = (input, init) => fetch(input, init)) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.fetcher = fetcher;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await this.fetcher(this.baseUrl + path, init);
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(response.status, body.error ?? response.statusText);
    }
    return (await response.json()) as T;
  }

  private get<T>(path: string, query: Record<string, unknown> = {}): Promise<T> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const suffix = params.size ? `?${params}` : '';
    return this.request<T>(path + suffix);
  }

  private post<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  }

  async config(): Promise<YetiSwapConfig> {
    const raw = await this.get<Record<string, string>>('/config');
    return {
      clmmPackage: raw.clmm_package!,
      integratePackage: raw.integrate_package!,
      globalConfig: raw.global_config!,
      pools: raw.pools!,
      partners: raw.partners!,
      rewarderVault: raw.rewarder_vault!,
    };
  }

  stats = () => this.get<ApiGeneralStats>('/general_stats');

  async dailyStats(days?: number): Promise<ApiDay[]> {
    return (await this.get<{ days: ApiDay[] }>('/stats/overview', { days })).days;
  }

  async pools(options: Page & { search?: string; sort?: PoolSort; verified_only?: boolean } = {}): Promise<ApiPool[]> {
    return (await this.post<{ pools: ApiPool[] }>('/pools/list', options)).pools;
  }

  pool = (id: string) => this.get<ApiPool>(`/pools/by_address/${id}`);

  async poolsByCoins(coinA: string, coinB: string): Promise<ApiPool[]> {
    return (await this.post<{ pools: ApiPool[] }>('/pools/by_coins', { coin_a: coinA, coin_b: coinB })).pools;
  }

  async candles(pool: string, options: { interval: CandleInterval; from?: number; to?: number; limit?: number; invert?: boolean }): Promise<ApiCandle[]> {
    return (await this.get<{ candles: ApiCandle[] }>(`/pools/candles/${pool}`, options)).candles;
  }

  async poolHistory(pool: string, days?: number): Promise<ApiDay[]> {
    return (await this.get<{ days: ApiDay[] }>(`/pools/history/${pool}`, { days })).days;
  }

  depth = (pool: string) => this.get<ApiDepth>(`/pools/liquidity/${pool}`);

  async poolSwaps(pool: string, page: Page = {}): Promise<ApiSwap[]> {
    return (await this.get<{ swaps: ApiSwap[] }>(`/pools/swaps/${pool}`, { ...page })).swaps;
  }

  async accountSwaps(account: string, page: Page = {}): Promise<ApiSwap[]> {
    return (await this.get<{ swaps: ApiSwap[] }>('/swaps/by_account', { account, ...page })).swaps;
  }

  async feeHistory(pool: string, page: Page = {}): Promise<ApiFeeChange[]> {
    return (await this.get<{ history: ApiFeeChange[] }>(`/pools/fee_history/${pool}`, { ...page })).history;
  }

  async tokens(page: Page = {}): Promise<ApiToken[]> {
    return (await this.post<{ tokens: ApiToken[] }>('/tokens/list', page)).tokens;
  }

  async verifiedTokens(): Promise<ApiToken[]> {
    return (await this.get<{ tokens: ApiToken[] }>('/tokens/whitelist')).tokens;
  }

  async positions(account: string, page: Page = {}): Promise<ApiPosition[]> {
    return (await this.get<{ positions: ApiPosition[] }>('/positions/by_account', { account, ...page })).positions;
  }

  position = (id: string) => this.get<ApiPosition>(`/positions/by_address/${id}`);
}
