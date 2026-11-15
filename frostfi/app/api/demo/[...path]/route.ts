// The demo backend: answers the same routes as the YetiSwap API, from the seeded market in lib/demo-data.
import type { CandleInterval } from '@yetiswap/sdk';
import * as d from '@/lib/demo-data';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function answer(path: string[], q: URLSearchParams, body: Record<string, unknown>) {
  const [a, b, c] = path;
  const num = (k: string) => (q.get(k) != null ? Number(q.get(k)) : undefined);
  switch (a) {
    case 'config': return d.CONFIG;
    case 'general_stats': return d.stats();
    case 'stats': return { days: d.dailyStats(num('days')) };
    case 'tokens':
      return { tokens: Object.values(d.TOKENS) };
    case 'swaps': return { swaps: d.accountSwaps(num('limit')) };
    case 'positions':
      if (b === 'by_account') return { positions: q.get('account') === d.DEMO_ACCOUNT ? d.positions() : [] };
      return d.positions().find((p) => p.id === c) ?? null;
    case 'pools':
      switch (b) {
        case 'list': return { pools: d.listPools(body as Parameters<typeof d.listPools>[0]) };
        case 'by_coins': return { pools: d.poolsByCoins(String(body.coin_a), String(body.coin_b)) };
        case 'by_address': return d.poolById(c) ?? null;
        case 'candles': return { candles: d.candles(c, (q.get('interval') ?? '15m') as CandleInterval, num('limit'), q.get('invert') === 'true') };
        case 'history': return { days: d.poolHistory(c, num('days')) };
        case 'liquidity': return d.depth(c);
        case 'swaps': return { swaps: d.poolSwaps(c, num('limit')) };
        case 'fee_history': return { history: d.feeHistory(c, num('limit')) };
      }
  }
  return undefined;
}

async function handle(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const url = new URL(req.url);
  const body = req.method === 'POST' ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
  const out = answer(path, url.searchParams, body);
  if (out === undefined) return json({ error: 'not found' }, 404);
  if (out === null) return json({ error: 'not found' }, 404);
  return json(out);
}

export { handle as GET, handle as POST };
