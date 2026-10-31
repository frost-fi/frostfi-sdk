import Link from 'next/link';
import type { ReactNode } from 'react';
import { Providers } from './providers';
import { local, server } from '@/lib/local';

export const metadata = { title: 'YetiSwap on Next.js' };

export default async function Layout({ children }: { children: ReactNode }) {
  const config = await server.config();
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui', maxWidth: 820, margin: '0 auto', padding: 20 }}>
        <nav style={{ display: 'flex', gap: 14, marginBottom: 20 }}>
          <Link href="/">Pools</Link>
          <Link href="/swap">Swap</Link>
          <Link href="/server">Server only</Link>
        </nav>
        <Providers config={config} apiUrl={local.api} grpcUrl={local.grpc} walletKey={local.walletKey}>{children}</Providers>
      </body>
    </html>
  );
}
