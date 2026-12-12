"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { PHASES, ease, lerp, scrollState, seg } from "./scrollState";
import { brushedCanvas, machinedGlyphCanvas } from "./glyph";

// A Bitcoin block as a machined titanium object: 27 cells (3×3×3) separated by fine seams,
// lit orange from inside, with the ₿ cut across its front face. On scroll it rotates, the camera
// closes in, the cells part to show the lit core, orange links appear between them, the camera
// passes through, and the cells line up into a horizontal chain.

type Quality = "high" | "low";

const N = 27;
const GAP = 0.045;
const CELL = 1 - GAP;

type CellInfo = { i: number; x: number; y: number; z: number; spin: THREE.Euler };

function cells(): CellInfo[] {
  const out: CellInfo[] = [];
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5);
  for (let z = -1; z <= 1; z++)
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) out.push({ i: out.length, x, y, z, spin: new THREE.Euler(r() * 1.4, r() * 1.4, r() * 0.9) });
  return out;
}

// Neighbour pairs inside the 3×3×3 lattice (the "entanglement" links).
function latticePairs(c: CellInfo[]): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  for (const a of c)
    for (const b of c)
      if (a.i < b.i && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) === 1) pairs.push([a.i, b.i]);
  return pairs;
}

// Chain order: walk the lattice front-to-back so neighbours on screen stay neighbours in the chain.
function chainOrder(c: CellInfo[]): number[] {
  return [...c].sort((a, b) => b.z - a.z || a.y - b.y || a.x - b.x).map((k) => k.i);
}

function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

