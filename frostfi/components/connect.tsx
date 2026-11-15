'use client';

import { useConnectWallet, useCurrentWallet, useDisconnectWallet, useWallets } from '@mysten/dapp-kit';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { demoWallet, useAccount } from '@/lib/chain';
import { DEMO, objectUrl } from '@/lib/env';
import { FrostMark } from './logo';
import { short } from '@/lib/format';
import { Chevron, Copy, External, Flip, Logout } from './icons';
import { Modal } from './modal';
import { useToast } from './toast';

const INSTALL = [
  { name: 'Slush', url: 'https://slush.app' },
  { name: 'Phantom', url: 'https://phantom.com' },
  { name: 'Suiet', url: 'https://suiet.app' },
];

const Ctx = createContext<() => void>(() => {});
/** Opens the wallet picker from anywhere, such as a "Connect wallet" button inside the swap card. */
export const useConnectModal = () => useContext(Ctx);

export function ConnectProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Ctx.Provider value={() => setOpen(true)}>
      {children}
      {open && <WalletModal onClose={() => setOpen(false)} />}
    </Ctx.Provider>
  );
}

function WalletModal({ onClose }: { onClose: () => void }) {
  const wallets = useWallets();
  const { mutate: connect, isPending, variables } = useConnectWallet();
  const [error, setError] = useState<string>();
  const [demoBusy, setDemoBusy] = useState(false);
  if (DEMO) {
    return (
      <Modal title="Connect a wallet" onClose={onClose} width={400}>
        <div style={{ padding: '6px 14px 18px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button
            className="wallet-row"
            disabled={demoBusy}
            onClick={() => {
              setDemoBusy(true);
              setTimeout(() => { demoWallet.connect(); onClose(); }, 700);
            }}
          >
            <span className="wallet-demo-icon"><FrostMark size={22} /></span>
            <span style={{ flex: 1, textAlign: 'left' }}>
              <span style={{ display: 'block', fontWeight: 500 }}>Demo wallet</span>
              <span className="mute" style={{ fontSize: 12 }}>Funded with test balances</span>
            </span>
            {demoBusy ? <span className="spinner" /> : <span className="chip chip-ice">Demo</span>}
          </button>
          {['Slush', 'Phantom', 'Suiet'].map((name) => (
            <div key={name} className="wallet-row" style={{ opacity: 0.45 }}>
              <span className="tok" style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--panel-3)', color: 'var(--dim)' }}>{name[0]}</span>
              <span style={{ flex: 1, fontWeight: 500 }}>{name}</span>
              <span className="chip">At launch</span>
            </div>
          ))}
          <p className="mute" style={{ fontSize: 12, margin: '12px 8px 0' }}>
            This is a preview of FrostFi with simulated markets. Nothing here touches a real chain or real funds.
          </p>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Connect a wallet" onClose={onClose} width={400}>
      <div style={{ padding: '6px 14px 18px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {wallets.map((wallet) => {
          const busy = isPending && variables?.wallet.name === wallet.name;
          return (
            <button
              key={wallet.name}
              className="wallet-row"
              disabled={isPending}
              onClick={() => {
                setError(undefined);
                connect({ wallet }, { onSuccess: onClose, onError: (e) => setError(e.message) });
              }}
            >
              <img src={wallet.icon} alt="" width={36} height={36} style={{ borderRadius: 10 }} />
              <span style={{ flex: 1, textAlign: 'left', fontWeight: 600 }}>{wallet.name}</span>
              {busy ? <span className="spinner" /> : <span className="chip">Detected</span>}
            </button>
          );
        })}
        {wallets.length === 0 && (
          <>
            <p className="dim" style={{ margin: '4px 8px 10px', fontSize: 14 }}>No Sui wallet found in this browser. Install one, then refresh.</p>
            {INSTALL.map((w) => (
              <a key={w.name} className="wallet-row" href={w.url} target="_blank" rel="noreferrer">
                <span className="tok" style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--panel-3)', color: 'var(--ice)' }}>{w.name[0]}</span>
                <span style={{ flex: 1, fontWeight: 600 }}>{w.name}</span>
                <External size={15} className="dim" />
              </a>
            ))}
          </>
        )}
        {error && <p style={{ color: 'var(--down)', fontSize: 13, margin: '8px 8px 0' }}>{error}</p>}
        <p className="mute" style={{ fontSize: 12, margin: '12px 8px 0' }}>
          FrostFi never holds your funds. Every transaction is shown in your wallet before you sign it.
        </p>
      </div>
    </Modal>
  );
}

export function ConnectButton() {
  const address = useAccount();
  const open = useConnectModal();
  const { isConnecting } = useCurrentWallet();
  if (!address) {
    return (
      <button className="btn btn-ice" onClick={open} disabled={isConnecting}>
        {isConnecting ? <span className="spinner" /> : null}
        Connect
      </button>
    );
  }
  return <AccountMenu address={address} />;
}

export function Avatar({ address, size = 22 }: { address: string; size?: number }) {
  const h = parseInt(address.slice(2, 8), 16) % 360;
  return (
    <span
      style={{
        width: size, height: size, borderRadius: '50%', flex: 'none', display: 'inline-block',
        background: `conic-gradient(from ${h}deg, hsl(${h} 80% 78%), hsl(${(h + 60) % 360} 70% 60%), hsl(${(h + 140) % 360} 80% 75%), hsl(${h} 80% 78%))`,
      }}
    />
  );
}

function AccountMenu({ address }: { address: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { mutate: disconnect } = useDisconnectWallet();
  const { currentWallet } = useCurrentWallet();
  const { push } = useToast();
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  const explorer = objectUrl(address)?.replace('/object/', '/account/');
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} style={{ paddingLeft: 10, gap: 8 }}>
        <Avatar address={address} />
        <span className="mono" style={{ fontWeight: 500 }}>{short(address, 6, 4)}</span>
        <Chevron size={15} className="dim" />
      </button>
      {open && (
        <div className="popover" style={{ right: 0, top: 48, width: 260, padding: 8 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 10px 12px' }}>
            <Avatar address={address} size={34} />
            <div style={{ minWidth: 0 }}>
              <div className="mono" style={{ fontSize: 14 }}>{short(address, 8, 6)}</div>
              <div className="mute" style={{ fontSize: 12 }}>{DEMO ? 'Demo wallet' : currentWallet?.name}</div>
            </div>
          </div>
          <MenuItem
            onClick={() => {
              void navigator.clipboard.writeText(address);
              push({ kind: 'success', title: 'Address copied' });
              setOpen(false);
            }}
          >
            <Copy size={16} /> Copy address
          </MenuItem>
          {explorer && (
            <a className="menu-item" href={explorer} target="_blank" rel="noreferrer">
              <External size={16} /> View on explorer
            </a>
          )}
          {DEMO && (
            <MenuItem onClick={() => { demoWallet.reset(); push({ kind: 'success', title: 'Demo balances reset' }); setOpen(false); }}>
              <Flip size={16} /> Reset demo balances
            </MenuItem>
          )}
          <MenuItem onClick={() => { if (DEMO) demoWallet.disconnect(); else disconnect(); setOpen(false); }}>
            <Logout size={16} /> Disconnect
          </MenuItem>
        </div>
      )}
    </div>
  );
}

function MenuItem({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button className="menu-item" onClick={onClick}>
      {children}
    </button>
  );
}
