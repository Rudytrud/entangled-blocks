"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";

// Phone browsers (Safari, Chrome) have no wallet extension, so the usual wallet list is empty there.
// Mobile wallets connect from their own in-app browser instead: these links reopen this exact page
// inside the wallet app, where it connects normally.
const OPEN_EVENT = "qb:open-in-wallet";

function isMobile() {
  return typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/** Opens the wallet picker, or on a phone with no wallet available, the "open in wallet app" sheet. */
export function useConnectWallet() {
  const { wallets } = useWallet();
  const { setVisible } = useWalletModal();
  return useCallback(() => {
    const found = wallets.some((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);
    if (!found && isMobile()) window.dispatchEvent(new Event(OPEN_EVENT));
    else setVisible(true);
  }, [wallets, setVisible]);
}

export function OpenInWalletSheet() {
  const [open, setOpen] = useState(false);
  const first = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, on);
    return () => window.removeEventListener(OPEN_EVENT, on);
  }, []);
  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  if (!open) return null;

  const url = encodeURIComponent(window.location.href);
  const ref = encodeURIComponent(window.location.origin);
  return (
    <div className="owallet" role="dialog" aria-modal="true" aria-labelledby="owallet-title" onClick={() => setOpen(false)}>
      <div className="owallet-card" onClick={(e) => e.stopPropagation()}>
        <h2 id="owallet-title" className="owallet-title">Open in your wallet app</h2>
        <p className="owallet-text">
          Phone browsers can&apos;t connect to wallets. Open this page in your wallet&apos;s browser and it will connect there.
        </p>
        <a ref={first} className="btn btn-primary owallet-btn" href={`https://phantom.app/ul/browse/${url}?ref=${ref}`}>
          Open in Phantom
        </a>
        <a className="btn btn-ghost owallet-btn" href={`https://solflare.com/ul/v1/browse/${url}?ref=${ref}`}>
          Open in Solflare
        </a>
        <button className="owallet-close" onClick={() => setOpen(false)}>
          Not now
        </button>
      </div>
    </div>
  );
}
