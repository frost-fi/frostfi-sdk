import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NETWORK } from '@/lib/env';

// The local stack's funded test key, for the dev wallet. Only in `next dev` against localnet: a build never serves it.
export async function GET() {
  if (process.env.NODE_ENV !== 'development' || NETWORK !== 'localnet') return new Response(null, { status: 404 });
  try {
    const local = JSON.parse(await readFile(join(process.cwd(), '../playground/public/localnet.json'), 'utf8'));
    return Response.json({ key: local.walletKey, address: local.wallet });
  } catch {
    return new Response(null, { status: 404 });
  }
}
