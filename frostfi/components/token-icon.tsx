'use client';

import { useState } from 'react';

// Each coin without an icon gets a stable tint from its type, so the same coin always looks the same.
const TINTS = ['#bcd0ff', '#ffd59e', '#b9f0d6', '#ffc2cb', '#d9ccff', '#ffe59a', '#a9dcff', '#cdeeb0'];

// Lofi's own coin wears Lofi's face.
const LOFI_ICON = '/brand/lofi-head.webp';

function tint(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

export function TokenIcon({ symbol, icon, coinType, size = 28 }: { symbol: string; icon?: string; coinType?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const src = symbol?.toUpperCase() === 'LOFI' && (!icon || broken) ? LOFI_ICON : icon;
  const show = src && (src === LOFI_ICON || !broken);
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
