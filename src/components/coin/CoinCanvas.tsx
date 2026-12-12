"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { buildCoin, FACE_Z, type Tier } from "./coinParts";
import { coinState, ease, lerp, seg, smooth, PHASE } from "./coinState";

type Layout = {
  /** Assembled coin position and scale. */
  ax: number;
  ay: number;
  aScale: number;
  /** Exploded stack centre and scale. */
  ex: number;
  ey: number;
  eScale: number;
  camZ: number;
  /** Assembled yaw (radians). */
  yaw: number;
};

function layoutFor(aspect: number): Layout {
  if (aspect < 0.8) {
    // Portrait phones: headline above, coin in the lower half; the exploded stack is shown smaller.
    return { ax: 0, ay: -0.46, aScale: 0.6, ex: 0.02, ey: -0.36, eScale: 0.36, camZ: 8.4, yaw: -0.5 };
  }
  if (aspect < 1.25) {
    return { ax: 0.55, ay: -0.5, aScale: 0.8, ex: 0.3, ey: -0.2, eScale: 0.55, camZ: 8, yaw: -0.6 };
  }
  return { ax: 1.65, ay: 0.02, aScale: 1, ex: 1.15, ey: 0.05, eScale: 0.72, camZ: 7.4, yaw: -0.72 };
}

// Local Z offsets of each layer when fully deconstructed (front → back).
const APART = { face: 2.3, ring: 1.2, glass: 0.2, quantum: 0.26, circuit: -0.95, rear: -2.1 };

function Coin({ tier, onReady }: { tier: Tier; onReady?: () => void }) {
  const parts = useMemo(() => buildCoin(tier), [tier]);
  const holder = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const shadowTex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, "rgba(70,48,28,0.9)");
    gr.addColorStop(0.35, "rgba(90,62,36,0.45)");
    gr.addColorStop(1, "rgba(110,80,50,0)");
    x.fillStyle = gr;
    x.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const { camera, size } = useThree();
  const p = useRef(0);
  const v = new THREE.Vector3();
  const ready = useRef(false);

  useEffect(() => () => parts.dispose(), [parts]);

  useFrame((state, dt) => {
    const g = holder.current;
    if (!g) return;
    const t = state.clock.elapsedTime;
    const L = layoutFor(size.width / size.height);
    // Ease toward the scroll target; reduced motion jumps.
    const k = coinState.reduced ? 1 : 1 - Math.exp(-dt * 9);
    p.current += (coinState.target - p.current) * k;
    const P = p.current;

    const rot = ease(seg(P, PHASE.rotate[0], PHASE.rotate[1] + 0.12));
    const reveal = smooth(seg(P, PHASE.reveal[0], PHASE.reveal[1]));
    const apart = ease(seg(P, PHASE.reveal[0] - 0.04, PHASE.apart[1]));
    const settle = smooth(seg(P, PHASE.settle[0], PHASE.settle[1]));
    const still = coinState.reduced ? 0 : 1 - rot;

    // Group transform: assembled three-quarter pose → exploded fan-out.
    const float = Math.sin(t * 0.9) * 0.045 * still;
    g.position.set(lerp(L.ax, L.ex, rot), lerp(L.ay, L.ey, rot) + float + settle * 0.04, 0);
    const s = lerp(L.aScale, L.eScale, rot);
    g.scale.setScalar(s);
    const sway = Math.sin(t * 0.35) * 0.07 * still;
    g.rotation.set(
      lerp(-0.08, -0.16, rot) + coinState.pointerY * 0.03 * still,
      lerp(L.yaw, -1.05, rot) + sway + coinState.pointerX * 0.05 * still,
      lerp(0.1, 0.02, rot),
    );

    // Layers.
    const ringOut = smooth(seg(P, PHASE.rotate[0] + 0.06, PHASE.rotate[1])) * 0.22;
    parts.face.position.z = FACE_Z + reveal * 0.35 + apart * (APART.face - 0.35);
    parts.ring.position.z = ringOut + apart * (APART.ring - 0.22) * (ringOut > 0 ? 1 : 1);
    parts.glass.position.z = 0.02 + apart * (APART.glass - 0.02);
    parts.quantum.position.z = apart * APART.quantum;
    parts.circuit.position.z = -0.03 + apart * (APART.circuit + 0.03);
    parts.rear.position.z = -FACE_Z + apart * (APART.rear + FACE_Z);
    // Each disc turns slightly toward the camera as it separates, so the faces read clearly.
    const turn = apart * 0.75;
    parts.face.rotation.y = turn * 0.6;
    parts.glass.rotation.y = turn;
    parts.quantum.rotation.y = turn;
    parts.circuit.rotation.y = turn;
    parts.rear.rotation.y = turn * 1.2;

    parts.quantumUniforms.uTime.value = coinState.reduced ? 2 : t;
    parts.quantumUniforms.uOpacity.value = smooth(seg(P, 0.42, 0.62));
    parts.quantumGlow.opacity = smooth(seg(P, 0.45, 0.7)) * 0.55;
    parts.circuitGlow.emissiveIntensity = smooth(seg(P, 0.5, 0.75)) * 0.9;

    // Camera: a slow dolly out while the coin opens.
    camera.position.z = L.camZ + rot * 0.6;
    camera.position.y = 0.75 - rot * 0.35;
    camera.lookAt(0, 0.05, 0);

    if (shadow.current) {
      // Soft floor shadow under the coin; it widens and fades as the layers lift apart.
      shadow.current.position.set(g.position.x - 0.1, L.ay - 1.62 * L.aScale, 0.2);
      shadow.current.scale.set(lerp(2.6, 4.2, rot) * s, lerp(0.9, 1.1, rot) * s, 1);
      (shadow.current.material as THREE.MeshBasicMaterial).opacity = lerp(0.5, 0.28, rot) * (1 - float * 2);
    }

    // Label anchors: just below the face, quantum and rear layers.
    const anchor = (obj: THREE.Object3D, i: number) => {
      obj.getWorldPosition(v);
      v.y -= 1.12 * s;
      v.project(camera);
      coinState.anchors[i].x = (v.x * 0.5 + 0.5) * size.width;
      coinState.anchors[i].y = (-v.y * 0.5 + 0.5) * size.height;
    };
    anchor(parts.face, 0);
    anchor(parts.quantum, 1);
    anchor(parts.rear, 2);
    coinState.onAnchors?.();

    if (!ready.current) {
      ready.current = true;
      onReady?.();
    }
  });

  return (
    <>
      <group ref={holder}>
        <primitive object={parts.root} />
      </group>
      <mesh ref={shadow} rotation-x={-Math.PI / 2} renderOrder={-1}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}