function Block({ quality }: { quality: Quality }) {
  const { camera, size } = useThree();
  const group = useRef<THREE.Group>(null);
  const meshes = useRef<Array<THREE.Mesh | null>>([]);
  const core = useRef<THREE.Mesh>(null);
  const coreLight = useRef<THREE.PointLight>(null);
  const lines = useRef<THREE.LineSegments>(null);
  const smooth = useRef({ p: scrollState.target, px: 0, py: 0 });

  const data = useMemo(() => {
    const c = cells();
    const pairs = latticePairs(c);
    const order = chainOrder(c);
    const chainIndex = new Array<number>(N);
    order.forEach((cellIdx, k) => (chainIndex[cellIdx] = k));
    const chainPairs: Array<[number, number]> = [];
    for (let k = 0; k < N - 1; k++) chainPairs.push([order[k], order[k + 1]]);
    return { c, pairs, chainIndex, chainPairs };
  }, []);

  const assets = useMemo(() => {
    const geo = new RoundedBoxGeometry(CELL, CELL, CELL, quality === "high" ? 4 : 2, 0.045);
    const brushed = new THREE.CanvasTexture(brushedCanvas(quality === "high" ? 512 : 256));
    brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
    brushed.colorSpace = THREE.NoColorSpace;
    const metal = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#8e9196"),
      metalness: 1,
      roughness: 0.42,
      roughnessMap: brushed,
      bumpMap: brushed,
      bumpScale: 0.6,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35,
      envMapIntensity: quality === "high" ? 1.15 : 1.45,
      ...(quality === "high" ? { anisotropy: 0.65, anisotropyRotation: 0 } : {}),
    });
    const glyphCanvas = machinedGlyphCanvas(quality === "high" ? 1024 : 512);
    const glyphTiles: THREE.MeshStandardMaterial[] = [];
    for (let gy = 0; gy < 3; gy++)
      for (let gx = 0; gx < 3; gx++) {
        const t = new THREE.CanvasTexture(glyphCanvas);
        t.colorSpace = THREE.SRGBColorSpace;
        t.repeat.set(1 / 3, 1 / 3);
        t.offset.set(gx / 3, gy / 3);
        t.anisotropy = 4;
        glyphTiles.push(
          new THREE.MeshStandardMaterial({
            map: t,
            emissiveMap: t,
            emissive: new THREE.Color("#ffffff"),
            emissiveIntensity: 0.15,
            transparent: true,
            alphaTest: 0.04,
            metalness: 0.75,
            roughness: 0.38,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            depthWrite: false,
          }),
        );
      }
    const plane = new THREE.PlaneGeometry(CELL * 0.999, CELL * 0.999);
    const coreMat = new THREE.MeshStandardMaterial({
      color: "#000000",
      emissive: new THREE.Color("#e8800f"),
      emissiveIntensity: 0.28,
    });
    const coreGeo = new THREE.BoxGeometry(2.86, 2.86, 2.86);
    const maxSegs = latticePairs(cells()).length + N;
    const linePos = new Float32Array(maxSegs * 2 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.BufferAttribute(linePos, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: "#f7931a", transparent: true, opacity: 0 });
    // The newest cell in the chain lights up: the generation that is open right now.
    const leadMetal = metal.clone();
    leadMetal.emissive = new THREE.Color("#f7931a");
    leadMetal.emissiveIntensity = 0;
    return { geo, brushed, metal, leadMetal, glyphTiles, plane, coreMat, coreGeo, lineGeo, lineMat, linePos };
  }, [quality]);

  useEffect(
    () => () => {
      assets.geo.dispose();
      assets.brushed.dispose();
      assets.metal.dispose();
      assets.leadMetal.dispose();
      assets.glyphTiles.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      assets.plane.dispose();
      assets.coreMat.dispose();
      assets.coreGeo.dispose();
      assets.lineGeo.dispose();
      assets.lineMat.dispose();
    },
    [assets],
  );

  const tmp = useMemo(() => ({ v: new THREE.Vector3(), pv: new THREE.Vector3(), cv: new THREE.Vector3(), e: new THREE.Euler() }), []);
  const positions = useMemo(() => Array.from({ length: N }, () => new THREE.Vector3()), []);

  useFrame((state, dt) => {
    const s = smooth.current;
    const k = 1 - Math.exp(-dt * (scrollState.reduced ? 1000 : 6));
    s.p += (scrollState.target - s.p) * k;
    s.px += (scrollState.pointerX - s.px) * (1 - Math.exp(-dt * 3));
    s.py += (scrollState.pointerY - s.py) * (1 - Math.exp(-dt * 3));
    const p = scrollState.reduced ? 0 : s.p;

    const portrait = size.width / size.height < 0.9;
    const a = ease(seg(p, ...PHASES.approach));
    const b = ease(seg(p, ...PHASES.separate));
    const c = ease(seg(p, ...PHASES.connect));
    const d = ease(seg(p, ...PHASES.through));
    const eRaw = seg(p, ...PHASES.chain);
    const e = ease(eRaw);
    const f = ease(seg(p, ...PHASES.handoff));
    const t = state.clock.elapsedTime;

    // Camera: approach, dive through the parted cells, pull back to see the chain.
    const cam = camera as THREE.PerspectiveCamera;
    const baseZ = portrait ? 13.5 : 10;
    let z = lerp(baseZ, baseZ * 0.72, a);
    // Phones stop short of the cells: inside one, a small screen is just flat grey.
    z = lerp(z, portrait ? 3.2 : 0.4, d);
    z = lerp(z, portrait ? 17 : 12.5, e);
    cam.position.set(lerp(0, 0.35, d) * (1 - e), lerp(0.25, 0.6, a) * (1 - d) + 0.5 * e, z);
    cam.lookAt(0, 0, z > 2 ? 0 : -10);
    cam.updateMatrixWorld();

    // Whole object: hero placement, float, cursor response, rotation.
    const g = group.current!;
    const heroX = portrait ? 0 : 2.3;
    const heroY = portrait ? 1.75 : 0.32;
    // Desktop: the object stays right of centre while captions read on the left.
    const sideX = portrait ? 0 : lerp(lerp(heroX, 1.35, a), 1.75, b);
    g.position.set(
      lerp(sideX, portrait ? 0 : 0.6, d) * (1 - e) - lerp(0, 9, f),
      lerp(heroY, portrait ? 0.9 : 0, a) * (1 - d) + (scrollState.reduced ? 0 : Math.sin(t * 0.8) * 0.06 * (1 - b)),
      0,
    );
    const ry = lerp(lerp(-0.62, 0.42, a), 0.9, b) * (1 - e) + s.px * 0.18 * (1 - d);
    const rx = lerp(0.34, 0.22, a) * (1 - e) + s.py * 0.12 * (1 - d);
    g.rotation.set(rx, ry + (scrollState.reduced ? 0 : t * 0.04 * (1 - a)), 0);
    const sc = portrait ? 0.72 : 0.88;
    g.scale.setScalar(sc);

    // Cells: assembled → parted → chain.
    for (const cell of data.c) {
      const m = meshes.current[cell.i];
      if (!m) continue;
      const parted = tmp.pv.set(cell.x, cell.y, cell.z).multiplyScalar(lerp(1, 2.05, b));
      const ci = data.chainIndex[cell.i];
      const chain = tmp.cv.set((ci - (N - 1) / 2) * 1.6 + lerp(6, -6, f), Math.sin(ci * 0.9 + t * 0.6) * 0.05, 0);
      // Staggered: each cell leaves for its slot slightly after the previous one, so none collide.
      const ek = ease(seg(eRaw, (ci / N) * 0.35, (ci / N) * 0.35 + 0.65));
      const pos = parted.lerp(chain, ek);
      positions[cell.i].copy(pos);
      m.position.copy(pos);
      // Parted cells tumble a little; aligned cells settle into a shared 3/4 pose that catches the key light.
      const spinAmt = b * (1 - ek);
      tmp.e.set(cell.spin.x * spinAmt + 0.32 * ek, cell.spin.y * spinAmt - 0.62 * ek, cell.spin.z * spinAmt);
      m.rotation.copy(tmp.e);
    }

    // The ₿ belongs to the assembled block; it fades as the cells become separate coins.
    const glyphOpacity = 1 - seg(eRaw, 0, 0.35);
    for (const m of assets.glyphTiles) m.opacity = glyphOpacity;
    assets.leadMetal.emissiveIntensity = 0.55 * seg(eRaw, 0.7, 1);

    // Core: a lit volume behind the seams; it shrinks into a point of light as the cells part.
    const cr = core.current!;
    // Shrinks fast so the parted cells never reveal a flat orange slab.
    const coreScale = lerp(1, 0.1, ease(seg(b, 0, 0.3))) * (1 - e);
    cr.scale.setScalar(Math.max(0.0001, coreScale));
    assets.coreMat.emissiveIntensity = lerp(0.28, 1.6, b) * (1 - e);
    cr.visible = coreScale > 0.01;
    const L = coreLight.current!;
    L.intensity = lerp(0.0, 14, b) * (1 - e * 0.8);

    // Links: lattice neighbours while parted, chain neighbours once aligned.
    const lp = assets.linePos;
    let n = 0;
    const lattice = c * (1 - seg(e, 0, 0.3));
    const chainLinks = seg(e, 0.55, 1);
    const push = (A: THREE.Vector3, B: THREE.Vector3, shrink: number) => {
      const dir = tmp.v.copy(B).sub(A);
      const len = dir.length();
      if (len < 1e-4) return;
      dir.multiplyScalar(1 / len);
      const pad = Math.min(len / 2, shrink);
      lp[n++] = A.x + dir.x * pad; lp[n++] = A.y + dir.y * pad; lp[n++] = A.z + dir.z * pad;
      lp[n++] = B.x - dir.x * pad; lp[n++] = B.y - dir.y * pad; lp[n++] = B.z - dir.z * pad;
    };
    if (lattice > 0.01) for (const [i, j] of data.pairs) push(positions[i], positions[j], 0.5);
    if (chainLinks > 0.01) for (const [i, j] of data.chainPairs) push(positions[i], positions[j], 0.5);
    const lg = assets.lineGeo;
    lg.setDrawRange(0, n / 3);
    (lg.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    assets.lineMat.opacity = Math.max(lattice * 0.85, chainLinks * 0.95);
  });

  return (
    <group ref={group}>
      {data.c.map((cell) => (
        <mesh
          key={cell.i}
          ref={(el) => {
            meshes.current[cell.i] = el;
          }}
          geometry={assets.geo}
          material={data.chainIndex[cell.i] === N - 1 ? assets.leadMetal : assets.metal}
        >
          {cell.z === 1 && (
            <mesh
              geometry={assets.plane}
              material={assets.glyphTiles[(cell.y + 1) * 3 + (cell.x + 1)]}
              position={[0, 0, CELL / 2 + 0.0015]}
              renderOrder={2}
            />
          )}
        </mesh>
      ))}
      <mesh ref={core} geometry={assets.coreGeo} material={assets.coreMat} />
      <pointLight ref={coreLight} color="#f7931a" intensity={0} distance={9} decay={1.6} />
      <lineSegments ref={lines} geometry={assets.lineGeo} material={assets.lineMat} frustumCulled={false} />
    </group>
  );
}

