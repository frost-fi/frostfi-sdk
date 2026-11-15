/** The demo build: seeded market data and a local wallet, no chain or backend needed. */
export const DEMO = process.env.NEXT_PUBLIC_DEMO === '1';

export type Network = 'mainnet' | 'testnet' | 'devnet' | 'localnet';

export const API_URL = DEMO ? '/api/demo' : process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:18081';
export const GRPC_URL = process.env.NEXT_PUBLIC_GRPC_URL || 'http://127.0.0.1:9000';
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || GRPC_URL;
export const NETWORK = (process.env.NEXT_PUBLIC_SUI_NETWORK || 'localnet') as Network;

const EXPLORER = NETWORK === 'localnet' || DEMO ? undefined : `https://suiscan.xyz/${NETWORK}`;
export const txUrl = (digest: string) => (EXPLORER ? `${EXPLORER}/tx/${digest}` : undefined);
export const objectUrl = (id: string) => (EXPLORER ? `${EXPLORER}/object/${id}` : undefined);
