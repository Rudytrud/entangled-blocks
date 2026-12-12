"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { DataStrip } from "../DataStrip";
import { CAPTION_RANGES, scrollState, seg } from "./scrollState";
import { StillCube } from "./StillCube";

const CubeCanvas = dynamic(() => import("./CubeCanvas"), { ssr: false, loading: () => null });

const CAPTIONS = [
  {
    step: "Bitcoin",
    title: "Inside every block, a generation.",
    body: "When a Bitcoin block is mined, its hash opens a new generation of coins on Entangled Blocks.",
  },
  {
    step: "Quantum",
    title: "Entangled at birth.",
    body: "Quantum randomness and the block hash combine into one fingerprint, shared by every coin in the generation.",
  },
  {
    step: "Solana",
    title: "Every cell is a coin.",
    body: "Each coin launches through Pump.fun and trades on Solana from its first second.",
  },
  {
    step: "Next block",
    title: "Block after block.",
    body: "The next block seals this generation and opens another. Sealed coins keep trading as normal.",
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

function detectQuality(): "high" | "low" {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const small = window.matchMedia("(max-width: 820px)").matches;
  const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  return small || weak ? "low" : "high";
}

export function Stage() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvasBox = useRef<HTMLDivElement>(null);
  const captionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const ticks = useRef<Array<HTMLElement | null>>([]);
  const skip = useRef<HTMLAnchorElement>(null);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [quality, setQuality] = useState<"high" | "low">("high");
  const [reduced, setReduced] = useState(false);
  const [active, setActive] = useState(true);

  useEffect(() => {
    setWebgl(detectWebGL());
    setQuality(detectQuality());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      setReduced(mq.matches);
      scrollState.reduced = mq.matches;
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  // Cursor response (desktop pointers only).
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const on = (e: PointerEvent) => {
      scrollState.pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      scrollState.pointerY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", on, { passive: true });
    return () => window.removeEventListener("pointermove", on);
  }, []);

  // Scroll → progress. Native scrolling is never intercepted; the scene follows the scrollbar.
  useEffect(() => {
    if (!wrap.current) return;
    gsap.registerPlugin(ScrollTrigger);
    const st = ScrollTrigger.create({
      trigger: wrap.current,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) => {
        const p = self.progress;
        scrollState.target = p;
        if (canvasBox.current) {
          const o = 1 - seg(p, 0.88, 0.97);
          canvasBox.current.style.opacity = String(o);
          canvasBox.current.style.visibility = o <= 0.001 ? "hidden" : "visible";
        }
        if (skip.current) {
          const show = p < 0.88;
          skip.current.style.opacity = show ? "1" : "0";
          skip.current.style.pointerEvents = show ? "auto" : "none";
          skip.current.tabIndex = show ? 0 : -1;
        }
        CAPTION_RANGES.forEach(([a, b], i) => {
          const el = captionRefs.current[i];
          if (!el) return;
          const fadeIn = seg(p, a, a + 0.035);
          const fadeOut = 1 - seg(p, b - 0.035, b);
          const o = Math.min(fadeIn, fadeOut);
          el.style.opacity = String(o);
          el.style.transform = `translateY(${(1 - fadeIn) * 16 - (1 - fadeOut) * 16}px)`;
          const t = ticks.current[i];
          if (t) t.dataset.on = String(p >= a);
        });
      },
      onToggle: (self) => setActive(self.isActive),
    });
    return () => st.kill();
  }, [reduced]);

  // Pause rendering when the tab is hidden.
  useEffect(() => {
    const v = () => setActive(document.visibilityState === "visible" && (scrollState.target < 0.995 || window.scrollY < 10));
    document.addEventListener("visibilitychange", v);
    return () => document.removeEventListener("visibilitychange", v);
  }, []);

  return (
    <div className="stage" ref={wrap}>
      <div className="stage-canvas" ref={canvasBox} data-hidden={!active || webgl === false}>
        {webgl && <CubeCanvas active={active && !(reduced && scrollState.target > 0.2)} quality={quality} />}
      </div>
      {webgl === false && <StillCube />}

      <section className="hero" aria-labelledby="hero-title">
        <div className="wrap hero-copy">
          <h1 id="hero-title" className="display">
            Every block.
            <br />A new beginning.
          </h1>
          <p className="lead">A new generation of memecoins, born with every Bitcoin block.</p>
          <div className="hero-actions">
            <Link href="/launch" className="btn btn-primary">
              Launch a coin
            </Link>
            <Link href="#explore" className="btn btn-ghost">
              Explore blocks
            </Link>
          </div>
        </div>
        <DataStrip />
      </section>

      {reduced ? (
        <section className="wrap sequence-static" aria-label="How a block becomes a generation">
          {CAPTIONS.map((c) => (
            <div key={c.title}>
              <span className="caption-step">{c.step}</span>
              <h2 className="h3">{c.title}</h2>
              <p className="body-copy" style={{ marginTop: "0.75rem" }}>{c.body}</p>
            </div>
          ))}
        </section>
      ) : (
        <section className="sequence" aria-label="How a block becomes a generation">
          {/* Screen readers get the four steps as plain text; the animated copies are decorative. */}
          <ol className="sr-only">
            {CAPTIONS.map((c) => (
              <li key={c.title}>
                <h2>{c.title}</h2>
                <p>{c.body}</p>
              </li>
            ))}
          </ol>
          <div className="sequence-sticky">
            <div className="wrap sequence-captions" style={{ height: "100%" }}>
              <div style={{ position: "absolute", inset: "auto var(--gutter) clamp(2.5rem, 10vh, 6rem) var(--gutter)" }}>
                <div style={{ position: "relative", minHeight: "12rem" }} aria-hidden="true">
                  {CAPTIONS.map((c, i) => (
                    <div
                      key={c.title}
                      className="caption"
                      ref={(el) => {
                        captionRefs.current[i] = el;
                      }}
                    >
                      <span className="caption-step">{c.step}</span>
                      <p className="h2" style={{ fontSize: "clamp(2rem, 1.2rem + 2.6vw, 3.25rem)", color: "var(--text)", marginTop: 0 }}>{c.title}</p>
                      <p>{c.body}</p>
                    </div>
                  ))}
                </div>
                <Link href="#explore" className="btn btn-ghost btn-sm sequence-skip" ref={skip}>
                  Skip to the explorer
                </Link>
              </div>
              <div className="sequence-progress" aria-hidden="true">
                {CAPTIONS.map((c, i) => (
                  <i
                    key={c.step}
                    ref={(el) => {
                      ticks.current[i] = el;
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
