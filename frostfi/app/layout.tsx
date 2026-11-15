import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono, Gluten } from 'next/font/google';
import type { ReactNode } from 'react';
import { createServerApi } from '@yetiswap/react/server';
import type { YetiSwapConfig } from '@yetiswap/sdk';
import { ConnectProvider } from '@/components/connect';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { FrostMark } from '@/components/logo';
import { API_URL, DEMO } from '@/lib/env';
import { CONFIG } from '@/lib/demo-data';
import { Providers } from './providers';
import './globals.css';
import './app.css';

const sans = Geist({ subsets: ['latin'], variable: '--f-sans' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--f-mono' });
// Lofi's lettering, used only on YetiSwap.
const lofi = Gluten({ subsets: ['latin'], variable: '--f-lofi', weight: ['600', '800'] });

export const metadata: Metadata = {
  title: { default: 'FrostFi', template: '%s · FrostFi' },
  description: 'FrostFi is a dynamic-fee concentrated-liquidity AMM on Sui. Deeper books for traders, more yield for LPs.',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#000000', width: 'device-width', initialScale: 1 };

export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  let config: YetiSwapConfig | undefined;
  try {
    config = DEMO
      ? { clmmPackage: CONFIG.clmm_package, integratePackage: CONFIG.integrate_package, globalConfig: CONFIG.global_config, pools: CONFIG.pools, partners: CONFIG.partners, rewarderVault: CONFIG.rewarder_vault }
      : await createServerApi(API_URL).config();
  } catch {
    config = undefined;
  }
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${lofi.variable}`}>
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
            <FrostMark size={56} />
            <h1>FrostFi is warming up</h1>
            <p className="dim">The FrostFi backend at {API_URL} isn&apos;t answering. Try again in a moment.</p>
          </main>
        )}
      </body>
    </html>
  );
}
