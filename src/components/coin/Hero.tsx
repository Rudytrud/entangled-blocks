"use client";

/* eslint-disable @next/next/no-img-element */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { coinState, seg } from "./coinState";
import { ArrowRight, BtcBadge, QuantumIcon, SolanaIcon } from "../Logo";

const CoinCanvas = dynamic(() => import("./CoinCanvas"), { ssr: false, loading: () => null });

export const LAYERS = [
  {
    key: "bitcoin",
    title: "Bitcoin",
    body: "Each new block opens a generation. Its hash is the first input.",
    icon: <BtcBadge size={26} className="icon" />,
  },
  {
    key: "quantum",
    title: "Quantum",
    body: "Bytes from a quantum random source, hashed with the block into the fingerprint.",
    icon: (
      <span className="icon" style={{ color: "#3c3530", display: "grid", placeItems: "center" }}>
        <QuantumIcon size={24} />
      </span>
    ),
  },
  {
    key: "solana",
    title: "Solana",
    body: "Coins launch on Pump.fun into whichever generation is open.",
    icon: (
      <span className="icon" style={{ display: "grid", placeItems: "center" }}>
        <SolanaIcon size={22} />
      </span>
    ),
  },
];

function detectWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function detectTier(): "high" | "low" {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const small = window.matchMedia("(max-width: 820px)").matches;
  const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  return small || weak ? "low" : "high";
}

function Poster({ hide, exploded = false }: { hide?: boolean; exploded?: boolean }) {
  const name = exploded ? "coin-exploded" : "coin-assembled";
  return (
    <picture>
      <source media="(max-width: 820px)" srcSet={`/hero/${name}-m.webp`} />
      <img className="hero-poster" data-hide={hide} src={`/hero/${name}-d.webp`} alt="" fetchPriority="high" decoding="async" />
    </picture>
  );
}

function Actions({ className = "hero-actions" }: { className?: string }) {
  return (
    <div className={className}>
      <Link href="/launch" className="btn btn-primary btn-arrow">
        Launch a Coin <ArrowRight />
      </Link>
      <Link href="/generations" className="btn btn-ghost">
        Explore Generations
      </Link>
    </div>
  );
}

function HeroText({ as = "h1" }: { as?: "h1" | "h2" }) {
  const H = as;
  return (
    <>
      <p className="eyebrow">
        BITCOIN<i>×</i>QUANTUM<i>×</i>SOLANA
      </p>
      <H className="display" id="hero-title">
        <span>A new generation.</span>
        <br />
        <span>Every Bitcoin block.</span>
      </H>
      <p className="lead">Quantum randomness connects Bitcoin blocks to unique generations of memecoins on Solana.</p>
      <Actions />
    </>
  );
}

