import { SwapForm } from './swap-form';
import { local } from '@/lib/local';

export default function Page() {
  return <SwapForm coinIn={local.coins.ALPHA!} coinOut={local.coins.BETA!} />;
}
