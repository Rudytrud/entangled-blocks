// Shared, mutable state written by ScrollTrigger and read inside the render loop. Kept outside
// React so scrolling never causes re-renders.
export const coinState = {
  target: 0, // scroll progress through the pinned hero, 0..1
  pointerX: 0,
  pointerY: 0,
  reduced: false,
  /** Screen positions (px, relative to the stage) of the three labelled layers, written per frame. */
  anchors: [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ],
  onAnchors: null as null | (() => void),
};

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Scroll phases from the brief: assembled, rotate, reveal, deconstruct, settle. */
export const PHASE = {
  assembled: [0, 0.2],
  rotate: [0.2, 0.4],
  reveal: [0.4, 0.6],
  apart: [0.6, 0.8],
  settle: [0.8, 1],
} as const;
