'use client';

import { SuiClientProvider, WalletProvider, useCurrentAccount, useSignTransaction } from '@mysten/dapp-kit';
import { useAccount } from '@/lib/chain';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { fromBase64 } from '@mysten/sui/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { YetiSwapProvider, type ExecuteTransaction } from '@yetiswap/react';
import type { YetiSwapConfig } from '@yetiswap/sdk';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { registerDevWallet } from '@/lib/dev-wallet';
import { API_URL, DEMO, GRPC_URL, NETWORK, RPC_URL } from '@/lib/env';
import { ToastProvider } from '@/components/toast';

const grpc = new SuiGrpcClient({ network: NETWORK, baseUrl: GRPC_URL });
const networks = { [NETWORK]: { url: RPC_URL, network: NETWORK } };

function DevWallet() {
  useEffect(() => {
    if (NETWORK !== 'localnet' || DEMO) return;
    let unregister: (() => void) | undefined;
    let cancelled = false;
    fetch('/api/dev-wallet')
      .then((r) => (r.ok ? r.json() : undefined))
      .then((local?: { key: string }) => {
        if (local && !cancelled) unregister = registerDevWallet(local.key, grpc);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unregister?.();
    };
  }, []);
  return null;
}

function Bridge({ config, queryClient, children }: { config: YetiSwapConfig; queryClient: QueryClient; children: ReactNode }) {
  const account = useCurrentAccount();
  const address = useAccount();
  const { mutateAsync: signTransaction } = useSignTransaction();
  // The wallet signs; the transaction goes out through our own node, so every wallet behaves the same.
  const execute = useCallback<ExecuteTransaction>(
    async (transaction) => {
      if (account) transaction.setSenderIfNotSet(account.address);
      const { bytes, signature } = await signTransaction({ transaction, chain: `sui:${NETWORK}` });
      const result = await grpc.core.executeTransaction({ transaction: fromBase64(bytes), signatures: [signature] });
      if (result.FailedTransaction) {
        const { error } = result.FailedTransaction.status;
        throw new Error(error ? JSON.stringify(error) : 'the transaction failed');
      }
      return { digest: result.Transaction!.digest };
    },
    [account, signTransaction],
  );
  return (
    <YetiSwapProvider
      config={config}
      apiUrl={API_URL}
      network={NETWORK}
      grpcUrl={GRPC_URL}
      account={address}
      execute={account && !DEMO ? execute : undefined}
      queryClient={queryClient}
    >
      {children}
    </YetiSwapProvider>
  );
}

export function Providers({ config, children }: { config: YetiSwapConfig; children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: false } } }));
  return (
    <QueryClientProvider client={queryClient}>
      <SuiClientProvider networks={networks} defaultNetwork={NETWORK}>
        <WalletProvider autoConnect theme={null} preferredWallets={['Slush', 'Suiet', 'Phantom']}>
          <DevWallet />
          <Bridge config={config} queryClient={queryClient}>
            <ToastProvider>{children}</ToastProvider>
          </Bridge>
        </WalletProvider>
      </SuiClientProvider>
    </QueryClientProvider>
  );
}

export { grpc };
