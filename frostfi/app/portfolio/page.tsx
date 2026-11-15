import type { Metadata } from 'next';
import { PortfolioView } from './portfolio-view';
import '../pools/pools.css';
import './portfolio.css';

export const metadata: Metadata = { title: 'Portfolio' };

export default function Page() {
  return <PortfolioView />;
}
