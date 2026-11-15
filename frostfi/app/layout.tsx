import type { Metadata, Viewport } from 'next';
import { Funnel_Display, Funnel_Sans, Geist_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { createServerApi } from '@yetiswap/react/server';
import type { YetiSwapConfig } from '@yetiswap/sdk';
import { ConnectProvider } from '@/components/connect';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { Snowflake } from '@/components/logo';
import { API_URL } from '@/lib/env';
import { Providers } from './providers';
import './globals.css';
import './app.css';

const display = Funnel_Display({ subsets: ['latin'], variable: '--f-display', weight: ['400', '500', '600', '700'] });
const body = Funnel_Sans({ subsets: ['latin'], variable: '--f-body', weight: ['400', '500', '600', '700'] });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--f-mono', weight: ['400', '500', '600'] });

export const metadata: Metadata = {
  title: { default: 'FrostFi', template: '%s · FrostFi' },
  description: 'Swap, provide liquidity and track your positions on Sui.',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#05080f', width: 'device-width', initialScale: 1 };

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
            <Snowflake size={56} />
            <h1 className="display">FrostFi is warming up</h1>
            <p className="dim">The FrostFi backend at {API_URL} isn&apos;t answering. Try again in a moment.</p>
          </main>
        )}
      </body>
    </html>
  );
}
