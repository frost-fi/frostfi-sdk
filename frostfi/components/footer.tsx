import Link from 'next/link';
import { FrostMark } from './logo';

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-top">
        <div className="footer-brand">
          <FrostMark size={28} />
          <p className="dim">Dynamic-fee concentrated liquidity on Sui.</p>
        </div>
        <nav className="footer-cols">
          <div>
            <span className="tag">Trade</span>
            <Link href="/swap">YetiSwap</Link>
            <Link href="/pools">Pools</Link>
            <Link href="/portfolio">Portfolio</Link>
          </div>
          <div>
            <span className="tag">Network</span>
            <a href="https://sui.io" target="_blank" rel="noreferrer">Sui</a>
            <a href="https://suiscan.xyz" target="_blank" rel="noreferrer">Explorer</a>
          </div>
        </nav>
      </div>
      <div className="footer-word" aria-hidden="true">FrostFi</div>
    </footer>
  );
}
