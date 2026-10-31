'use client';

import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { YetiSwapProvider, type ExecuteTransaction } from '@yetiswap/react';
import type { YetiSwapConfig } from '@yetiswap/sdk';
import { useMemo, type ReactNode } from 'react';

// A throwaway key on a local chain. A real app passes dapp-kit's signAndExecuteTransaction here instead.
export function Providers({ config, apiUrl, grpcUrl, walletKey, children }: { config: YetiSwapConfig; apiUrl: string; grpcUrl: string; walletKey: string; children: ReactNode }) {
  const { execute, account } = useMemo(() => {
    const signer = Ed25519Keypair.fromSecretKey(walletKey);
    const client = new SuiGrpcClient({ network: 'localnet', baseUrl: grpcUrl });
    const send: ExecuteTransaction = async (transaction) => {
      transaction.setSender(signer.toSuiAddress());
      const result = await client.signAndExecuteTransaction({ signer, transaction });
      if (result.$kind === 'FailedTransaction') throw new Error(JSON.stringify(result.FailedTransaction.status));
      return { digest: result.Transaction.digest };
    };
    return { execute: send, account: signer.toSuiAddress() };
  }, [grpcUrl, walletKey]);
  return <YetiSwapProvider config={config} apiUrl={apiUrl} network="localnet" grpcUrl={grpcUrl} account={account} execute={execute}>{children}</YetiSwapProvider>;
}
