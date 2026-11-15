'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Alert, Check, Close, External } from './icons';

type Kind = 'success' | 'error' | 'pending';
interface Toast { id: number; kind: Kind; title: string; body?: string; href?: string }
type Push = (t: Omit<Toast, 'id'>, id?: number) => number;

const Ctx = createContext<{ push: Push; dismiss: (id: number) => void } | undefined>(undefined);
let next = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const push = useCallback<Push>(
    (t, id = next++) => {
      setToasts((all) => [...all.filter((x) => x.id !== id), { ...t, id }].slice(-4));
      if (t.kind !== 'pending') setTimeout(() => dismiss(id), t.kind === 'error' ? 9000 : 6000);
      return id;
    },
    [dismiss],
  );
  return (
    <Ctx.Provider value={{ push, dismiss }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            <span style={{ marginTop: 1, color: t.kind === 'success' ? 'var(--up)' : t.kind === 'error' ? 'var(--down)' : 'var(--ice)' }}>
              {t.kind === 'pending' ? <span className="spinner" /> : t.kind === 'success' ? <Check /> : <Alert />}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>{t.title}</b>
              {t.body && <p>{t.body}</p>}
              {t.href && (
                <a href={t.href} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', gap: 4, alignItems: 'center', marginTop: 6, color: 'var(--ice)', fontSize: 13 }}>
                  View transaction <External size={13} />
                </a>
              )}
            </div>
            <button className="icon-btn" style={{ width: 24, height: 24, marginTop: -2 }} onClick={() => dismiss(t.id)} aria-label="Dismiss">
              <Close size={14} />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useToast needs a ToastProvider');
  return ctx;
}
