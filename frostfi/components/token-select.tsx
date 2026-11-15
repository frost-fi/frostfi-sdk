'use client';

import type { ApiToken } from '@yetiswap/sdk';
import { useEffect, useMemo, useRef, useState } from 'react';
import { amount, short, usd } from '@/lib/format';
import { norm, useBalances, useTokenList } from '@/lib/hooks';
import { Chevron, Search } from './icons';
import { Modal } from './modal';
import { TokenIcon } from './token-icon';

export function TokenButton({ token, onClick }: { token?: ApiToken; onClick: () => void }) {
  return (
    <button className={`token-btn${token ? '' : ' token-btn-empty'}`} onClick={onClick}>
      {token ? (
        <>
          <TokenIcon symbol={token.symbol} icon={token.icon_url} coinType={token.coin_type} size={26} />
          <span>{token.symbol}</span>
        </>
      ) : (
        <span>Select token</span>
      )}
      <Chevron size={16} />
    </button>
  );
}

export function TokenSelect({ onSelect, onClose, exclude }: { onSelect: (t: ApiToken) => void; onClose: () => void; exclude?: string }) {
  const { tokens, loading } = useTokenList();
  const balances = useBalances();
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const bal = balances.data ?? {};
    return tokens
      .filter((t) => !q || t.symbol.toLowerCase().includes(q) || t.name.toLowerCase().includes(q) || norm(t.coin_type).includes(q))
      .map((t) => {
        const raw = bal[norm(t.coin_type)] ?? 0n;
        const value = t.price_usd != null && t.decimals != null ? (Number(raw) / 10 ** t.decimals) * t.price_usd : 0;
        return { t, raw, value };
      })
      .sort((a, b) => b.value - a.value || Number(b.raw > a.raw) - Number(b.raw < a.raw) || Number(b.t.verified) - Number(a.t.verified));
  }, [tokens, query, balances.data]);

  const popular = tokens.filter((t) => t.verified).slice(0, 6);

  return (
    <Modal title="Select a token" onClose={onClose}>
      <div style={{ padding: '4px 18px 12px' }}>
        <label className="field">
          <Search size={17} className="mute" />
          <input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, symbol or coin type" />
        </label>
        {popular.length > 0 && !query && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {popular.map((t) => (
              <button
                key={t.coin_type}
                className="token-pill"
                disabled={exclude != null && norm(exclude) === norm(t.coin_type)}
                onClick={() => onSelect(t)}
              >
                <TokenIcon symbol={t.symbol} icon={t.icon_url} coinType={t.coin_type} size={20} />
                {t.symbol}
              </button>
            ))}
          </div>
        )}
      </div>
      <div style={{ borderTop: '1px solid var(--line)', overflowY: 'auto', padding: '8px 10px 12px', minHeight: 200 }}>
        {loading && <p className="dim" style={{ padding: 16 }}>Loading tokens…</p>}
        {!loading && list.length === 0 && <p className="dim" style={{ padding: 16, textAlign: 'center' }}>No token matches “{query}”.</p>}
        {list.map(({ t, raw, value }) => {
          const disabled = exclude != null && norm(exclude) === norm(t.coin_type);
          return (
            <button key={t.coin_type} className="token-row" disabled={disabled} onClick={() => onSelect(t)}>
              <TokenIcon symbol={t.symbol} icon={t.icon_url} coinType={t.coin_type} size={36} />
              <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                  {t.symbol}
                  {!t.verified && <span className="chip chip-warn" title="Not on the verified list. Check the coin type before trading.">Unverified</span>}
                </span>
                <span className="mute" style={{ fontSize: 12.5, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t.name} · <span className="mono">{short(t.coin_type.split('::')[0], 6, 4)}</span>
                </span>
              </span>
              {raw > 0n && (
                <span style={{ textAlign: 'right' }}>
                  <span className="mono" style={{ display: 'block' }}>{amount(raw, t.decimals, 6)}</span>
                  {value > 0 && <span className="mono mute" style={{ fontSize: 12 }}>{usd(value)}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