function Lights() {
  return (
    <>
      {/* Studio: soft key from upper left, cool fill, a hard rim from behind right. */}
      <directionalLight position={[-5, 6, 7]} intensity={1.6} color="#ffffff" />
      <directionalLight position={[6, 2, 3]} intensity={0.45} color="#dfe6ff" />
      <directionalLight position={[4, 5, -6]} intensity={2.2} color="#ffffff" />
      <ambientLight intensity={0.08} />
    </>
  );
}

export default function CubeCanvas({ active, quality }: { active: boolean; quality: Quality }) {
  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={quality === "high" ? [1, 1.75] : [1, 1.25]}
      camera={{ fov: 32, position: [0, 0.25, 10], near: 0.05, far: 100 }}
      gl={{ antialias: quality !== "high", alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = quality === "high" ? 1.05 : 1.2;
        gl.outputColorSpace = THREE.SRGBColorSpace;
      }}
      aria-hidden="true"
    >
      <Environment />
      <Lights />
      <Block quality={quality} />
      {quality === "high" && (
        // Studio finish: only the hottest highlights (the lit seams) bloom; fine grain and a soft
        // vignette, the way the object would look through a lens. Off on phones and weak devices.
        <EffectComposer multisampling={4}>
          <Bloom intensity={0.32} luminanceThreshold={0.82} luminanceSmoothing={0.15} mipmapBlur />
          <Vignette offset={0.32} darkness={0.42} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
