import { server } from '@/lib/local';

export const revalidate = 15;

// No client JavaScript for this data at all: a plain Server Component.
export default async function Page() {
  const [stats, tokens] = await Promise.all([server.stats(), server.tokens()]);
  return (
    <>
      <p data-testid="server-pools">{stats.pools} pools</p>
      <ul>{tokens.map((t) => <li key={t.coin_type}>{t.symbol}</li>)}</ul>
    </>
  );
}
