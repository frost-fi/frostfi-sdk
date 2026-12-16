'use client';

import { QueryClient, QueryClientProvider, isServer } from '@tanstack/react-query';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import type { Transaction } from '@mysten/sui/transactions';
import { FrostFiApi, FrostFiSDK } from '@frostfi/sdk';
import type { FrostFiConfig } from '@frostfi/sdk';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

/** Signs and sends a transaction. Any wallet fits: dapp-kit, a keypair, or a test double. */
export type ExecuteTransaction = (transaction: Transaction) => Promise<{ digest: string }>;

export interface FrostFiContextValue {
  sdk: FrostFiSDK;
  api: FrostFiApi;
  /** The connected wallet's address, if there is one. */
  account?: string;
  execute?: ExecuteTransaction;
}

const Context = createContext<FrostFiContextValue | undefined>(undefined);

export interface FrostFiProviderProps {
  /** Fetch this on the server with createServerApi(url).config(), so the browser never waits for it. */
  config: FrostFiConfig;
  apiUrl: string;
  network: 'mainnet' | 'testnet' | 'devnet' | 'localnet';
  grpcUrl: string;
  account?: string;
  execute?: ExecuteTransaction;
  /** Pass your own if the app already has one, so both share a cache. */
  queryClient?: QueryClient;
  children: ReactNode;
}

let browserClient: QueryClient | undefined;

function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: false } } });
}

// One per request on the server, so users can never see each other's data. One for the tab in the browser, so a
// re-render during Suspense doesn't throw the cache away.
function getQueryClient(): QueryClient {
  if (isServer) return createQueryClient();
  browserClient ??= createQueryClient();
  return browserClient;
}

export function FrostFiProvider({ config, apiUrl, network, grpcUrl, account, execute, queryClient, children }: FrostFiProviderProps) {
  const base = useMemo(() => {
    const api = new FrostFiApi(apiUrl);
    const client = new SuiGrpcClient({ network, baseUrl: grpcUrl });
    return { api, sdk: new FrostFiSDK({ client, config, api }) };
  }, [config, apiUrl, network, grpcUrl]);
  const value = useMemo(() => ({ ...base, account, execute }), [base, account, execute]);
  return (
    <QueryClientProvider client={queryClient ?? getQueryClient()}>
      <Context.Provider value={value}>{children}</Context.Provider>
    </QueryClientProvider>
  );
}

export function useFrostFi(): FrostFiContextValue {
  const value = useContext(Context);
  if (!value) throw new Error('useFrostFi needs a FrostFiProvider above it');
  return value;
}
