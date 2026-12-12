"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

// A small block forming: 27 cells settle into place once, when the section comes into view.
const C = Math.cos(Math.PI / 6);

export function Closing() {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setOn(true), io.disconnect()), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const s = 21;
  const cx = 84;
  const cy = 92;
  const P = (x: number, y: number, z: number) => `${(cx + (x - y) * s * C).toFixed(1)},${(cy + (x + y) * s * 0.5 - z * s).toFixed(1)}`;
  const cells: Array<{ x: number; y: number; z: number; k: number }> = [];
  for (let z = 0; z < 3; z++) for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) cells.push({ x, y, z, k: z * 9 + (2 - y) * 3 + (2 - x) });
  cells.sort((a, b) => a.x + a.y + a.z - (b.x + b.y + b.z) || a.z - b.z);
  const g = 0.07;

  return (
    <section className="closing" aria-labelledby="closing-title">
      <div className="wrap">
        <div ref={ref} className="closing-figure" aria-hidden="true">
          <svg viewBox="0 0 168 168" width="168" height="168">
            {cells.map((c) => {
              const lit = c.x === 2 && c.y === 2 && c.z === 2;
              const x0 = c.x + g, x1 = c.x + 1 - g, y0 = c.y + g, y1 = c.y + 1 - g, z0 = c.z + g, z1 = c.z + 1 - g;
              return (
                <g
                  key={`${c.x}${c.y}${c.z}`}
                  style={{
                    opacity: on ? 1 : 0,
                    transform: on ? "none" : "translateY(-18px)",
                    transition: `opacity .5s var(--ease-out) ${c.k * 45}ms, transform .7s var(--ease-out) ${c.k * 45}ms`,
                  }}
                >
                  <polygon points={`${P(x0, y0, z1)} ${P(x1, y0, z1)} ${P(x1, y1, z1)} ${P(x0, y1, z1)}`} fill={lit ? "#F7931A" : "#9a9ca0"} />
                  <polygon points={`${P(x0, y1, z1)} ${P(x1, y1, z1)} ${P(x1, y1, z0)} ${P(x0, y1, z0)}`} fill={lit ? "#a85f0a" : "#3e4044"} />
                  <polygon points={`${P(x1, y0, z1)} ${P(x1, y1, z1)} ${P(x1, y1, z0)} ${P(x1, y0, z0)}`} fill={lit ? "#d27b10" : "#686b70"} />
                </g>
              );
            })}
          </svg>
        </div>
        <h2 id="closing-title" className="h2">Be part of the next block.</h2>
        <p className="lead" style={{ margin: "1.25rem auto 0", maxWidth: "34ch" }}>
          Launch now and your coin joins the generation that is open. When the next block lands, it is sealed in for good.
        </p>
        <div style={{ marginTop: "2.25rem", display: "flex", justifyContent: "center" }}>
          <Link href="/launch" className="btn btn-primary">Launch your coin</Link>
        </div>
      </div>
    </section>
  );
}
