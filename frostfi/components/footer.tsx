import Link from 'next/link';
import { Logo } from './logo';

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <Logo size={24} />
        <nav>
          <Link href="/swap">Swap</Link>
          <Link href="/pools">Pools</Link>
          <Link href="/portfolio">Portfolio</Link>
        </nav>
        <span className="footer-note">Powered by YetiSwap · Built on Sui</span>
      </div>
    </footer>
  );
}
