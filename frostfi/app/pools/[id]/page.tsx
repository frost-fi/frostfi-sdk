import { PoolView } from './pool-view';
import '../pools.css';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PoolView id={id} />;
}