function Backdrop() {
  const { scene } = useThree();
  useEffect(() => {
    // Plain warm ivory, the same as the page: no painted light streaks.
    scene.background = new THREE.Color("#f8f6f2");
    return () => {
      scene.background = null;
    };
  }, [scene]);
  return null;
}

export function Studio() {
  // A procedural photo studio: large neutral softboxes with dark space between them, so polished
  // metal shows crisp highlights and real contrast. No HDR file to download.
  return (
    <Environment resolution={512} frames={1}>
      <color attach="background" args={["#1c1b1a"]} />
      <Lightformer form="rect" intensity={2.4} color="#fffaf2" position={[0, 5.5, -1]} rotation-x={Math.PI / 2} scale={[10, 4, 1]} />
      <Lightformer form="rect" intensity={3.4} color="#fff4e6" position={[-5.5, 1.2, 2]} rotation-y={Math.PI / 2} scale={[8, 1.6, 1]} />
      <Lightformer form="rect" intensity={2.2} color="#ffffff" position={[5.5, 0.6, 1]} rotation-y={-Math.PI / 2} scale={[8, 1, 1]} />
      <Lightformer form="rect" intensity={1.6} color="#fff7ec" position={[-6, 0.8, 5]} rotation-y={Math.PI / 3.2} scale={[9, 6, 1]} />
      <Lightformer form="rect" intensity={1.1} color="#ffffff" position={[0.5, 0.8, 7]} scale={[6, 3, 1]} />
      <Lightformer form="rect" intensity={4.5} color="#ffffff" position={[-2.5, 2.8, 4]} scale={[0.6, 4.5, 1]} rotation-z={0.5} />
      <Lightformer form="rect" intensity={0.9} color="#f2ece2" position={[0, -4, 2]} rotation-x={-Math.PI / 2.6} scale={[12, 3, 1]} />
      <Lightformer form="ring" intensity={1.4} color="#fff6ea" position={[2.5, 3, 5]} scale={2.2} />
    </Environment>
  );
}

export default function CoinCanvas({
  tier,
  active,
  onReady,
}: {
  tier: Tier;
  active: boolean;
  onReady?: () => void;
}) {
  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={tier === "high" ? [1, 2] : [1, 1.5]}
      camera={{ fov: 30, position: [0, 0, 7.4], near: 0.1, far: 50 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance", preserveDrawingBuffer: false }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.0;
        gl.setClearColor(0xf8f6f2, 1);
      }}
      aria-hidden="true"
    >
      <Backdrop />
      <Studio />
      <directionalLight position={[-3, 4, 5]} intensity={1.2} color="#fff6ea" />
      <directionalLight position={[4, -1, 3]} intensity={0.5} color="#ffffff" />
      <Coin tier={tier} onReady={onReady} />
    </Canvas>
  );
}
