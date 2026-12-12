// The layered QBLOCKS coin, built procedurally: no model files to download, every part a real,
// separately movable mesh. Surface detail (engraved circuitry, reeded edge, brushed finish) comes
// from textures generated on a canvas at start-up and turned into normal / roughness maps.
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { BITCOIN_GLYPH, SOLANA_MARK } from "./paths";

export type Tier = "high" | "low";

export type CoinParts = {
  root: THREE.Group;
  face: THREE.Group; // front plate + raised ₿ (Bitcoin)
  ring: THREE.Group; // machined outer ring with reeded edge
  glass: THREE.Mesh; // optical glass layer
  quantum: THREE.Points; // quantum wave field inside the glass
  quantumUniforms: { uTime: { value: number }; uOpacity: { value: number } };
  quantumGlow: THREE.MeshBasicMaterial;
  circuit: THREE.Group; // circuitry layer
  circuitGlow: THREE.MeshPhysicalMaterial;
  rear: THREE.Group; // rear plate with the Solana mark
  dispose: () => void;
};

// Dimensions (world units). Coin axis is +Z (front faces the camera).
export const R_OUT = 1.25;
const R_IN = 1.05;
export const FACE_Z = 0.1;
const HALF = 0.135;

const GOLD = new THREE.Color("#c7a573");
const CHAMPAGNE = new THREE.Color("#c9ad80");
const SILVER = new THREE.Color("#cbcac6");

/* ----------------------------------------------------------------------------------------- */
/* Canvas helpers                                                                             */
/* ----------------------------------------------------------------------------------------- */

function canvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return [c, c.getContext("2d", { willReadFrequently: true })!] as const;
}

