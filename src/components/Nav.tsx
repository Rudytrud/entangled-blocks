"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Wordmark } from "./Logo";

function short(a: string) {
  return `${a.slice(0, 4)}…${a.slice(-4)}`;
}

export function WalletButton({ className = "btn btn-ghost btn-sm" }: { className?: string }) {
  const { publicKey, disconnect, connecting } = useWallet();
  const { setVisible } = useWalletModal();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <span className={className} aria-hidden="true">Connect wallet</span>;
  if (publicKey) {
    return (
      <button className={className} onClick={() => disconnect()} title="Disconnect wallet">
        <span className="dot dot-live" aria-hidden="true" />
        <span className="mono">{short(publicKey.toBase58())}</span>
        <span className="sr-only">Disconnect wallet</span>
      </button>
    );
  }
  return (
    <button className={className} onClick={() => setVisible(true)} disabled={connecting}>
      {connecting ? "Connecting…" : "Connect wallet"}
    </button>
  );
}

const LINKS = [
  { href: "/#explore", label: "Explore" },
  { href: "/#how", label: "How it works" },
  { href: "/launch", label: "Launch" },
];

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const menuBtn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const main = document.getElementById("main");
    const foot = document.querySelector("footer");
    main?.setAttribute("inert", "");
    foot?.setAttribute("inert", "");
    document.body.style.overflow = "hidden";
    sheet.current?.querySelector<HTMLElement>("a,button")?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setOpen(false);
      if (e.key !== "Tab" || !sheet.current) return;
      // Keep focus inside the menu and its toggle.
      const items = [menuBtn.current, ...sheet.current.querySelectorAll<HTMLElement>("a,button")].filter(Boolean) as HTMLElement[];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === items.length - 1 ? 0 : i + 1;
      e.preventDefault();
      items[next]?.focus();
    };
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("keydown", k);
      main?.removeAttribute("inert");
      foot?.removeAttribute("inert");
      document.body.style.overflow = "";
      menuBtn.current?.focus();
    };
  }, [open]);

  return (
    <>
      <header className="nav" data-scrolled={scrolled || open || path !== "/"}>
        <div className="wrap nav-inner">
          <Link href="/" className="brand" aria-label="Entangled Blocks home">
            <Wordmark />
          </Link>
          <nav className="nav-links" aria-label="Primary">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="nav-link" aria-current={path === l.href ? "page" : undefined}>
                {l.label}
              </Link>
            ))}
            <span style={{ width: 8 }} />
            <WalletButton />
          </nav>
          <button
            ref={menuBtn}
            className="nav-menu-btn"
            aria-expanded={open}
            aria-controls="nav-sheet"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              {open ? (
                <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="1.5" />
              ) : (
                <path d="M2 7h16M2 13h16" stroke="currentColor" strokeWidth="1.5" />
              )}
            </svg>
          </button>
        </div>
      </header>
      {open && (
        <div id="nav-sheet" ref={sheet} className="nav-sheet" role="dialog" aria-modal="true" aria-label="Menu">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)}>
              {l.label}
            </Link>
          ))}
          <div style={{ marginTop: "1.5rem" }}>
            <WalletButton className="btn btn-primary" />
          </div>
        </div>
      )}
    </>
  );
}