/** Reduced motion or no WebGL: the same story told with two still renders. */
function StaticHero() {
  return (
    <>
      <section className="hero-static" aria-labelledby="hero-title">
        <div className="wrap hero-static-grid">
          <div className="hero-text">
            <HeroText />
          </div>
          <img src="/hero/coin-still.webp" alt="A gold and silver Bitcoin coin with an engraved circuit face" width={720} height={900} />
        </div>
      </section>
      <section className="wrap exploded-static" aria-labelledby="inside-title">
        <h2 className="h2" id="inside-title">Inside every generation.</h2>
        <img
          src="/hero/exploded-still.webp"
          alt="The coin taken apart: Bitcoin face, outer ring, glass layer with a quantum wave field, circuit layer and Solana rear plate"
          width={1160}
          height={700}
          style={{ marginTop: "1.5rem", borderRadius: "var(--r-lg)" }}
        />
        <ul>
          {LAYERS.map((l) => (
            <li key={l.key}>
              {l.icon}
              <h3 className="h4" style={{ marginTop: "0.5rem" }}>{l.title}</h3>
              <p className="body-copy small">{l.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export function Hero() {
  const wrap = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const actionsM = useRef<HTMLDivElement>(null);
  const chapter = useRef<HTMLDivElement>(null);
  const labels = useRef<Array<HTMLDivElement | null>>([]);
  const ticks = useRef<Array<HTMLElement | null>>([]);
  const skip = useRef<HTMLAnchorElement>(null);
  const [mode, setMode] = useState<"pending" | "3d" | "static">("pending");
  const [tier, setTier] = useState<"high" | "low">("high");
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(true);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    coinState.reduced = reduced;
    setTier(detectTier());
    setMode(!reduced && detectWebGL() ? "3d" : "static");
  }, []);

  // Pointer parallax (fine pointers only).
  useEffect(() => {
    if (mode !== "3d" || !window.matchMedia("(pointer: fine)").matches) return;
    const on = (e: PointerEvent) => {
      coinState.pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      coinState.pointerY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", on, { passive: true });
    return () => window.removeEventListener("pointermove", on);
  }, [mode]);

  // Scroll → progress. Native scrolling is never intercepted; the scene follows the scrollbar.
  useEffect(() => {
    if (mode !== "3d" || !wrap.current) return;
    gsap.registerPlugin(ScrollTrigger);
    let labelOpacity = 0;
    const st = ScrollTrigger.create({
      trigger: wrap.current,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) => {
        const p = self.progress;
        coinState.target = p;
        const out = seg(p, 0.2, 0.34);
        if (text.current) {
          text.current.style.opacity = String(1 - out);
          text.current.style.transform = `translateY(${-out * 28}px)`;
          text.current.style.visibility = out >= 0.999 ? "hidden" : "visible";
        }
        if (actionsM.current) {
          actionsM.current.style.opacity = String(1 - out);
          actionsM.current.style.visibility = out >= 0.999 ? "hidden" : "visible";
        }
        if (chapter.current) {
          const c = seg(p, 0.4, 0.52);
          chapter.current.style.opacity = String(c);
          chapter.current.style.transform = `translateY(${(1 - c) * 18}px)`;
        }
        labelOpacity = seg(p, 0.64, 0.78);
        labels.current.forEach((el, i) => {
          if (!el) return;
          const o = seg(p, 0.64 + i * 0.03, 0.76 + i * 0.03);
          el.style.opacity = String(o);
        });
        const step = p < 0.2 ? 0 : p < 0.4 ? 1 : p < 0.6 ? 2 : p < 0.8 ? 3 : 4;
        ticks.current.forEach((t, i) => t && (t.dataset.on = String(i <= step)));
        if (skip.current) {
          const show = p < 0.9;
          skip.current.style.opacity = show ? "1" : "0";
          skip.current.style.pointerEvents = show ? "auto" : "none";
          skip.current.tabIndex = show ? 0 : -1;
        }
      },
      onToggle: (self) => setActive(self.isActive || self.progress < 1),
    });
    // Labels follow the projected positions of their layers every frame.
    coinState.onAnchors = () => {
      if (labelOpacity <= 0) return;
      labels.current.forEach((el, i) => {
        if (!el) return;
        const a = coinState.anchors[i];
        el.style.transform = `translate3d(${a.x}px, ${a.y}px, 0)`;
      });
    };
    return () => {
      st.kill();
      coinState.onAnchors = null;
    };
  }, [mode]);

  // Stop rendering when the tab is hidden.
  useEffect(() => {
    const v = () => setActive(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", v);
    return () => document.removeEventListener("visibilitychange", v);
  }, []);

  if (mode === "static") return <StaticHero />;

  return (
    <div className="hero-stage" ref={wrap}>
      <div className="hero-sticky">
        <Poster hide={ready} />
        {mode === "3d" && (
          <div className="hero-canvas" data-ready={ready}>
            <CoinCanvas tier={tier} active={active} onReady={() => setReady(true)} />
          </div>
        )}

        <section className="hero-copy" aria-labelledby="hero-title">
          <div className="wrap">
            <div className="hero-text" ref={text}>
              <HeroText />
            </div>
          </div>
        </section>

        {/* Phones: the buttons sit below the coin, outside the animated text block. */}
        <div ref={actionsM} className="hero-actions-m-wrap">
          <Actions className="hero-actions hero-actions-m" />
        </div>

        <div className="hero-chapter" ref={chapter} aria-hidden="true">
          <div className="wrap">
            <p className="h2">Inside every generation.</p>
            <p className="body-copy">
              A Bitcoin block opens it. Quantum randomness seals its fingerprint. Solana carries every coin launched into it.
            </p>
          </div>
        </div>

        <div className="layer-labels" aria-hidden="true">
          {LAYERS.map((l, i) => (
            <div
              key={l.key}
              className="layer-label"
              ref={(el) => {
                labels.current[i] = el;
              }}
            >
              {l.icon}
              <h3>{l.title}</h3>
              <p>{l.body}</p>
            </div>
          ))}
        </div>

        {/* The same explanation for assistive technology, without the animation. */}
        <div className="sr-only">
          <h2>Inside every generation</h2>
          <ul>
            {LAYERS.map((l) => (
              <li key={l.key}>
                {l.title}: {l.body}
              </li>
            ))}
          </ul>
        </div>

        <div className="hero-progress" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <i
              key={i}
              ref={(el) => {
                ticks.current[i] = el;
              }}
              data-on={i === 0}
            />
          ))}
        </div>
        <a href="#live" className="btn btn-ghost btn-sm hero-skip" ref={skip}>
          Skip to live data
        </a>
      </div>
    </div>
  );
}
