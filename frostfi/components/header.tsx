'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { DEMO, NETWORK } from '@/lib/env';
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
  const hidden = useAutoHide();
  const active = (href: string) => (path === href || path.startsWith(`${href}/`) ? 'page' : undefined);
  return (
    <>
      <header className={`header${path === '/' ? ' on-hero' : ''}${hidden ? ' tucked' : ''}`}>
        <div className="header-bar">
          <Link href="/" aria-label="FrostFi home">
            <Logo />
          </Link>
          <nav className="nav">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} aria-current={active(l.href)}>
                {l.label}
                <span className="nav-chip"><l.icon size={13} /></span>
              </Link>
            ))}
          </nav>
          <div className="header-right">
            <span className="net-pill">
              <i /> {DEMO ? 'DEMO · SIMULATED' : `SUI ${NETWORK.toUpperCase()}`}
            </span>
            <ConnectButton />
          </div>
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

/** Tucks the header away while scrolling down; brings it back on the way up or once scrolling stops. */
function useAutoHide() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - last;
      last = y;
      if (y < 80) setHidden(false);
      else if (delta > 4) setHidden(true);
      else if (delta < -4) setHidden(false);
      clearTimeout(idle);
      idle = setTimeout(() => setHidden(false), 450);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      clearTimeout(idle);
    };
  }, []);
  return hidden;
}
