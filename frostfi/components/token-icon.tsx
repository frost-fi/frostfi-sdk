'use client';

import { useState } from 'react';

// Each coin without an icon gets a stable tint from its type, so the same coin always looks the same.
const TINTS = ['#2b3a67', '#4a3420', '#1d4436', '#4b2733', '#36295a', '#4a4120', '#1f3d55', '#2f4422'];

function tint(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

export function TokenIcon({ symbol, icon, coinType, size = 28 }: { symbol: string; icon?: string; coinType?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const src = icon;
  const show = !!src && !broken;
  return (
    <span className={`tok${show ? ' has-img' : ''}`} style={{ width: size, height: size, background: show ? undefined : tint(coinType ?? symbol), fontSize: Math.round(size * 0.42) }}>
      {show ? <img src={src} alt="" onError={() => setBroken(true)} /> : (symbol || '?').slice(0, 1).toUpperCase()}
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
