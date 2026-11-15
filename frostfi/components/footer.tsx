import Link from 'next/link';
import { Logo } from './logo';

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <Logo size={40} />
        <nav>
          <Link href="/swap">Swap</Link>
          <Link href="/pools">Pools</Link>
          <Link href="/portfolio">Portfolio</Link>
        </nav>
        <span className="mute footer-note">Built on Sui</span>
      </div>
    </footer>
  );
}
