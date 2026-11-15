'use client';

// A wallet for the local stack only: it signs with the funded key that backend/e2e/run.py --serve writes, so the
// whole app can be used end to end without a browser extension. It is never registered on a public network.

import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { Transaction } from '@mysten/sui/transactions';
import { getWallets, ReadonlyWalletAccount, type Wallet } from '@mysten/wallet-standard';

export const DEV_WALLET_NAME = 'Local dev wallet';

const ICON =
  'data:image/svg+xml;base64,' +
  (typeof btoa === 'function'
    ? btoa(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0d1626"/><path d="M16 6v20M7.3 11l17.4 10M7.3 21l17.4-10" stroke="#9fe4ff" stroke-width="2.4" stroke-linecap="round"/></svg>',
      )
    : '');

export function registerDevWallet(secretKey: string, client: SuiGrpcClient): () => void {
  const wallets = getWallets();
  if (wallets.get().some((w) => w.name === DEV_WALLET_NAME)) return () => {};
  const keypair = Ed25519Keypair.fromSecretKey(secretKey);
  const account = new ReadonlyWalletAccount({
    address: keypair.toSuiAddress(),
    publicKey: keypair.getPublicKey().toSuiBytes(),
    chains: ['sui:localnet'],
    features: ['sui:signTransaction', 'sui:signAndExecuteTransaction', 'sui:signPersonalMessage'],
  });

  const sign = async (input: { transaction: { toJSON: () => Promise<string> } }) => {
    const transaction = Transaction.from(await input.transaction.toJSON());
    transaction.setSenderIfNotSet(account.address);
    return transaction.sign({ client, signer: keypair });
  };

  const wallet = {
    version: '1.0.0' as const,
    name: DEV_WALLET_NAME,
    icon: ICON as `data:image/svg+xml;base64,${string}`,
    chains: ['sui:localnet'] as const,
    get accounts() {
      return [account];
    },
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
      'standard:events': { version: '1.0.0', on: () => () => {} },
      'sui:signPersonalMessage': {
        version: '1.1.0',
        signPersonalMessage: async ({ message }: { message: Uint8Array }) => keypair.signPersonalMessage(message),
      },
      'sui:signTransaction': { version: '2.0.0', signTransaction: sign },
      'sui:signAndExecuteTransaction': {
        version: '2.0.0',
        signAndExecuteTransaction: async (input: { transaction: { toJSON: () => Promise<string> } }) => {
          const { bytes, signature } = await sign(input);
          const result = await client.core.executeTransaction({
            transaction: Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)),
            signatures: [signature],
          });
          const tx = result.Transaction ?? result.FailedTransaction;
          return { bytes, signature, digest: tx!.digest, effects: '' };
        },
      },
    },
  } as unknown as Wallet;

  return wallets.register(wallet);
}