// Deterministic PRNG so the engraving is identical on every visit.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Height (grayscale) → tangent-space normal map. */
function heightToNormal(src: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const sd = src.getContext("2d")!.getImageData(0, 0, w, h).data;
  const [out, octx] = canvas(w);
  const img = octx.createImageData(w, h);
  const d = img.data;
  const H = (x: number, y: number) => sd[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const nx = -dx;
      const ny = dy; // canvas y is down, texture v is up
      const nz = 1;
      const l = Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      d[i] = ((nx / l) * 0.5 + 0.5) * 255;
      d[i + 1] = ((ny / l) * 0.5 + 0.5) * 255;
      d[i + 2] = ((nz / l) * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

/** Circular-brushed anisotropy direction map for a disc (tangent direction per pixel). */
function circularAnisotropy(size: number): HTMLCanvasElement {
  const [c, ctx] = canvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = 0.5 - (y + 0.5) / size;
      const l = Math.hypot(u, v) || 1;
      const tx = -v / l;
      const ty = u / l;
      const i = (y * size + x) * 4;
      d[i] = (tx * 0.5 + 0.5) * 255;
      d[i + 1] = (ty * 0.5 + 0.5) * 255;
      d[i + 2] = 255; // full strength
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function tex(c: HTMLCanvasElement, color = false, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/**
 * The Bitcoin face surface, drawn three times with the same geometry: a height map (engraved
 * traces sink, the legend ring and pads rise), a shade map (grooves darker, raised parts bright)
 * and a roughness map (raised parts polished, the field satin-brushed, grooves matte).
 */
function faceSurface(size: number) {
  const LEGEND = "QBLOCKS \u00b7 BITCOIN \u00d7 QUANTUM \u00d7 SOLANA \u00b7 ONE GENERATION FOR EVERY BLOCK \u00b7 VERIFIABLE \u00b7 ";
  type Pal = { field: string; groove: string; raised: string };
  const draw = (pal: Pal) => {
    const [c, ctx] = canvas(size);
    const s = size / 2;
    const r = rng(21_000_000);
    ctx.fillStyle = pal.field;
    ctx.fillRect(0, 0, size, size);
    ctx.translate(s, s);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Outer machined step and fine tick ring.
    ctx.strokeStyle = pal.groove;
    ctx.lineWidth = size * 0.0022;
    for (const rr of [0.985, 0.952, 0.835, 0.6]) {
      ctx.beginPath();
      ctx.arc(0, 0, rr * s, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = pal.groove;
    for (let i = 0; i < 240; i++) {
      ctx.save();
      ctx.rotate((i / 240) * Math.PI * 2);
      ctx.fillRect(0.958 * s, -size * 0.0011, (i % 5 === 0 ? 0.022 : 0.012) * s, size * 0.0022);
      ctx.restore();
    }
    // Raised legend between the two rings.
    ctx.fillStyle = pal.raised;
    ctx.font = `600 ${Math.round(size * 0.036)}px "Helvetica Neue", Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Lay the legend out by measured glyph widths, then spread the slack evenly around the ring.
    const R = 0.893 * s;
    const chars = [...LEGEND];
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0);
    const extra = (Math.PI * 2 * R - total) / chars.length;
    let ang = -Math.PI / 2;
    chars.forEach((ch, k) => {
      const w = widths[k] + extra;
      ctx.save();
      ctx.rotate(ang + w / 2 / R);
      ctx.translate(R, 0);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      ang += w / R;
    });
    // Engraved circuitry: traces leave the centre, bend once at 45 degrees and end in raised pads.
    const traces = 112;
    for (let i = 0; i < traces; i++) {
      const a = (i / traces) * Math.PI * 2 + (r() - 0.5) * 0.02;
      const r0 = 0.36 + r() * 0.1;
      const r1 = 0.56 + r() * 0.12;
      const r2 = Math.min(0.8, r1 + 0.05 + r() * 0.1);
      const bend = (r() > 0.5 ? 1 : -1) * 0.1;
      const p0 = [Math.cos(a) * r0 * s, Math.sin(a) * r0 * s];
      const p1 = [Math.cos(a) * r1 * s, Math.sin(a) * r1 * s];
      const p2 = [Math.cos(a + bend) * r2 * s, Math.sin(a + bend) * r2 * s];
      ctx.strokeStyle = pal.groove;
      ctx.lineWidth = size * 0.0032;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.stroke();
      // Pad: a groove ring with a raised centre.
      ctx.fillStyle = pal.groove;
      ctx.beginPath();
      ctx.arc(p2[0], p2[1], size * 0.0065, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.raised;
      ctx.beginPath();
      ctx.arc(p2[0], p2[1], size * 0.0035, 0, Math.PI * 2);
      ctx.fill();
    }
    // Raised contact blocks in the inner band.
    for (let i = 0; i < 32; i++) {
      ctx.save();
      ctx.rotate((i / 32) * Math.PI * 2 + Math.PI / 32);
      ctx.fillStyle = pal.groove;
      ctx.fillRect(0.805 * s, -size * 0.0062, size * 0.016, size * 0.0124);
      ctx.fillStyle = pal.raised;
      ctx.fillRect(0.808 * s, -size * 0.0042, size * 0.01, size * 0.0084);
      ctx.restore();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return c;
  };
  const soften = (c: HTMLCanvasElement, px: number) => {
    const [b, bctx] = canvas(size);
    bctx.filter = `blur(${px}px)`;
    bctx.drawImage(c, 0, 0);
    return b;
  };
  const height = soften(draw({ field: "#999", groove: "#000", raised: "#fff" }), Math.max(1, size / 900));
  const shade = draw({ field: "#e6e6e6", groove: "#7a7a7a", raised: "#ffffff" });
  const rough = draw({ field: "#7a7a7a", groove: "#b0b0b0", raised: "#2a2a2a" });
  return { height, shade, rough };
}

/** Reeded edge: fine vertical ridges around the circumference. */
function reededEdge(w: number, reeds: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = 8;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(w, 8);
  for (let x = 0; x < w; x++) {
    const v = 0.5 + 0.5 * Math.sin((x / w) * reeds * Math.PI * 2);
    for (let y = 0; y < 8; y++) {
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** The circuitry layer: graphite board with gold traces and a central die. Returns albedo + glow. */
function circuitBoard(size: number) {
  const r = rng(840_000);
  const [albedo, a] = canvas(size);
  const [glow, g] = canvas(size);
  const s = size / 2;
  a.fillStyle = "#2a2826";
  a.fillRect(0, 0, size, size);
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  for (const ctx of [a, g]) {
    ctx.translate(s, s);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }
  const drawTrace = (pts: number[][], width: number) => {
    for (const [ctx, col] of [
      [a, "#c8a46a"],
      [g, "#ffb35a"],
    ] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
      ctx.stroke();
      ctx.fillStyle = col;
      const e = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(e[0], e[1], width * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  // Manhattan-ish traces radiating from the die edges.
  const die = 0.2 * s;
  for (let side = 0; side < 4; side++) {
    for (let k = 0; k < 9; k++) {
      const t = (k / 8 - 0.5) * die * 1.6;
      let x = 0;
      let y = 0;
      let dx = 0;
      let dy = 0;
      if (side === 0) [x, y, dx, dy] = [die, t, 1, 0];
      if (side === 1) [x, y, dx, dy] = [-die, t, -1, 0];
      if (side === 2) [x, y, dx, dy] = [t, die, 0, 1];
      if (side === 3) [x, y, dx, dy] = [t, -die, 0, -1];
      const l1 = (0.12 + r() * 0.25) * s;
      const turn = r() > 0.5 ? 1 : -1;
      const l2 = (0.08 + r() * 0.2) * s;
      const p1 = [x + dx * l1, y + dy * l1];
      const p2 = [p1[0] + (dx + dy * turn) * l2 * 0.7, p1[1] + (dy + dx * turn) * l2 * 0.7];
      const lim = 0.9 * s;
      const clampR = (p: number[]) => {
        const l = Math.hypot(p[0], p[1]);
        return l > lim ? [(p[0] / l) * lim, (p[1] / l) * lim] : p;
      };
      drawTrace([[x, y], clampR(p1), clampR(p2)], size * 0.0045);
    }
  }
  // Die.
  a.fillStyle = "#151413";
  a.fillRect(-die, -die, die * 2, die * 2);
  a.strokeStyle = "#c8a46a";
  a.lineWidth = size * 0.004;
  a.strokeRect(-die * 0.82, -die * 0.82, die * 1.64, die * 1.64);
  g.strokeStyle = "#ffa640";
  g.lineWidth = size * 0.006;
  g.strokeRect(-die * 0.82, -die * 0.82, die * 1.64, die * 1.64);
  // Outer contact ring.
  a.strokeStyle = "#b9b9b7";
  a.lineWidth = size * 0.012;
  a.beginPath();
  a.arc(0, 0, 0.95 * s, 0, Math.PI * 2);
  a.stroke();
  return { albedo, glow };
}

/* ----------------------------------------------------------------------------------------- */
/* Geometry                                                                                  */
/* ----------------------------------------------------------------------------------------- */

/** Revolve an (r, z) profile around the coin axis (+Z). */
function revolve(profile: Array<[number, number]>, segments: number) {
  const pts = profile.map(([r, z]) => new THREE.Vector2(r, z));
  const g = new THREE.LatheGeometry(pts, segments);
  g.rotateX(Math.PI / 2); // lathe axis Y → coin axis Z
  return g;
}

/** A disc with flat front/back caps and a chamfered edge, axis +Z. Caps get planar UVs. */
function disc(radius: number, half: number, chamfer: number, segments: number) {
  const g = new THREE.CylinderGeometry(radius - chamfer, radius - chamfer, half * 2, segments, 1, false);
  g.rotateX(Math.PI / 2);
  // Chamfer ring (side) as a lathe so the silhouette has a soft bevel.
  const side = revolve(
    [
      [radius - chamfer, -half],
      [radius, -half + chamfer],
      [radius, half - chamfer],
      [radius - chamfer, half],
    ],
    segments,
  );
  return { caps: g, side };
}

function svgShapes(d: string): THREE.Shape[] {
  const loader = new SVGLoader();
  const data = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}"/></svg>`);
  return data.paths.flatMap((p) => SVGLoader.createShapes(p));
}

function glyphGeometry(d: string, targetHeight: number, depth: number, bevel: number, curveSegments: number) {
  const shapes = svgShapes(d);
  const g = new THREE.ExtrudeGeometry(shapes, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.9,
    bevelSegments: 3,
    curveSegments,
  });
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const h = bb.max.y - bb.min.y;
  const k = targetHeight / h;
  g.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, 0);
  g.scale(k, -k, 1); // SVG y is down
  // Scaling by -1 in y flips winding; fix the faces.
  const idx = g.index;
  if (idx) {
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = t;
    }
  } else {
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    const uv = g.getAttribute("uv");
    for (let i = 0; i < pos.count; i += 3) {
      for (const at of [pos, nor, uv]) {
        if (!at) continue;
        const sz = at.itemSize;
        const a = at.array as Float32Array;
        for (let c = 0; c < sz; c++) {
          const t = a[(i + 1) * sz + c];
          a[(i + 1) * sz + c] = a[(i + 2) * sz + c];
          a[(i + 2) * sz + c] = t;
        }
      }
    }
  }
  g.computeVertexNormals();
  return g;
}

/* ----------------------------------------------------------------------------------------- */
/* Build                                                                                     */
/* ----------------------------------------------------------------------------------------- */

export function buildCoin(tier: Tier): CoinParts {
  const hi = tier === "high";
  const seg = hi ? 192 : 128;
  const texSize = hi ? 2048 : 1536;
  const disposables: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(x: T) => {
    disposables.push(x);
    return x;
  };

  const root = new THREE.Group();

  // Shared maps.
  const surface = faceSurface(texSize);
  const faceNormal = keep(tex(heightToNormal(surface.height, hi ? 3.4 : 2.8)));
  const faceAo = keep(tex(surface.shade, true));
  const faceRough = keep(tex(surface.rough));
  const anisoMap = keep(tex(circularAnisotropy(hi ? 512 : 256)));
  const reedNormal = keep(tex(heightToNormal(reededEdge(4096, 360), 3.2)));
  reedNormal.wrapS = THREE.RepeatWrapping;

  /* Face (Bitcoin) ------------------------------------------------------------------------ */
  const face = new THREE.Group();
  const faceMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: GOLD,
      metalness: 1,
      roughness: 0.9,
      roughnessMap: faceRough,
      normalMap: faceNormal,
      normalScale: new THREE.Vector2(1, 1),
      map: faceAo,
      anisotropy: 0.7,
      anisotropyMap: anisoMap,
      clearcoat: 0.15,
      clearcoatRoughness: 0.3,
    }),
  );
  const faceEdgeMat = keep(new THREE.MeshPhysicalMaterial({ color: CHAMPAGNE, metalness: 1, roughness: 0.32 }));
  const faceDisc = disc(R_IN - 0.005, 0.025, 0.012, seg);
  keep(faceDisc.caps);
  keep(faceDisc.side);
  const faceCaps = new THREE.Mesh(faceDisc.caps, [faceEdgeMat, faceMat, faceMat]);
  const faceSide = new THREE.Mesh(faceDisc.side, faceEdgeMat);
  face.add(faceCaps, faceSide);
  const glyphMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#e8cd98"),
      metalness: 1,
      roughness: 0.17,
      clearcoat: 0.7,
      clearcoatRoughness: 0.08,
    }),
  );
  const glyph = keep(glyphGeometry(BITCOIN_GLYPH, 1.18, 0.05, 0.02, hi ? 18 : 12));
  const glyphMesh = new THREE.Mesh(glyph, glyphMat);
  glyphMesh.position.z = 0.025;
  face.add(glyphMesh);
  // Inner raised bezel ring on the face.
  const bezel = keep(
    revolve(
      [
        [0.985, 0.025],
        [0.99, 0.036],
        [1.03, 0.036],
        [1.04, 0.025],
      ],
      seg,
    ),
  );
  face.add(new THREE.Mesh(bezel, glyphMat));
  face.position.z = FACE_Z;

  /* Ring ---------------------------------------------------------------------------------- */
  const ring = new THREE.Group();
  const ringMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: SILVER,
      metalness: 1,
      roughness: 0.22,
      clearcoat: 0.4,
      clearcoatRoughness: 0.2,
    }),
  );
  const goldRingMat = keep(new THREE.MeshPhysicalMaterial({ color: CHAMPAGNE, metalness: 1, roughness: 0.16, clearcoat: 0.5, clearcoatRoughness: 0.1 }));
  const ringBody = keep(
    revolve(
      [
        [R_IN, -HALF + 0.02],
        [R_IN, HALF - 0.02],
        [R_IN + 0.02, HALF],
        [R_OUT - 0.035, HALF],
        [R_OUT, HALF - 0.035],
      ],
      seg,
    ),
  );
  const ringBack = keep(
    revolve(
      [
        [R_OUT, -HALF + 0.035],
        [R_OUT - 0.035, -HALF],
        [R_IN + 0.02, -HALF],
        [R_IN, -HALF + 0.02],
      ],
      seg,
    ),
  );
  ring.add(new THREE.Mesh(ringBody, goldRingMat), new THREE.Mesh(ringBack, goldRingMat));
  const edge = keep(new THREE.CylinderGeometry(R_OUT, R_OUT, (HALF - 0.035) * 2, seg * 2, 1, true));
  edge.rotateX(Math.PI / 2);
  const edgeMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: SILVER,
      metalness: 1,
      roughness: 0.24,
      normalMap: reedNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
    }),
  );
  ring.add(new THREE.Mesh(edge, edgeMat));
  void ringMat;

  /* Glass --------------------------------------------------------------------------------- */
  const glassGeo = disc(0.99, 0.022, 0.012, seg);
  keep(glassGeo.caps);
  keep(glassGeo.side);
  const glassMat = keep(
    new THREE.MeshPhysicalMaterial(
      hi
        ? {
            color: new THREE.Color("#ffffff"),
            metalness: 0,
            roughness: 0.04,
            transmission: 1,
            thickness: 0.18,
            specularIntensity: 0.7,
            ior: 1.5,
            attenuationColor: new THREE.Color("#fff2e0"),
            attenuationDistance: 2,
            clearcoat: 1,
            clearcoatRoughness: 0.03,
            transparent: true,
            depthWrite: false,
          }
        : {
            // Mobile: no transmission pass; a thin, glossy, semi-transparent pane.
            color: new THREE.Color("#f4efe8"),
            metalness: 0.1,
            roughness: 0.06,
            transparent: true,
            opacity: 0.32,
            clearcoat: 1,
            clearcoatRoughness: 0.05,
            depthWrite: false,
          },
    ),
  );
  const glass = new THREE.Mesh(glassGeo.caps, glassMat);
  const glassSide = new THREE.Mesh(glassGeo.side, glassMat);
  glass.add(glassSide);
  glass.position.z = 0.02;
  glass.renderOrder = 2;

  /* Quantum field ------------------------------------------------------------------------- */
  // A disc of points displaced by two interfering waves: a quiet picture of a probability field.
  const n = hi ? 120 : 80;
  const qPos: number[] = [];
  const qSeed: number[] = [];
  const rq = rng(7);
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const x = (ix / (n - 1)) * 2 - 1;
      const y = (iy / (n - 1)) * 2 - 1;
      if (x * x + y * y > 0.92) continue;
      qPos.push(x * 0.92, y * 0.92, 0);
      qSeed.push(rq());
    }
  }
  const qGeo = keep(new THREE.BufferGeometry());
  qGeo.setAttribute("position", new THREE.Float32BufferAttribute(qPos, 3));
  qGeo.setAttribute("seed", new THREE.Float32BufferAttribute(qSeed, 1));
  const quantumUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 } };
  let quantumGlow: THREE.MeshBasicMaterial | null = null;
  const qMat = keep(
    new THREE.ShaderMaterial({
      uniforms: { ...quantumUniforms, uSize: { value: hi ? 8.0 : 7.0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uSize;
        attribute float seed;
        varying float vAmp; varying float vSeed;
        void main(){
          vec3 p = position;
          // Ripples from the centre with a weaker second source: rings of probability.
          float r1 = length(p.xy);
          float r2 = length(p.xy - vec2(0.35, -0.25));
          float w = sin(r1 * 24.0 - uTime * 1.6) * 0.8 + sin(r2 * 18.0 - uTime * 1.1) * 0.35;
          w *= 1.0 - smoothstep(0.75, 0.95, r1);
          p.z = w * 0.03;
          vAmp = w;
          vSeed = seed;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uSize * (0.55 + 0.45 * max(vAmp, 0.0)) * (3.0 / -mv.z);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying float vAmp; varying float vSeed;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.0, d);
          float peak = smoothstep(0.1, 1.0, vAmp);
          vec3 warm = vec3(0.97, 0.58, 0.10);
          vec3 hot = vec3(1.0, 0.86, 0.62);
          vec3 col = mix(warm, hot, peak);
          float ridge = smoothstep(0.3, 0.85, vAmp);
          gl_FragColor = vec4(col, min(1.0, a * uOpacity * (0.1 + 1.2 * ridge)));
        }`,
    }),
  );
  const quantum = new THREE.Points(qGeo, qMat);
  // A soft warm glow behind the field so it reads on a light background.
  const gc = document.createElement("canvas");
  gc.width = gc.height = 256;
  const gx = gc.getContext("2d")!;
  const grd = gx.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, "rgba(255,170,70,0.85)");
  grd.addColorStop(0.35, "rgba(247,147,26,0.35)");
  grd.addColorStop(1, "rgba(247,147,26,0)");
  gx.fillStyle = grd;
  gx.fillRect(0, 0, 256, 256);
  const glowMat = keep(new THREE.MeshBasicMaterial({ map: keep(tex(gc, true)), transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
  const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.9, 1.9)), glowMat);
  glow.position.z = -0.01;
  glow.renderOrder = 2.5;
  quantum.add(glow);
  quantumGlow = glowMat;
  quantum.position.z = 0.0;
  quantum.renderOrder = 3;

  /* Circuit layer ------------------------------------------------------------------------- */
  const circuit = new THREE.Group();
  const board = circuitBoard(hi ? 1024 : 512);
  const circuitGlow = keep(
    new THREE.MeshPhysicalMaterial({
      map: keep(tex(board.albedo, true)),
      emissiveMap: keep(tex(board.glow, true)),
      emissive: new THREE.Color("#ff9a3c"),
      emissiveIntensity: 0,
      metalness: 0.6,
      roughness: 0.42,
    }),
  );
  const boardGeo = disc(0.99, 0.012, 0.006, seg);
  keep(boardGeo.caps);
  keep(boardGeo.side);
  const boardEdge = keep(new THREE.MeshPhysicalMaterial({ color: CHAMPAGNE, metalness: 1, roughness: 0.35 }));
  circuit.add(new THREE.Mesh(boardGeo.caps, [boardEdge, circuitGlow, boardEdge]), new THREE.Mesh(boardGeo.side, boardEdge));
  // Die on the board.
  const dieGeo = keep(new THREE.BoxGeometry(0.34, 0.34, 0.04));
  const dieMat = keep(new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#1d1c1b"), metalness: 0.5, roughness: 0.3, clearcoat: 0.8 }));
  const die = new THREE.Mesh(dieGeo, dieMat);
  die.position.z = 0.03;
  circuit.add(die);
  circuit.position.z = -0.03;

  /* Rear plate (Solana) ------------------------------------------------------------------- */
  const rear = new THREE.Group();
  const rearMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#9d9a94"),
      metalness: 1,
      roughness: 0.38,
      anisotropy: 0.8,
      anisotropyMap: anisoMap,
    }),
  );
  const rearDisc = disc(R_IN - 0.005, 0.025, 0.012, seg);
  keep(rearDisc.caps);
  keep(rearDisc.side);
  rear.add(new THREE.Mesh(rearDisc.caps, [rearMat, rearMat, rearMat]), new THREE.Mesh(rearDisc.side, rearMat));
  const markMat = keep(
    new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#f3f1ec"), metalness: 1, roughness: 0.08, clearcoat: 0.8, clearcoatRoughness: 0.06 }),
  );
  const mark = keep(glyphGeometry(SOLANA_MARK, 0.8, 0.035, 0.012, hi ? 8 : 5));
  const markFront = new THREE.Mesh(mark, markMat);
  markFront.position.z = 0.025;
  const markBack = new THREE.Mesh(mark, markMat);
  markBack.rotation.y = Math.PI;
  markBack.position.z = -0.025;
  rear.add(markFront, markBack);
  rear.position.z = -FACE_Z;

  root.add(ring, rear, circuit, quantum, glass, face);

  return {
    root,
    face,
    ring,
    glass,
    quantum,
    quantumUniforms: qMat.uniforms as unknown as CoinParts["quantumUniforms"],
    quantumGlow: quantumGlow!,
    circuit,
    circuitGlow,
    rear,
    dispose: () => disposables.forEach((x) => x.dispose()),
  };
}
