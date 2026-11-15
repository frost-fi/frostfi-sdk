import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Gluten, Nunito } from 'next/font/google';
import type { ReactNode } from 'react';
import { createServerApi } from '@yetiswap/react/server';
import type { YetiSwapConfig } from '@yetiswap/sdk';
import { ConnectProvider } from '@/components/connect';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { LofiHead } from '@/components/logo';
import { API_URL } from '@/lib/env';
import { Providers } from './providers';
import './globals.css';
import './app.css';

const display = Gluten({ subsets: ['latin'], variable: '--f-display', weight: ['500', '600', '700', '800'] });
const body = Nunito({ subsets: ['latin'], variable: '--f-body', weight: ['500', '600', '700', '800'] });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--f-mono', weight: ['400', '500', '600'] });

export const metadata: Metadata = {
  title: { default: 'FrostFi', template: '%s · FrostFi' },
  description: 'Swap, provide liquidity and track your positions on Sui.',
  icons: { icon: '/brand/lofi-head.png', apple: '/brand/lofi-head.png' },
};

export const viewport: Viewport = { themeColor: '#b9d9fa', width: 'device-width', initialScale: 1 };

export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  let config: YetiSwapConfig | undefined;
  try {
    config = await createServerApi(API_URL).config();
  } catch {
    config = undefined;
  }
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        {config ? (
          <Providers config={config}>
            <ConnectProvider>
              <div className="shell">
                <Header />
                {children}
                <Footer />
              </div>
            </ConnectProvider>
          </Providers>
        ) : (
          <main className="offline">
            <LofiHead size={120} />
            <h1 className="inked">FrostFi is warming up</h1>
            <p className="dim">The FrostFi backend at {API_URL} isn&apos;t answering. Try again in a moment.</p>
          </main>
        )}
      </body>
    </html>
  );
}
