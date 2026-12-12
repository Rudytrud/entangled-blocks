"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Brand } from "./Logo";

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
        <span className="dot dot-ok" aria-hidden="true" />
        <span className="tnum">{short(publicKey.toBase58())}</span>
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
  { href: "/explore", label: "Explore" },
  { href: "/generations", label: "Generations" },
  { href: "/#technology", label: "Technology" },
  { href: "/docs", label: "Docs" },
];

export function Nav({ demo = false }: { demo?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const menuBtn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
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
      const items = [menuBtn.current, ...sheet.current.querySelectorAll<HTMLElement>("a,button")].filter(Boolean) as HTMLElement[];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === items.length - 1 ? 0 : i + 1;
      e.preventDefault();
      items[next]?.focus();
    };
    window.addEventListener("keydown", k);
    const btn = menuBtn.current;
    return () => {
      window.removeEventListener("keydown", k);
      main?.removeAttribute("inert");
      foot?.removeAttribute("inert");
      document.body.style.overflow = "";
      btn?.focus();
    };
  }, [open]);

  const current = (href: string) => (href === path ? "page" : undefined);

  return (
    <>
      <header className="nav" data-scrolled={scrolled || open}>
        <div className="wrap nav-inner" style={{ height: 68 }}>
          <Link href="/" className="brand" aria-label="QBLOCKS home">
            <Brand dark />
          </Link>
          <nav className="nav-links" aria-label="Primary">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="nav-link" aria-current={current(l.href)}>
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="nav-actions">
            <span className="hide-sm">
              <WalletButton />
            </span>
            <Link href="/launch" className="btn btn-primary btn-sm hide-sm" aria-current={current("/launch")}>
              Launch a Coin
            </Link>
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
                  <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                ) : (
                  <path d="M3 7h14M3 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                )}
              </svg>
            </button>
          </div>
        </div>
        {demo && (
          <div className="demo-bar" role="note">
            <div className="wrap">
              <strong>Demo mode</strong>
              <span>Sample coins, generations and illustrative market data. Nothing here is a real transaction or quantum result.</span>
            </div>
          </div>
        )}
      </header>
      {open && (
        <div id="nav-sheet" ref={sheet} className="nav-sheet" role="dialog" aria-modal="true" aria-label="Menu">
          {[...LINKS, { href: "/launch", label: "Launch" }].map((l) => (
            <Link key={l.href} href={l.href} className="sheet-link" onClick={() => setOpen(false)}>
              {l.label}
            </Link>
          ))}
          <div className="sheet-actions">
            <Link href="/launch" className="btn btn-primary" onClick={() => setOpen(false)}>
              Launch a Coin
            </Link>
            <WalletButton className="btn btn-ghost" />
          </div>
        </div>
      )}
    </>
  );
}
