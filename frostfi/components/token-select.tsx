'use client';

import type { ApiToken } from '@yetiswap/sdk';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { amount, short, usd } from '@/lib/format';
import { norm, useBalances, useRecentTokens, useTokenList } from '@/lib/hooks';
import { Check, Chevron, Clock, Copy, Search } from './icons';
import { Modal } from './modal';
import { TokenIcon } from './token-icon';
import { useToast } from './toast';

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

interface Row { t: ApiToken; raw: bigint; value: number }

/** A Uniswap-style token picker: search, recents, your balances first, keyboard navigation. */
export function TokenSelect({ onSelect, onClose, exclude, selected }: { onSelect: (t: ApiToken) => void; onClose: () => void; exclude?: string; selected?: string }) {
  const { tokens, byType, loading } = useTokenList();
  const balances = useBalances();
  const [recent, setRecent] = useRecentTokens();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const { push } = useToast();
  useEffect(() => input.current?.focus(), []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const bal = balances.data ?? {};
    const all: Row[] = tokens
      .filter((t) => !q || t.symbol.toLowerCase().includes(q) || t.name.toLowerCase().includes(q) || norm(t.coin_type).toLowerCase().includes(q))
      .map((t) => {
        const raw = bal[norm(t.coin_type)] ?? 0n;
        const value = t.price_usd != null && t.decimals != null ? (Number(raw) / 10 ** t.decimals) * t.price_usd : 0;
        return { t, raw, value };
      });
    // Exact symbol matches float to the top of a search.
    const exact = (r: Row) => (q && r.t.symbol.toLowerCase() === q ? 1 : 0);
    const held = all.filter((r) => r.raw > 0n).sort((a, b) => exact(b) - exact(a) || b.value - a.value);
    const rest = all.filter((r) => r.raw === 0n).sort((a, b) => exact(b) - exact(a) || Number(b.t.verified) - Number(a.t.verified) || a.t.symbol.localeCompare(b.t.symbol));
    return { held, rest, flat: [...held, ...rest] };
  }, [tokens, query, balances.data]);

  useEffect(() => setCursor(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const isExcluded = (t: ApiToken) => exclude != null && norm(exclude) === norm(t.coin_type);
  const choose = (t: ApiToken) => {
    if (isExcluded(t)) return;
    setRecent([t.coin_type, ...recent.filter((c) => norm(c) !== norm(t.coin_type))].slice(0, 6));
    onSelect(t);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(rows.flat.length - 1, c + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    if (e.key === 'Enter' && rows.flat[cursor]) choose(rows.flat[cursor].t);
  };

  const popular = tokens.filter((t) => t.verified).slice(0, 7);
  const recents = recent.map((c) => byType.get(norm(c))).filter((t): t is ApiToken => !!t);
  let i = 0;
  const row = ({ t, raw, value }: Row) => {
    const idx = i++;
    const disabled = isExcluded(t);
    const isSelected = selected != null && norm(selected) === norm(t.coin_type);
    return (
      <button
        key={t.coin_type}
        data-i={idx}
        className={`token-row${idx === cursor ? ' cursor' : ''}`}
        disabled={disabled}
        onMouseEnter={() => setCursor(idx)}
        onClick={() => choose(t)}
      >
        <TokenIcon symbol={t.symbol} icon={t.icon_url} coinType={t.coin_type} size={38} />
        <span className="token-row-main">
          <span className="token-row-name">
            {t.name}
            {!t.verified && <span className="chip chip-warn" title="Not on the verified list. Check the coin type before trading.">Unverified</span>}
          </span>
          <span className="token-row-sub">
            <b>{t.symbol}</b>
            <span
              className="token-row-addr"
              role="button"
              tabIndex={-1}
              title="Copy coin type"
              onClick={(e) => {
                e.stopPropagation();
                void navigator.clipboard?.writeText(t.coin_type);
                push({ kind: 'success', title: `${t.symbol} coin type copied` });
              }}
            >
              {short(t.coin_type.split('::')[0], 6, 4)} <Copy size={11} />
            </span>
          </span>
        </span>
        <span className="token-row-right">
          {isSelected ? (
            <Check size={18} className="token-row-check" />
          ) : raw > 0n ? (
            <>
              <span className="mono">{value > 0 ? usd(value) : amount(raw, t.decimals, 6)}</span>
              <span className="mono mute">{amount(raw, t.decimals, 6)}</span>
            </>
          ) : t.price_usd != null ? (
            <span className="mono mute">{usd(t.price_usd)}</span>
          ) : null}
        </span>
      </button>
    );
  };

  return (
    <Modal title="Select a token" onClose={onClose} className="token-modal">
      <div className="token-modal-top">
        <label className="field token-search">
          <Search size={17} className="mute" />
          <input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} placeholder="Search tokens or paste a coin type" spellCheck={false} />
          {query && <button className="token-search-clear" onClick={() => setQuery('')} aria-label="Clear search">✕</button>}
        </label>
        {!query && (
          <div className="token-chips">
            {popular.map((t) => (
              <button key={t.coin_type} className="token-pill" disabled={isExcluded(t)} onClick={() => choose(t)}>
                <TokenIcon symbol={t.symbol} icon={t.icon_url} coinType={t.coin_type} size={22} />
                {t.symbol}
              </button>
            ))}
          </div>
        )}
      </div>
      <div ref={list} className="token-list">
        {loading && Array.from({ length: 6 }, (_, k) => <div key={k} className="token-row"><span className="skeleton" style={{ width: 38, height: 38, borderRadius: '50%' }} /><span className="skeleton" style={{ width: 140, height: 14 }} /></div>)}
        {!query && recents.length > 0 && (
          <>
            <div className="token-section"><Clock size={13} /> Recent</div>
            <div className="token-recents">
              {recents.map((t) => (
                <button key={t.coin_type} className="token-pill" disabled={isExcluded(t)} onClick={() => choose(t)}>
                  <TokenIcon symbol={t.symbol} icon={t.icon_url} coinType={t.coin_type} size={20} />
                  {t.symbol}
                </button>
              ))}
            </div>
          </>
        )}
        {rows.held.length > 0 && <div className="token-section">Your tokens</div>}
        {rows.held.map(row)}
        {rows.rest.length > 0 && <div className="token-section">{query ? 'Search results' : 'All tokens'}</div>}
        {rows.rest.map(row)}
        {!loading && rows.flat.length === 0 && (
          <div className="empty" style={{ padding: '36px 16px' }}>
            <h3>No results</h3>
            <p>No token matches “{query}”. Paste the full coin type to find any token.</p>
          </div>
        )}
      </div>
      <div className="token-modal-foot mono">
        <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
        <span><kbd>↵</kbd> select</span>
        <span><kbd>esc</kbd> close</span>
      </div>
    </Modal>
  );
}
