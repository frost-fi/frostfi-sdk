'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NETWORK } from '@/lib/env';
import { ConnectButton } from './connect';
import { Folder, Home, SwapIcon, Drop } from './icons';
import { Logo } from './logo';

const LINKS = [
  { href: '/swap', label: 'Swap', icon: SwapIcon },
  { href: '/pools', label: 'Pools', icon: Drop },
  { href: '/portfolio', label: 'Portfolio', icon: Folder },
];

export function Header() {
  const path = usePathname();
  const active = (href: string) => (path === href || path.startsWith(`${href}/`) ? 'page' : undefined);
  return (
    <>
      <header className="header">
        <Link href="/" aria-label="FrostFi home">
          <Logo />
        </Link>
        <nav className="nav">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={active(l.href)}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="header-right">
          <span className="net-pill">
            <i /> Sui {NETWORK === 'mainnet' ? '' : NETWORK}
          </span>
          <ConnectButton />
        </div>
      </header>
      <nav className="tabbar">
        <Link href="/" aria-current={path === '/' ? 'page' : undefined}>
          <Home size={20} />
          Home
        </Link>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} aria-current={active(l.href)}>
            <l.icon size={20} />
            {l.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
