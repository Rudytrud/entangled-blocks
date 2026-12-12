// Shared, mutable scroll state written by GSAP ScrollTrigger and read inside the render loop.
// Kept outside React so scrolling never triggers re-renders.
export const scrollState = {
  target: 0, // raw progress through the hero + sequence, 0..1
  pointerX: 0, // -1..1
  pointerY: 0,
  reduced: false,
};

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Phase boundaries (shared by the 3D scene and the captions).
export const PHASES = {
  approach: [0.0, 0.2],
  separate: [0.2, 0.42],
  connect: [0.38, 0.56],
  through: [0.5, 0.68],
  chain: [0.66, 0.86],
  handoff: [0.86, 1.0],
} as const;

export const CAPTION_RANGES: Array<[number, number]> = [
  [0.19, 0.38],
  [0.38, 0.56],
  [0.56, 0.74],
  [0.74, 0.9],
];
