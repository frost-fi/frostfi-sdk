import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServerApi } from '@yetiswap/react/server';

// Written by backend/e2e/run.py --serve. A real app reads these from its environment.
export const local = JSON.parse(readFileSync(join(process.cwd(), '../../playground/public/localnet.json'), 'utf8')) as {
  api: string;
  grpc: string;
  walletKey: string;
  wallet: string;
  coins: Record<string, string>;
};

export const server = createServerApi(local.api);
