'use client';

import { useState } from 'react';

// Each coin without an icon gets a stable tint from its type, so the same coin always looks the same.
const TINTS = ['#a6e8ff', '#ffd59e', '#b9f5d8', '#ffb3c1', '#d4c4ff', '#ffe08a', '#9fd8ff', '#c8f1a5'];

function tint(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

export function TokenIcon({ symbol, icon, coinType, size = 28 }: { symbol: string; icon?: string; coinType?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const show = icon && !broken;
  return (
    <span className="tok" style={{ width: size, height: size, background: show ? 'var(--panel-3)' : tint(coinType ?? symbol), fontSize: Math.round(size * 0.42) }}>
      {show ? <img src={icon} alt="" onError={() => setBroken(true)} /> : (symbol || '?').slice(0, 1).toUpperCase()}
    </span>
  );
}

export function PairIcons({ a, b, size = 28 }: { a: { symbol: string; icon_url?: string; coin_type?: string }; b: { symbol: string; icon_url?: string; coin_type?: string }; size?: number }) {
  return (
    <span className="pair-icons">
      <TokenIcon symbol={a.symbol} icon={a.icon_url} coinType={a.coin_type} size={size} />
      <TokenIcon symbol={b.symbol} icon={b.icon_url} coinType={b.coin_type} size={size} />
    </span>
  );
}
