'use client';

/**
 * Night-2 §2.0 — jitter-free village scene.
 *
 * What changed vs Night 1 and why the old view shook:
 * 1. No per-render `target={[...]}` / `ref` closures on the camera controls:
 *    the home target is a module constant, the target is set imperatively
 *    once, and the controls ref is a stable `useRef` object.
 * 2. The scene (almost) never re-renders: per-frame sim values live in the
 *    mutable `sceneLive` store (lib/useSolaris.ts, written every rAF) and are
 *    read inside `useFrame`, which only mutates three.js objects. The exported
 *    component is `memo`'d and ignores continuous snap fields; all static
 *    parts are `memo`'d with no props (render once).
 * 3. `sceneLive` is the single source of truth for the 3D view in live AND
 *    offline mode. `Dynamics` damps every continuous value toward its target
 *    with frame-rate-independent `THREE.MathUtils.damp` (clock time wraps
 *    around midnight) — nothing ever snaps, including on backend poll jumps.
 * 4. OrbitControls + CameraRig are replaced by drei `CameraControls` with
 *    polar limits, distance limits, smooth transitions for the scripted tour
 *    (eased per-frame driver over `setLookAt(..., false)`), and a slow auto-rotate that pauses on user
 *    interaction and resumes after 5 s.
 * 5. Shadow frustum fixed (`bottom={-20}`), one shadow-casting light, tight
 *    frustum, bias + normalBias, 2048 map.
 * 6. Labels stay DOM-based (no runtime font CDN) but gain `occlude` and a
 *    per-frame camera-distance fade driven by `useFrame`, not React state.
 * 7. Perf: dpr capped at [1, 1.5], `AdaptiveDpr` + `PerformanceMonitor`
 *    (SMAA/Vignette drop out under sustained load), instanced trees / poles /
 *    panels / flow dots, one EffectComposer (Bloom + SMAA + subtle Vignette).
 */
import { Component, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  AdaptiveDpr,
  CameraControls,
  ContactShadows,
  Instance,
  Instances,
  PerformanceMonitor,
  useGLTF,
} from '@react-three/drei';
import type { CameraControls as CameraControlsImpl } from '@react-three/drei';
import { Bloom, EffectComposer, SMAA, Vignette } from '@react-three/postprocessing';
import { sceneLive, type FocusKey } from '../lib/useSolaris';
import type { SimSnapshot } from './scene/types';
import { Savanna } from './scene/Savanna';
import { Signs } from './scene/Signs';
import { OFF, S } from './scene/layout';
import { BatteryHut, ChargerStation, ClinicDressing, HomeHouse, ShopDressing } from './scene/Props';

export type CamGoal = {
  pos: [number, number, number];
  tgt: [number, number, number];
};

export type VillageSceneProps = {
  snap: SimSnapshot;
  autoRotate: boolean;
  camGoal: CamGoal | null;
  /** Click-to-focus (Night-2 §2.1). Stable callback; null returns to overview. */
  onFocus: (key: FocusKey | null) => void;
};

/* Debug/verification handles (used by Playwright probes, not by the UI). */
declare global {
  interface Window {
    __solarisFps?: number;
    __solarisCam?: {
      target: () => [number, number, number];
      position: () => [number, number, number];
    };
    /** True once the Blender e-boda GLB has mounted (verify.mjs checks the asset pipeline). */
    __solarisGlb?: boolean;
  }
}

const NIGHT = new THREE.Color(0x0a1030);
const DAY = new THREE.Color(0xc4dcef); // pale hazy daylight sky
const GOLDEN_SKY = new THREE.Color(0xff9a4a);
const GOLDEN_SUN = new THREE.Color(0xff8a3d);
const NOON_SUN = new THREE.Color(0xffeecc);
const MOONLIGHT = new THREE.Color(0x8fa8ff);

/* ---- Stable module-level constants (never re-created per render). ---- */
const DEG = Math.PI / 180;
const CAM_HOME_POS: [number, number, number] = [27, 20, 32];
const CAM_HOME_TGT: [number, number, number] = [1, 1, 1];
const MIN_POLAR = 20 * DEG;
const MAX_POLAR = 80 * DEG;
const MIN_DIST = 6;
const MAX_DIST = 60;
/** Slow drift: full orbit in ~2 min. */
const AUTO_ROTATE_SPEED = 0.05;
const DPR_RANGE: [number, number] = [1, 1.5];
const CAMERA_PROPS = { position: CAM_HOME_POS, fov: 50, near: 0.5, far: 250 };
const GL_PROPS = { antialias: false, powerPreference: 'high-performance' } as const;
const TAG_ZINDEX: [number, number] = [20, 0];

function dayFactor(timeHrs: number): number {
  return Math.max(0, Math.sin(((timeHrs - 6) / 12) * Math.PI));
}

function servedRatio(served: number, requested: number): number {
  if (requested <= 0) return 1;
  return Math.max(0, Math.min(1, served / requested));
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Deterministic pseudo-noise for terrain sculpting (no dependencies). */
function groundNoise(x: number, z: number): number {
  return (
    Math.sin(x * 0.32) * Math.cos(z * 0.27) * 0.45 +
    Math.sin(x * 0.11 + 1.7) * Math.cos(z * 0.14 + 0.6) * 0.85 +
    Math.sin(x * 0.62 + z * 0.44) * 0.12
  );
}

/** Terrain surface height. Flat (≈0) under the village, rolling outside, skirt falling past r=32. */
export function terrainH(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const y = groundNoise(x, z) * smoothstep(16, 24, r);
  return r > 32 ? y - (r - 32) * 1.2 : y;
}

/* Dirt paths from the hub (painted into vertex colors): hub→charger, hub→homes, hub→clinic, solar→hub, battery→hub. */
const PATHS: Array<[[number, number], [number, number]]> = [
  [[0, 0], [0.4, 11.7]],
  [[0, 0], [12.2, 0.5]],
  [[0, 0], [11.6, -7.7]],
  [[-11.6, -5.8], [0, 0]],
  [[-11.6, 5.8], [0, 0]],
];

function distToSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

const GRASS_COL = new THREE.Color(0x6f9a42);
const DRY_COL = new THREE.Color(0x998844);
const MURRAM_COL = new THREE.Color(0x8a5636);

/** Sculpted terrain island: red murram village ground, grass patches, dirt paths, fog-melted rim. */
const Terrain = memo(function Terrain() {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(72, 72, 88, 88);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      pos.setY(i, terrainH(x, z));
      const patch = groundNoise(x * 0.45 + 9.1, z * 0.45 + 3.7);
      c.copy(GRASS_COL).offsetHSL(0, 0, patch * 0.035);
      let pathK = 0;
      for (const [[ax, az], [bx, bz]] of PATHS) {
        const d = distToSeg(x, z, ax, az, bx, bz);
        if (d < 1.4) pathK = Math.max(pathK, 1 - d / 1.4);
      }
      const murramK = Math.max((1 - smoothstep(11, 19, r)) * 0.75, pathK * 0.9);
      c.lerp(MURRAM_COL, murramK);
      c.lerp(DRY_COL, smoothstep(0.55, 0.85, patch) * 0.55 * (1 - murramK));
      const shade = 1 - smoothstep(30, 48, r) * 0.45;
      colors[i * 3] = c.r * shade;
      colors[i * 3 + 1] = c.g * shade;
      colors[i * 3 + 2] = c.b * shade;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial vertexColors roughness={1} metalness={0} />
    </mesh>
  );
});

/* Click-to-focus helpers: stop the event reaching onPointerMissed, show a pointer cursor. */
type FocusHandler = {
  onClick: (e: { stopPropagation: () => void }) => void;
  onPointerOver: () => void;
  onPointerOut: () => void;
};

function focusHandlers(onFocus: (key: FocusKey | null) => void, key: FocusKey): FocusHandler {
  return {
    onClick: (e) => {
      e.stopPropagation();
      onFocus(key);
    },
    onPointerOver: () => {
      document.body.style.cursor = 'pointer';
    },
    onPointerOut: () => {
      document.body.style.cursor = '';
    },
  };
}

/** Frame-rate-independent damp of a clock hour on the 24 h circle. */
function dampHour(cur: number, tgt: number, lambda: number, dt: number): number {
  const diff = ((((tgt - cur) % 24) + 36) % 24) - 12;
  return (cur + diff * (1 - Math.exp(-lambda * dt)) + 24) % 24;
}

/**
 * Damped ("render") values, written by `Dynamics` every frame and read by
 * `Flows`. Together with `sceneLive` (targets) this is the single source of
 * truth for 3D motion — plain mutable fields, zero React state.
 */
const smoothScene = {
  solarW: 0,
  battNet: 0,
  clinic: 0,
  homes: 0,
  shops: 0,
  ev: 0,
};

/** Sky state 0..1, written by Dynamics, read by Starfield/Clouds/Lamps. Plain mutable, zero React state. */
const smoothSky = { starK: 0, nightK: 0, cloudK: 0 };

/** Shared handle for the instanced solar-panel material (midday sun-glint). */
const panelGlintMat: { current: THREE.MeshStandardMaterial | null } = { current: null };

type SmoothState = {
  timeHrs: number;
  solarW: number;
  soc: number;
  clinic: number;
  homes: number;
  shops: number;
  ev: number;
  battNet: number;
  cloudMix: number;
  spikeMix: number;
  glow: number;
};

function freshSmooth(): SmoothState {
  return {
    timeHrs: sceneLive.timeHrs,
    solarW: sceneLive.solarW,
    soc: sceneLive.soc,
    clinic: sceneLive.clinic,
    homes: sceneLive.homes,
    shops: sceneLive.shops,
    ev: sceneLive.ev,
    battNet: sceneLive.battNet,
    cloudMix: sceneLive.cloud ? 1 : 0,
    spikeMix: sceneLive.spike ? 1 : 0,
    glow: 1,
  };
}

const SHRUB_SPOTS: Array<[number, number, number]> = [
  [13, 8, 1],
  [-12, 10, 0.8],
  [12, -14, 1.1],
  [-15, -14, 0.9],
  [20, 2, 1.2],
  [-19, 10, 1],
  [6, -16, 0.85],
  [-6, 17, 0.95],
];

const TREE_SPOTS: Array<[number, number, number]> = [
  [-14, -10, 1.2],
  [14, -12, 1.0],
  [-16, 6, 1.3],
  [16, -2, 0.9],
  [-4, -13, 1.1],
  [5, 13, 1.0],
  [-14, 13, 1.2],
  [19, 9, 1.1],
  [-20, -3, 1.4],
  [20, -7, 1.0],
  [2, -14, 0.9],
  [-2, 16, 1.1],
];

const POLE_SPOTS: Array<[number, number]> = [
  [-4, -2],
  [-4, 2],
  [3, -3],
  [3, 3.5],
  [6, -4.5],
  [6, 5],
];

const HOME_XS = [5.6, 8.4, 11.2];
const HOME_ROOFS = [0x2e7d32, 0x1f5fb4, 0xb23a2a];
const HOME_BANDS = [0x1f5fb4, 0x2e7d32, 0xb23a2a];

/** E-boda ride path endpoints (x, z): staging corner → charger park spot. */
const BODA_PARK: [number, number] = [1.8, 8.3];
const BODA_STAGE: [number, number] = [15, 15.5];
const POST_TOP: [number, number, number] = [0, 1.9, 8];
const EV_STATE_COL = new THREE.Color(0x00e5ff);
const CABLE_PTS = 8;

/* Solar farm: 3 long rows × 5 panels on white frames (like a real mini-grid array). */
const PANEL_ROW_Z = [-5.8, -4.0, -2.2];
const PANEL_COL_X = [-10.6, -9.3, -8.0, -6.7, -5.4];
const PANEL_SPOTS: Array<[number, number]> = PANEL_ROW_Z.flatMap((z) => PANEL_COL_X.map((x): [number, number] => [x, z]));
const PANEL_TILT = -0.45;

/**
 * Everything that never moves. `memo` + stable props = renders exactly once,
 * so the 4 Hz dashboard updates can never disturb it.
 */
const StaticWorld = memo(function StaticWorld({ onFocus }: { onFocus: (key: FocusKey | null) => void }) {
  const solarH = useMemo(() => focusHandlers(onFocus, 'solar'), [onFocus]);
  const battH = useMemo(() => focusHandlers(onFocus, 'battery'), [onFocus]);
  const cliH = useMemo(() => focusHandlers(onFocus, 'clinic'), [onFocus]);
  const homeH = useMemo(() => focusHandlers(onFocus, 'homes'), [onFocus]);
  const shopH = useMemo(() => focusHandlers(onFocus, 'shops'), [onFocus]);
  const evH = useMemo(() => focusHandlers(onFocus, 'ev'), [onFocus]);
  return (
    <group>
      {/* Sculpted terrain island (flat under the village, fog-melted rim). */}
      <Terrain />
      {/* Static capture: nothing on the ground moves, so render once. */}
      <ContactShadows position={[0, 0.02, 0]} opacity={0.45} scale={60} blur={2} far={8} frames={1} />

      <group position={OFF.solar}>
      {/* Solar array: 6 tilted panels near (-8, 1.2, -4), instanced. */}
      <Instances limit={PANEL_SPOTS.length} castShadow receiveShadow frustumCulled={false}>
        <boxGeometry args={[1.24, 0.06, 1.5]} />
        <meshStandardMaterial
          color={0x16307c}
          metalness={0.2}
          roughness={0.35}
          emissive={0x2a4bd0}
          emissiveIntensity={0}
          ref={panelGlintMat}
        />
        {PANEL_SPOTS.map(([x, z]) => (
          <Instance key={`${x},${z}`} position={[x, 1.0, z]} rotation={[PANEL_TILT, 0, 0]} />
        ))}
      </Instances>
      {/* Cell divider cross per panel (reads as cell gaps). */}
      <Instances limit={PANEL_SPOTS.length} frustumCulled={false}>
        <boxGeometry args={[0.03, 0.075, 1.52]} />
        <meshStandardMaterial color={0x0a1f4d} roughness={0.4} />
        {PANEL_SPOTS.map(([x, z]) => (
          <Instance key={`v${x},${z}`} position={[x, 1.0, z]} rotation={[PANEL_TILT, 0, 0]} />
        ))}
      </Instances>
      <Instances limit={PANEL_SPOTS.length} frustumCulled={false}>
        <boxGeometry args={[1.26, 0.075, 0.03]} />
        <meshStandardMaterial color={0x0a1f4d} roughness={0.4} />
        {PANEL_SPOTS.map(([x, z]) => (
          <Instance key={`h${x},${z}`} position={[x, 1.0, z]} rotation={[PANEL_TILT, 0, 0]} />
        ))}
      </Instances>
      {/* White galvanised frames: one long rail under each row + front/back legs. */}
      {PANEL_ROW_Z.map((z) => (
        <mesh key={`rail${z}`} position={[-8, 0.95, z]} castShadow>
          <boxGeometry args={[6.7, 0.07, 0.07]} />
          <meshStandardMaterial color={0xe8ecef} metalness={0.35} roughness={0.4} />
        </mesh>
      ))}
      <Instances limit={PANEL_ROW_Z.length * 8} castShadow frustumCulled={false}>
        <boxGeometry args={[0.06, 1, 0.06]} />
        <meshStandardMaterial color={0xe8ecef} metalness={0.35} roughness={0.4} />
        {PANEL_ROW_Z.flatMap((z) =>
          [-11.2, -9.3, -6.7, -4.8].flatMap((x) => [
            <Instance key={`lf${x},${z}`} position={[x, 0.66, z + 0.6]} scale={[1, 1.32, 1]} />,
            <Instance key={`lb${x},${z}`} position={[x, 0.34, z - 0.6]} scale={[1, 0.68, 1]} />,
          ]),
        )}
      </Instances>
      </group>
      <group position={OFF.battery}>
      {/* Battery hut + white rack cabinet (the glowing charge bar lives in Dynamics). */}
      <BatteryHut />
      </group>
      {/* ESP32 hub box (the blinking LED lives in HubLed). */}
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.2, 0.6, 1.2]} />
        <meshStandardMaterial color={0x263238} roughness={0.6} />
      </mesh>
      {/* ESP32 antenna + red tip light. */}
      <mesh position={[0.45, 1.05, 0.45]}>
        <cylinderGeometry args={[0.02, 0.02, 0.9, 6]} />
        <meshStandardMaterial color={0x37474f} roughness={0.6} />
      </mesh>
      <mesh position={[0.45, 1.52, 0.45]}>
        <sphereGeometry args={[0.055, 8, 8]} />
        <meshStandardMaterial color={0xff5d5d} emissive={0xff5d5d} emissiveIntensity={1.6} toneMapped={false} />
      </mesh>

      <group position={OFF.clinic}>
      {/* Clinic shell + roof cross (window glow lives in Dynamics). */}
      <mesh position={[8, 1.25, -6]} castShadow receiveShadow>
        <boxGeometry args={[3, 2.5, 3]} />
        <meshStandardMaterial color={0xf5f5f5} roughness={0.8} />
      </mesh>
      <mesh position={[8, 2.0, -6]}>
        <boxGeometry args={[3.04, 0.35, 3.04]} />
        <meshStandardMaterial color={0x2f62b0} roughness={0.55} metalness={0.25} />
      </mesh>
      <mesh position={[8, 2.55, -6]}>
        <boxGeometry args={[0.3, 0.06, 1.2]} />
        <meshStandardMaterial color={0xff1744} emissive={0xff1744} emissiveIntensity={0.4} />
      </mesh>
      <mesh position={[8, 2.55, -6]}>
        <boxGeometry args={[1.2, 0.06, 0.3]} />
        <meshStandardMaterial color={0xff1744} emissive={0xff1744} emissiveIntensity={0.4} />
      </mesh>
      {/* Clinic veranda: slab on four posts. */}
      <mesh position={[8, 2.2, -3.6]} castShadow receiveShadow>
        <boxGeometry args={[4.2, 0.15, 1.8]} />
        <meshStandardMaterial color={0x78909c} roughness={0.6} metalness={0.3} />
      </mesh>
      {[6.2, 9.8].map((x) =>
        [-2.9, -4.3].map((z) => (
          <mesh key={`ver-${x},${z}`} position={[x, 1.1, z]} castShadow>
            <cylinderGeometry args={[0.07, 0.07, 2.2, 6]} />
            <meshStandardMaterial color={0x6b4a38} roughness={0.8} />
          </mesh>
        )),
      )}
      {/* Blue band, veranda floor, doors, benches, banana plants, thatched hut. */}
      <ClinicDressing />
      {/* Water tank on a stand (the doc mentions water pumping). */}
      {[-0.5, 0.5].map((dx) =>
        [-0.5, 0.5].map((dz) => (
          <mesh key={`tank-${dx},${dz}`} position={[10.8 + dx, 0.8, -7.5 + dz]} castShadow>
            <boxGeometry args={[0.12, 1.6, 0.12]} />
            <meshStandardMaterial color={0x6b4a38} roughness={0.8} />
          </mesh>
        )),
      )}
      <mesh position={[10.8, 2.15, -7.5]} castShadow receiveShadow>
        <cylinderGeometry args={[0.7, 0.7, 1.1, 12]} />
        <meshStandardMaterial color={0xcfd8dc} roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[10.8, 2.73, -7.5]} castShadow>
        <cylinderGeometry args={[0.72, 0.72, 0.08, 12]} />
        <meshStandardMaterial color={0x0288d1} roughness={0.5} />
      </mesh>
      </group>
      <group position={OFF.homes}>
      {/* Homes shells + roofs + doors (varied colors). */}
      {HOME_XS.map((x, i) => (
        <HomeHouse key={x} x={x} band={HOME_BANDS[i]} roof={HOME_ROOFS[i]} />
      ))}
      </group>
      <group position={OFF.shops}>
      {/* Shops body + painted sign, awnings, crates. */}
      <mesh position={[8, 1, 6]} castShadow receiveShadow>
        <boxGeometry args={[4.5, 2, 2.5]} />
        <meshStandardMaterial color={0xf2efe6} roughness={0.85} />
      </mesh>
      <ShopDressing />
      {[
        [6.1, 0.25, 7.9],
        [6.68, 0.25, 7.8],
        [6.38, 0.76, 7.85],
      ].map(([x, y, z]) => (
        <mesh key={`${x},${y}`} position={[x, y, z]} rotation={[0, 0.3, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.52, 0.52, 0.52]} />
          <meshStandardMaterial color={0x8d6e4a} roughness={0.9} />
        </mesh>
      ))}
      </group>
      <group position={OFF.ev}>
      {/* Charger post (screen + boda live in Dynamics). */}
      <mesh position={[0, 1, 8]} castShadow receiveShadow>
        <boxGeometry args={[0.5, 2, 0.5]} />
        <meshStandardMaterial color={0x37474f} roughness={0.6} />
      </mesh>
      {/* Charger shade roof on four posts. */}
      {[-0.9, 2.7].map((x) =>
        [7.3, 9.1].map((z) => (
          <mesh key={`${x},${z}`} position={[x, 1.3, z]} castShadow>
            <cylinderGeometry args={[0.05, 0.05, 2.6, 8]} />
            <meshStandardMaterial color={0xd5dade} roughness={0.35} metalness={0.5} />
          </mesh>
        )),
      )}
      <mesh position={[0.9, 2.65, 8.2]} castShadow receiveShadow>
        <boxGeometry args={[4.4, 0.12, 2.6]} />
        <meshStandardMaterial color={0xdfe4e8} roughness={0.5} metalness={0.3} />
      </mesh>
      <ChargerStation />
      </group>
      {/* Invisible click proxies: generous hit boxes so judges can't miss thin
          parts (panel gaps, charger post). Sole click handlers — the visible
          meshes carry none, so each click focuses exactly once. */}
      <mesh position={S('solar', [-7.8, 1.2, -4.1])} visible={false} {...solarH}>
        <boxGeometry args={[7.5, 2.2, 4.5]} />
        <meshBasicMaterial />
      </mesh>
      <mesh position={S('battery', [-8, 1.1, 4])} visible={false} {...battH}>
        <boxGeometry args={[2.2, 2.6, 1.8]} />
        <meshBasicMaterial />
      </mesh>
      <mesh position={S('clinic', [8, 1.3, -5.2])} visible={false} {...cliH}>
        <boxGeometry args={[4.4, 2.9, 5.2]} />
        <meshBasicMaterial />
      </mesh>
      {HOME_XS.map((x) => (
        <mesh key={`hit-${x}`} position={S('homes', [x, 1.1, 0])} visible={false} {...homeH}>
          <boxGeometry args={[2.2, 2.6, 2.2]} />
          <meshBasicMaterial />
        </mesh>
      ))}
      <mesh position={S('shops', [8, 1, 6])} visible={false} {...shopH}>
        <boxGeometry args={[4.9, 2.4, 2.9]} />
        <meshBasicMaterial />
      </mesh>
      <mesh position={S('ev', [0.9, 1, 8.15])} visible={false} {...evH}>
        <boxGeometry args={[2.8, 2.4, 1.6]} />
        <meshBasicMaterial />
      </mesh>

      {/* Acacia trees now live in <Savanna> (flat-topped canopies, more of them). */}
      {/* Shrubs, planted on the terrain. */}
      <Instances limit={SHRUB_SPOTS.length} castShadow frustumCulled={false}>
        <sphereGeometry args={[0.65, 8, 6]} />
        <meshStandardMaterial color={0x3d6630} roughness={0.95} />
        {SHRUB_SPOTS.map(([x, z, s]) => (
          <Instance key={`sh${x},${z}`} position={[x, 0.3 * s + terrainH(x, z), z]} scale={[s, 0.6 * s, s]} />
        ))}
      </Instances>

      {/* Power poles, instanced: poles + crossbars. */}
      <Instances limit={POLE_SPOTS.length} castShadow frustumCulled={false}>
        <cylinderGeometry args={[0.09, 0.12, 4, 6]} />
        <meshStandardMaterial color={0x6b4a38} roughness={0.9} />
        {POLE_SPOTS.map(([x, z]) => (
          <Instance key={`${x},${z}`} position={[x, 2, z]} />
        ))}
      </Instances>
      <Instances limit={POLE_SPOTS.length} castShadow frustumCulled={false}>
        <boxGeometry args={[1.2, 0.12, 0.12]} />
        <meshStandardMaterial color={0x6b4a38} roughness={0.9} />
        {POLE_SPOTS.map(([x, z]) => (
          <Instance key={`${x},${z}`} position={[x, 3.5, z]} />
        ))}
      </Instances>
    </group>
  );
});

const HubLed = memo(function HubLed() {
  const mat = useRef<THREE.MeshStandardMaterial | null>(null);
  const rings = useRef<Array<THREE.Mesh | null>>([]);
  const ringMats = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  useFrame(({ clock }) => {
    if (mat.current !== null) mat.current.emissiveIntensity = 1 + Math.sin(clock.elapsedTime * 5);
    // Optimizer heartbeat: expanding rings every 2 s.
    const t = clock.elapsedTime;
    for (let i = 0; i < 3; i += 1) {
      const phase = (t / 2 + i / 3) % 1;
      const m = rings.current[i];
      const mm = ringMats.current[i];
      if (m !== null && m !== undefined) {
        const s = 0.5 + phase * 2.4;
        m.scale.set(s, s, s);
        m.visible = phase < 0.98;
      }
      if (mm !== null && mm !== undefined) mm.opacity = (1 - phase) * 0.45;
    }
  });
  return (
    <group>
      <mesh position={[0, 0.65, 0]}>
        <boxGeometry args={[0.3, 0.1, 0.3]} />
        <meshStandardMaterial ref={mat} color={0x00e676} emissive={0x00e676} emissiveIntensity={1} toneMapped={false} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          ref={(m) => {
            rings.current[i] = m;
          }}
          position={[0, 0.09, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[0.9, 1.0, 40]} />
          <meshBasicMaterial
            ref={(m) => {
              ringMats.current[i] = m;
            }}
            color={0x35d3ff}
            transparent
            opacity={0}
            toneMapped={false}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
});

const TAG_SPOTS: Array<{ position: [number, number, number]; text: string }> = [
  { position: S('solar', [-8, 3.3, -4.2]), text: 'Solar / Jua' },
  { position: S('battery', [-8, 3.4, 4]), text: 'Battery / Betri' },
  { position: [0, 1.8, 0], text: 'ESP32 + AI' },
  { position: S('clinic', [8, 4, -6]), text: 'Clinic / Kliniki' },
  { position: S('homes', [8.4, 3.2, 0]), text: 'Homes / Nyumba' },
  { position: S('shops', [8, 3.4, 6]), text: 'Shops / Maduka' },
  { position: S('ev', [0, 3, 8]), text: 'E-Boda Charger' },
];

type TagEls = { current: Array<HTMLDivElement | null> };

/**
 * Labels are plain DOM nodes in a sibling overlay (not drei <Html>, which mounts a
 * separate React root per label and throws removeChild errors when the page unmounts).
 * Screen position + distance fade are written imperatively each frame (no React state).
 */
const Tags = memo(function Tags({ els }: { els: TagEls }) {
  const anchors = useMemo(() => TAG_SPOTS.map((t) => new THREE.Vector3(...t.position)), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    for (let i = 0; i < anchors.length; i++) {
      const el = els.current[i];
      if (el == null) continue;
      const d = camera.position.distanceTo(anchors[i]);
      v.copy(anchors[i]).project(camera);
      const behind = v.z > 1;
      const o = behind ? 0 : d > 55 ? 0 : d > 38 ? 1 - (d - 38) / 17 : 1;
      el.style.opacity = o.toFixed(2);
      el.style.transform = `translate(-50%, -50%) translate(${((v.x * 0.5 + 0.5) * size.width).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * size.height).toFixed(1)}px)`;
    }
  });
  return null;
});

function TagOverlay({ els }: { els: TagEls }) {
  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: TAG_ZINDEX[0] }}>
      {TAG_SPOTS.map((t, i) => (
        <div
          key={t.text}
          ref={(el) => {
            els.current[i] = el;
          }}
          className="scene-tag"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            opacity: 0,
            background: 'rgba(10,14,20,0.78)',
            color: '#f4f6f8',
            padding: '3px 10px 3px 8px',
            borderRadius: 4,
            borderLeft: '3px solid #f5b301',
            boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
            fontSize: 11.5,
            fontWeight: 600,
            letterSpacing: 0.2,
            whiteSpace: 'nowrap',
          }}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* Hoisted geometry args for Dynamics (r3f rebuilds geometry when `args` identity changes). */
const HEMI_ARGS: [number, number, number] = [0xdcecff, 0x5d6b3e, 0.4];
const SUN_SPHERE_ARGS: [number, number, number] = [1.3, 24, 16];
const CLINIC_WIN_ARGS: [number, number, number] = [2.2, 0.7, 0.05];
const HOME_WIN_ARGS: [number, number, number] = [0.7, 0.5, 0.05];
const SHOP_WIN_ARGS: [number, number, number] = [3.5, 0.8, 0.05];
const BATT_BAR_ARGS: [number, number, number] = [1.5, 1, 1.1];
const EV_SCREEN_ARGS: [number, number, number] = [0.4, 0.5, 0.05];
const BODA_BODY_ARGS: [number, number, number] = [1.6, 0.4, 0.35];
const BODA_WHEEL_ARGS: [number, number, number, number] = [0.32, 0.09, 8, 16];
const SPIKE_POS: [number, number, number] = S('shops', [8, 3, 6]);
const BODA_WHEEL_XS = [-0.65, 0.65];

/**
 * Every sim-driven visual: sun, sky, lights, window glow, battery bar, boda,
 * charger screen, spike light. One `useFrame` damps all continuous values
 * toward `sceneLive` targets and mutates objects — zero React re-renders.
 */
useGLTF.preload('/models/boda.glb');

/** Procedural fallback boda (also the Suspense placeholder while the GLB loads). */
const BodaProcedural = memo(function BodaProcedural() {
  return (
    <group>
      <mesh position={[0, 0.75, 0]} castShadow>
        <boxGeometry args={BODA_BODY_ARGS} />
        <meshStandardMaterial color={0xe53935} roughness={0.5} />
      </mesh>
      {BODA_WHEEL_XS.map((x) => (
        <mesh key={x} position={[x, 0.4, 0]}>
          <torusGeometry args={BODA_WHEEL_ARGS} />
          <meshStandardMaterial color={0x111111} roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
});

/** Blender hero asset. Forward +X, ground origin — matches the procedural frame. */
function BodaGLB() {
  const gltf = useGLTF('/models/boda.glb');
  useEffect(() => {
    gltf.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    window.__solarisGlb = true;
    return () => {
      window.__solarisGlb = false;
    };
  }, [gltf]);
  return <primitive object={gltf.scene} />;
}

/** A failed/missing GLB must never break the scene: fall back to procedural. */
class GlbBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  componentDidCatch(): void {
    window.__solarisGlb = false;
  }
  render(): ReactNode {
    return this.state.failed ? <BodaProcedural /> : this.props.children;
  }
}

const Dynamics = memo(function Dynamics() {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const bg = useMemo(() => new THREE.Color(0x87ceeb), []);
  const fog = useMemo(() => new THREE.Fog(0x87ceeb, 60, 220), []);
  useEffect(() => {
    scene.background = bg;
    scene.fog = fog;
    return () => {
      scene.background = null;
      scene.fog = null;
    };
  }, [scene, bg, fog]);

  const sunLight = useRef<THREE.DirectionalLight | null>(null);
  const moonLight = useRef<THREE.DirectionalLight | null>(null);
  const hemi = useRef<THREE.HemisphereLight | null>(null);
  const spike = useRef<THREE.PointLight | null>(null);
  const sunBall = useRef<THREE.Mesh | null>(null);
  const sunMat = useRef<THREE.MeshBasicMaterial | null>(null);
  const moonBall = useRef<THREE.Mesh | null>(null);
  const moonMat = useRef<THREE.MeshBasicMaterial | null>(null);
  const cliMat = useRef<THREE.MeshStandardMaterial | null>(null);
  const homeMats = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const shopMat = useRef<THREE.MeshStandardMaterial | null>(null);
  const barMesh = useRef<THREE.Mesh | null>(null);
  const barMat = useRef<THREE.MeshStandardMaterial | null>(null);
  const boda = useRef<THREE.Group | null>(null);
  const evMat = useRef<THREE.MeshStandardMaterial | null>(null);
  const evBar = useRef<THREE.Mesh | null>(null);
  const evBarMat = useRef<THREE.MeshStandardMaterial | null>(null);
  const bodaPos = useRef({ x: BODA_STAGE[0], z: BODA_STAGE[1], yaw: 0 });
  const cable = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CABLE_PTS * 3), 3));
    const m = new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.9 });
    const l = new THREE.Line(g, m);
    l.visible = false;
    l.frustumCulled = false;
    return { line: l, geo: g, mat: m };
  }, []);
  useEffect(
    () => () => {
      cable.geo.dispose();
      cable.mat.dispose();
    },
    [cable],
  );
  const pulseMesh = useRef<THREE.Mesh | null>(null);
  const pulseMat = useRef<THREE.MeshBasicMaterial | null>(null);
  const protK = useRef(0);

  const sm = useRef<SmoothState | null>(null);
  if (sm.current === null) sm.current = freshSmooth();
  const tmpColor = useMemo(() => new THREE.Color(), []);
  const tmpColor2 = useMemo(() => new THREE.Color(), []);
  const battTarget = useMemo(() => new THREE.Color(0x66bb6a), []);
  const sunVec = useMemo(() => new THREE.Vector3(28, 8, -8), []);
  const moonVec = useMemo(() => new THREE.Vector3(-30, 20, -14), []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const L = sceneLive;
    const s = sm.current;
    if (s === null) return;
    s.timeHrs = dampHour(s.timeHrs, L.timeHrs, 2.5, dt);
    s.solarW = THREE.MathUtils.damp(s.solarW, L.solarW, 3, dt);
    s.soc = THREE.MathUtils.damp(s.soc, L.soc, 3, dt);
    s.clinic = THREE.MathUtils.damp(s.clinic, L.clinic, 4, dt);
    s.homes = THREE.MathUtils.damp(s.homes, L.homes, 4, dt);
    s.shops = THREE.MathUtils.damp(s.shops, L.shops, 4, dt);
    s.ev = THREE.MathUtils.damp(s.ev, L.ev, 4, dt);
    s.battNet = THREE.MathUtils.damp(s.battNet, L.battNet, 4, dt);
    s.cloudMix = THREE.MathUtils.damp(s.cloudMix, L.cloud ? 1 : 0, 2, dt);
    s.spikeMix = THREE.MathUtils.damp(s.spikeMix, L.spike ? 1 : 0, 3, dt);
    smoothScene.solarW = s.solarW;
    smoothScene.battNet = s.battNet;
    smoothScene.clinic = s.clinic;
    smoothScene.homes = s.homes;
    smoothScene.shops = s.shops;
    smoothScene.ev = s.ev;

    const day = dayFactor(s.timeHrs);
    const dayK = Math.min(1, day * 1.5);
    const nightK = 1 - dayK;
    const golden =
      day > 0.02 && day < 0.42
        ? Math.sin(((day - 0.02) / 0.4) * Math.PI) * (1 - 0.7 * s.cloudMix)
        : 0;
    const ang = ((s.timeHrs - 6) / 12) * Math.PI;
    sunVec.set(28 * Math.cos(ang), 22 * Math.sin(ang), -8);
    const cloudDim = 1 - 0.65 * s.cloudMix;
    if (sunBall.current !== null) {
      sunBall.current.position.copy(sunVec);
      sunBall.current.visible = day > 0.005;
    }
    if (sunMat.current !== null) sunMat.current.color.copy(tmpColor2.copy(NOON_SUN).lerp(GOLDEN_SUN, golden));
    if (sunLight.current !== null) {
      sunLight.current.position.copy(sunVec);
      sunLight.current.intensity = 2.2 * day * cloudDim;
      sunLight.current.color.copy(tmpColor2.copy(NOON_SUN).lerp(GOLDEN_SUN, golden * 0.85));
    }
    if (moonLight.current !== null) moonLight.current.intensity = 0.14 * nightK * (1 - 0.8 * s.cloudMix);
    if (hemi.current !== null) hemi.current.intensity = 0.15 + 0.95 * day * (1 - 0.3 * s.cloudMix);
    tmpColor.copy(NIGHT).lerp(DAY, dayK * (1 - 0.55 * s.cloudMix));
    tmpColor.lerp(GOLDEN_SKY, golden * 0.5);
    bg.copy(tmpColor);
    fog.color.copy(tmpColor);
    gl.toneMappingExposure = 0.85 + 0.42 * dayK;
    // Moon rises at 18:00, sets at 06:00; stars fade with night.
    const mang = ((s.timeHrs - 18) / 12) * Math.PI;
    moonVec.set(30 * Math.cos(mang), 24 * Math.sin(mang), -14);
    if (moonBall.current !== null) {
      moonBall.current.position.copy(moonVec);
      moonBall.current.visible = moonVec.y > 1 && nightK > 0.2;
    }
    if (moonMat.current !== null) {
      moonMat.current.opacity = Math.max(0, Math.min(1, (nightK - 0.2) * 2.2)) * (1 - 0.85 * s.cloudMix);
    }
    // Midday sun-glint on the panels (peaks at solar noon, gone under cloud).
    if (panelGlintMat.current !== null) {
      panelGlintMat.current.emissiveIntensity = Math.max(0, day - 0.75) * 2.4 * (1 - 0.9 * s.cloudMix);
    }
    smoothSky.starK = Math.max(0, Math.min(1, (nightK - 0.3) * 2.5)) * (1 - 0.9 * s.cloudMix);
    smoothSky.nightK = nightK;
    smoothSky.cloudK = s.cloudMix;

    s.glow = THREE.MathUtils.damp(s.glow, day < 0.3 ? 2 : 0.4, 3, dt);
    const cliRatio = servedRatio(s.clinic, L.reqClinic);
    const homeRatio = servedRatio(s.homes, L.reqHomes);
    const shopRatio = servedRatio(s.shops, L.reqShops);
    // Low-battery drama: non-critical lights die one by one as SOC falls; the clinic holds to 5%.
    if (cliMat.current !== null) cliMat.current.emissiveIntensity = s.glow * cliRatio * smoothstep(3, 6, s.soc);
    homeMats.current.forEach((m, i) => {
      if (m !== null) m.emissiveIntensity = s.glow * homeRatio * smoothstep(9 + i * 2.5, 12 + i * 2.5, s.soc);
    });
    // Shops flicker visibly while the optimizer throttles them.
    const shedK = 1 - smoothstep(0.9, 0.99, shopRatio);
    const e = clock.elapsedTime;
    const flick = 0.6 + 0.4 * Math.sin(e * 31.7) * Math.sin(e * 17.3 + 2.0);
    if (shopMat.current !== null) {
      shopMat.current.emissiveIntensity = s.glow * shopRatio * smoothstep(17, 20, s.soc) * (1 - shedK * (1 - flick));
    }
    // Clinic protective pulse: clinic fully served while others are shed.
    const protecting =
      cliRatio > 0.98 && (homeRatio < 0.98 || shopRatio < 0.98 || (L.evReq > 1 && s.ev < L.evReq * 0.5)) ? 1 : 0;
    protK.current = THREE.MathUtils.damp(protK.current, protecting, 3, dt);
    if (pulseMat.current !== null) pulseMat.current.opacity = protK.current * (0.3 + 0.18 * Math.sin(e * 4));
    if (pulseMesh.current !== null) {
      pulseMesh.current.visible = protK.current > 0.02;
      const ps = 1 + 0.04 * Math.sin(e * 4);
      pulseMesh.current.scale.set(ps, ps, ps);
    }

    const sy = Math.max(0.02, (s.soc / 100) * 1.9);
    if (barMesh.current !== null) {
      barMesh.current.scale.set(1, sy, 1);
      barMesh.current.position.set(-8, sy / 2 + 0.05, 4);
    }
    if (barMat.current !== null) {
      battTarget.setHex(s.soc < 20 ? 0xe53935 : s.soc < 50 ? 0xffb300 : 0x66bb6a);
      barMat.current.color.lerp(battTarget, 1 - Math.exp(-3 * dt));
      barMat.current.emissive.copy(barMat.current.color);
    }

    if (spike.current !== null) {
      spike.current.intensity = 6 * s.spikeMix;
      spike.current.visible = s.spikeMix > 0.02;
    }
    // E-boda rides in along the ground when a session starts, rides away when done.
    const bodaTarget = L.bodaVisible ? BODA_PARK : BODA_STAGE;
    const bp = bodaPos.current;
    const nx = THREE.MathUtils.damp(bp.x, bodaTarget[0], 0.9, dt);
    const nz = THREE.MathUtils.damp(bp.z, bodaTarget[1], 0.9, dt);
    if (Math.hypot(nx - bp.x, nz - bp.z) > 0.0004) {
      const targetYaw = Math.atan2(-(nz - bp.z), nx - bp.x);
      let dy = targetYaw - bp.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      bp.yaw += dy * Math.min(1, dt * 4);
    }
    bp.x = nx;
    bp.z = nz;
    const bodaY = terrainH(bp.x, bp.z);
    const parked = Math.hypot(bp.x - BODA_PARK[0], bp.z - BODA_PARK[1]) < 0.6;
    const away = Math.hypot(bp.x - BODA_STAGE[0], bp.z - BODA_STAGE[1]) < 0.8;
    if (boda.current !== null) {
      boda.current.visible = L.bodaVisible || !away;
      boda.current.position.set(bp.x, bodaY, bp.z);
      boda.current.rotation.y = bp.yaw;
    }
    // Charger state: off / charging (cyan) / throttled (amber) / waiting (red).
    const evState = !L.bodaVisible ? 0 : L.charging ? (s.ev >= L.evReq - 1 ? 1 : 2) : 3;
    EV_STATE_COL.set(evState === 1 ? 0x00e5ff : evState === 2 ? 0xffb300 : evState === 3 ? 0xff5d5d : 0x00e5ff);
    if (evMat.current !== null) {
      evMat.current.color.lerp(EV_STATE_COL, 1 - Math.exp(-6 * dt));
      evMat.current.emissive.copy(evMat.current.color);
      const glowT =
        evState === 0 ? 0 : evState === 1 ? 1.5 + Math.sin(e * 6.67) : evState === 2 ? 1.2 + 0.6 * Math.sin(e * 3.1) : 0.9;
      evMat.current.emissiveIntensity = THREE.MathUtils.damp(evMat.current.emissiveIntensity, glowT, 6, dt);
    }
    // Charge progress bar on the screen.
    const prog = L.evProgress;
    if (evBar.current !== null) {
      evBar.current.visible = L.bodaVisible && prog > 0.005;
      evBar.current.scale.set(Math.max(0.001, 0.34 * prog), 0.06, 0.01);
      evBar.current.position.set(-0.17 + 0.17 * prog, 1.32, 8.285);
    }
    if (evBarMat.current !== null) {
      evBarMat.current.color.lerp(EV_STATE_COL, 1 - Math.exp(-6 * dt));
      evBarMat.current.emissive.copy(evBarMat.current.color);
    }
    // Sagging charge cable, connected only while parked.
    const connected = L.bodaVisible && parked;
    cable.line.visible = connected;
    if (connected) {
      const attr = cable.geo.attributes.position as THREE.BufferAttribute;
      const ax = POST_TOP[0];
      const ay = POST_TOP[1];
      const az = POST_TOP[2];
      const bx = bp.x - 0.2;
      const by = bodaY + 0.9;
      const bz = bp.z;
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2 - 0.35;
      const mz = (az + bz) / 2;
      for (let i = 0; i < CABLE_PTS; i += 1) {
        const t = i / (CABLE_PTS - 1);
        const u = 1 - t;
        attr.setXYZ(
          i,
          u * u * ax + 2 * u * t * mx + t * t * bx,
          u * u * ay + 2 * u * t * my + t * t * by,
          u * u * az + 2 * u * t * mz + t * t * bz,
        );
      }
      attr.needsUpdate = true;
    }
    cable.mat.color.lerp(EV_STATE_COL, 1 - Math.exp(-6 * dt));
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={HEMI_ARGS} />
      {/* The single shadow-casting light. Frustum fits the village (±20);
          bottom is -20 (was +20, a degenerate frustum). */}
      <directionalLight
        ref={sunLight}
        color={0xffeecc}
        intensity={1}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-camera-near={1}
        shadow-camera-far={80}
        shadow-bias={-0.0002}
        shadow-normalBias={0.02}
      />
      <mesh ref={sunBall}>
        <sphereGeometry args={SUN_SPHERE_ARGS} />
        <meshBasicMaterial ref={sunMat} color={0xffcc33} toneMapped={false} fog={false} />
      </mesh>
      {/* Moonlight: faint cool fill, no shadows (the sun light stays the single shadow caster). */}
      <directionalLight ref={moonLight} position={[-30, 24, -14]} color={MOONLIGHT} intensity={0} />
      <mesh ref={moonBall} visible={false}>
        <sphereGeometry args={[1.8, 24, 16]} />
        <meshBasicMaterial ref={moonMat} color={0xe8ecf5} transparent opacity={0} toneMapped={false} fog={false} />
      </mesh>
      <pointLight ref={spike} position={SPIKE_POS} color={0xff7043} intensity={0} distance={12} visible={false} />

      <group position={OFF.clinic}><mesh name="Clinic_Shield" ref={pulseMesh} position={[8, 0.07, -6]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[2.3, 2.6, 48]} />
        <meshBasicMaterial ref={pulseMat} color={0x35d3ff} transparent opacity={0} toneMapped={false} depthWrite={false} />
      </mesh></group>
      <group position={OFF.clinic}><mesh name="Clinic_Window" position={[8, 1.4, -4.48]}>
        <boxGeometry args={CLINIC_WIN_ARGS} />
        <meshStandardMaterial
          ref={cliMat}
          color={0xffe08a}
          emissive={0xffc94d}
          emissiveIntensity={1}
          toneMapped={false}
        />
      </mesh></group>
      {HOME_XS.map((x, i) => (
        <group key={x} position={OFF.homes}><mesh name={`Home_Window_${i}`} position={[x + 0.3, 0.8, 0.86]}>
          <boxGeometry args={HOME_WIN_ARGS} />
          <meshStandardMaterial
            ref={(m) => {
              homeMats.current[i] = m;
            }}
            color={0xffe08a}
            emissive={0xffc94d}
            emissiveIntensity={1}
            toneMapped={false}
          />
        </mesh></group>
      ))}
      <group position={OFF.shops}><mesh name="Shop_Window" position={[8, 1.1, 7.27]}>
        <boxGeometry args={SHOP_WIN_ARGS} />
        <meshStandardMaterial
          ref={shopMat}
          color={0xffe08a}
          emissive={0xffc94d}
          emissiveIntensity={1}
          toneMapped={false}
        />
      </mesh></group>

      <group position={OFF.battery}><mesh name="Battery_Level" ref={barMesh} position={[-8, 1, 4]}>
        <boxGeometry args={BATT_BAR_ARGS} />
        <meshStandardMaterial
          ref={barMat}
          color={0x66bb6a}
          emissive={0x66bb6a}
          emissiveIntensity={0.6}
          toneMapped={false}
        />
      </mesh></group>

      <group position={OFF.ev}><mesh name="EV_Screen" position={[0, 1.5, 8.27]}>
        <boxGeometry args={EV_SCREEN_ARGS} />
        <meshStandardMaterial
          ref={evMat}
          color={0x00e5ff}
          emissive={0x00e5ff}
          emissiveIntensity={0}
          toneMapped={false}
        />
      </mesh></group>
      <group position={OFF.ev}><mesh name="EV_Progress" ref={evBar} position={[-0.17, 1.32, 8.285]} visible={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          ref={evBarMat}
          color={0x00e5ff}
          emissive={0x00e5ff}
          emissiveIntensity={1.2}
          toneMapped={false}
        />
      </mesh></group>
      <primitive object={cable.line} />
      <group position={OFF.ev}><group ref={boda} position={[BODA_STAGE[0], 0, BODA_STAGE[1]]} visible={false}>
        <GlbBoundary>
          <Suspense fallback={<BodaProcedural />}>
            <BodaGLB />
          </Suspense>
        </GlbBoundary>
      </group></group>
    </>
  );
});

type FlowVia = readonly [number, number, number];
const FLOW_DEFS = [
  { a: S('solar', [-8, 1.3, -4]), b: [0, 0.6, 0] as const, via: S('solar', [-3, 4, -4], 0.5), color: 0xffd54f, key: 'solarW' as const },
  { a: S('battery', [-8, 1.2, 4]), b: [0, 0.6, 0] as const, color: 0x66bb6a, key: 'battNet' as const },
  { a: [0, 0.6, 0] as const, b: S('clinic', [8, 1, -4.4]), via: S('clinic', [4, 4, -2], 0.5), color: 0xff5252, key: 'clinic' as const },
  { a: [0, 0.6, 0] as const, b: S('homes', [8.4, 0.8, 0.9]), via: S('homes', [3, 4, 5], 0.5), color: 0xffffff, key: 'homes' as const },
  { a: [0, 0.6, 0] as const, b: S('shops', [8, 1, 7.2]), via: S('shops', [0, 4, 3], 0.5), color: 0x42a5f5, key: 'shops' as const },
  { a: [0, 0.6, 0] as const, b: S('ev', [0, 1.2, 8.3]), via: S('ev', [0, 4, 3], 0.5), color: 0x00e5ff, key: 'ev' as const },
] satisfies Array<{ a: FlowVia; b: FlowVia; via?: FlowVia; color: number; key: keyof typeof smoothScene }>;
const DOTS_PER_FLOW = 8;
const FLOW_COUNT = FLOW_DEFS.length;
const DOT_COUNT = FLOW_COUNT * DOTS_PER_FLOW;

/**
 * Energy-flow particles: ONE InstancedMesh (48 dots, per-instance color) plus
 * 6 static cable tubes draped hub→pole-top→building, driven by a single
 * `useFrame` from the damped `smoothScene` watts. Negative watts reverse the
 * drift (battery charging).
 */
const Flows = memo(function Flows() {
  const mesh = useMemo(() => {
    const g = new THREE.SphereGeometry(0.16, 8, 6);
    const m = new THREE.MeshBasicMaterial({ toneMapped: false });
    const im = new THREE.InstancedMesh(g, m, DOT_COUNT);
    im.frustumCulled = false;
    const c = new THREE.Color();
    FLOW_DEFS.forEach((f, i) => {
      c.setHex(f.color);
      for (let j = 0; j < DOTS_PER_FLOW; j += 1) im.setColorAt(i * DOTS_PER_FLOW + j, c);
    });
    if (im.instanceColor !== null) im.instanceColor.needsUpdate = true;
    const dummy = new THREE.Object3D();
    dummy.position.set(0, -100, 0);
    dummy.scale.setScalar(0.0001);
    dummy.updateMatrix();
    for (let k = 0; k < DOT_COUNT; k += 1) im.setMatrixAt(k, dummy.matrix);
    im.instanceMatrix.needsUpdate = true;
    return im;
  }, []);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh],
  );

  // Cables drape hub→pole-top→building; particles ride the same curves.
  const curves = useMemo(
    () =>
      FLOW_DEFS.map((f) => {
        const pts = [new THREE.Vector3(f.a[0], f.a[1], f.a[2])];
        if (f.via !== undefined) pts.push(new THREE.Vector3(f.via[0], f.via[1], f.via[2]));
        else {
          const mid = new THREE.Vector3(f.a[0], f.a[1], f.a[2])
            .add(new THREE.Vector3(f.b[0], f.b[1], f.b[2]))
            .multiplyScalar(0.5);
          mid.y = Math.min(f.a[1], f.b[1]) + 0.8;
          pts.push(mid);
        }
        pts.push(new THREE.Vector3(f.b[0], f.b[1], f.b[2]));
        return new THREE.CatmullRomCurve3(pts);
      }),
    [],
  );

  const cables = useMemo(() => {
    const grp = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x1c2126 });
    curves.forEach((c) => {
      grp.add(new THREE.Mesh(new THREE.TubeGeometry(c, 20, 0.035, 6), mat));
    });
    return grp;
  }, [curves]);
  useEffect(
    () => () => {
      for (const o of cables.children) {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      }
      const first = cables.children[0] as THREE.Mesh | undefined;
      if (first !== undefined) (first.material as THREE.Material).dispose();
    },
    [cables],
  );
  // Festoon string lights: coloured bulbs hung just under every cable.
  const bulbs = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    curves.forEach((c) => {
      const n = Math.max(4, Math.round(c.getLength() / 0.9));
      for (let k = 1; k < n; k += 1) pts.push(c.getPoint(k / n).add(new THREE.Vector3(0, -0.13, 0)));
    });
    const g = new THREE.SphereGeometry(0.075, 8, 6);
    const m = new THREE.MeshBasicMaterial({ toneMapped: false });
    const im = new THREE.InstancedMesh(g, m, pts.length);
    const palette = [0xffd54f, 0xff5252, 0x42a5f5, 0x66bb6a, 0xfff3e0];
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    pts.forEach((pt, i) => {
      o.position.copy(pt);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      im.setColorAt(i, col.setHex(palette[i % palette.length]));
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor !== null) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    return im;
  }, [curves]);
  useEffect(
    () => () => {
      bulbs.geometry.dispose();
      (bulbs.material as THREE.Material).dispose();
      bulbs.dispose();
    },
    [bulbs],
  );
  const phases = useRef<number[]>([0, 0, 0, 0, 0, 0]);
  const speeds = useRef<number[]>([0, 0, 0, 0, 0, 0]);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    // Bulbs: soft coloured glass by day, glowing (bloom) at night.
    (bulbs.material as THREE.MeshBasicMaterial).color.setScalar(0.7 + smoothSky.nightK * 1.1);
    for (let i = 0; i < FLOW_COUNT; i += 1) {
      const w = smoothScene[FLOW_DEFS[i].key];
      const target = Math.abs(w) > 2 ? Math.sign(w) * (0.3 + Math.abs(w) / 400) : 0;
      const sp = THREE.MathUtils.damp(speeds.current[i], target, 3, dt);
      speeds.current[i] = sp;
      phases.current[i] = (phases.current[i] + dt * sp + 1) % 1;
      const curve = curves[i];
      const sc = Math.max(0.0001, Math.min(1, Math.abs(sp) * 2.5));
      for (let j = 0; j < DOTS_PER_FLOW; j += 1) {
        curve.getPoint((phases.current[i] + j / DOTS_PER_FLOW) % 1, dummy.position);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        mesh.setMatrixAt(i * DOTS_PER_FLOW + j, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <primitive object={cables} />
      <primitive object={bulbs} />
      <primitive object={mesh} />
    </group>
  );
});

/**
 * Custom starfield: 900 seeded points on the upper dome, 2 px, faded by
 * `smoothSky.starK` in useFrame. Own geometry (no runtime asset, no CDN).
 */
const STAR_COUNT = 900;

const Starfield = memo(function Starfield() {
  const mat = useRef<THREE.PointsMaterial | null>(null);
  const pts = useRef<THREE.Points | null>(null);
  const geo = useMemo(() => {
    let seed = 1337;
    const rnd = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    const g = new THREE.BufferGeometry();
    const arr = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i += 1) {
      const az = rnd() * Math.PI * 2;
      const el = Math.asin(rnd() * 0.98 + 0.02);
      const r = 130 + rnd() * 30;
      arr[i * 3] = r * Math.cos(el) * Math.cos(az);
      arr[i * 3 + 1] = r * Math.sin(el);
      arr[i * 3 + 2] = r * Math.cos(el) * Math.sin(az);
    }
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  useFrame(() => {
    const k = smoothSky.starK;
    if (pts.current !== null) pts.current.visible = k > 0.02;
    if (mat.current !== null) mat.current.opacity = k;
  });
  return (
    <points ref={pts} geometry={geo} frustumCulled={false} visible={false}>
      <pointsMaterial
        ref={mat}
        size={2.2}
        sizeAttenuation={false}
        color={0xcfe0ff}
        transparent
        opacity={0}
        fog={false}
        depthWrite={false}
      />
    </points>
  );
});

const CLOUD_PUFFS: Array<{ base: [number, number, number]; range: number; speed: number; phase: number; scale: number }> = [
  { base: [-13, 13, -9], range: 4, speed: 0.16, phase: 0, scale: 1.5 },
  { base: [-1, 14, -11], range: 5, speed: 0.11, phase: 2.1, scale: 1.7 },
  { base: [10, 13, -5], range: 4, speed: 0.13, phase: 4.2, scale: 1.4 },
  { base: [-6, 13.5, 7], range: 4, speed: 0.09, phase: 1.3, scale: 1.3 },
  { base: [16, 14, 6], range: 5, speed: 0.12, phase: 3.1, scale: 1.4 },
];

const CLOUD_BLOBS: Array<{ o: [number, number, number]; s: number }> = [
  { o: [0, 0, 0], s: 1 },
  { o: [1.8, -0.3, 0.5], s: 0.75 },
  { o: [-1.7, -0.35, -0.4], s: 0.7 },
  { o: [0.4, 0.75, -0.6], s: 0.62 },
];

/** Storm clouds for the Cloud scenario: drift in, dim the sky, drift out. One shared material. */
const Clouds = memo(function Clouds() {
  const grp = useRef<THREE.Group | null>(null);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 1, transparent: true, opacity: 0 }),
    [],
  );
  const puffs = useRef<Array<THREE.Group | null>>([]);
  const blobGeo = useMemo(() => new THREE.SphereGeometry(2.2, 12, 10), []);
  useEffect(() => () => {
    mat.dispose();
    blobGeo.dispose();
  }, [mat, blobGeo]);
  useFrame(({ clock }) => {
    const k = smoothSky.cloudK;
    if (grp.current !== null) grp.current.visible = k > 0.02;
    mat.opacity = k * 0.94;
    const t = clock.elapsedTime;
    CLOUD_PUFFS.forEach((p, i) => {
      const g = puffs.current[i];
      if (g !== null && g !== undefined) {
        g.position.set(p.base[0] + Math.sin(t * p.speed + p.phase) * p.range, p.base[1], p.base[2]);
      }
    });
  });
  return (
    <group ref={grp} visible={false}>
      {CLOUD_PUFFS.map((p, i) => (
        <group
          key={i}
          ref={(g) => {
            puffs.current[i] = g;
          }}
          position={p.base}
          scale={p.scale}
        >
          {CLOUD_BLOBS.map((b, j) => (
            <mesh
              key={j}
              geometry={blobGeo}
              material={mat}
              position={[b.o[0], b.o[1], b.o[2]]}
              scale={[b.s, b.s * 0.55, b.s]}
            />
          ))}
        </group>
      ))}
    </group>
  );
});

const LAMP_SPOTS: Array<[number, number]> = [
  [4, 6.5],
  [-2.5, 3.5],
];

/** Street lamps: dark by day, warm glowing heads at night. */
const Lamps = memo(function Lamps() {
  const headMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: 0x444444,
        emissive: 0xffd9a0,
        emissiveIntensity: 0,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => headMat.dispose(), [headMat]);
  useFrame(() => {
    headMat.emissiveIntensity = 2.6 * smoothSky.nightK;
  });
  return (
    <group>
      {LAMP_SPOTS.map(([x, z]) => (
        <group key={`${x},${z}`} position={[x, 0, z]}>
          <mesh position={[0, 1.6, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.09, 3.2, 6]} />
            <meshStandardMaterial color={0x37474f} roughness={0.7} />
          </mesh>
          <mesh position={[0, 3.3, 0]} material={headMat}>
            <sphereGeometry args={[0.17, 10, 8]} />
          </mesh>
        </group>
      ))}
      {/* Door lamps above each home entrance (share the night-driven glow). */}
      {HOME_XS.map((x) => (
        <mesh key={`doorlamp${x}`} position={[x - 0.55, 1.2, 0.88]} material={headMat}>
          <sphereGeometry args={[0.07, 8, 6]} />
        </mesh>
      ))}
    </group>
  );
});

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Tour glide duration (seconds at full frame rate; stretches, never snaps, under hitches). */
const TOUR_GLIDE_S = 2.2;
const _glidePos = new THREE.Vector3();
const _glideTgt = new THREE.Vector3();

type TourAnim = {
  t: number;
  fp: THREE.Vector3;
  ft: THREE.Vector3;
  tp: THREE.Vector3;
  tt: THREE.Vector3;
};

/**
 * Camera: drei CameraControls (replaces OrbitControls + CameraRig).
 * - Polar 20–80°, distance 6–60, smooth damping.
 * - Scripted tour poses arrive as `camGoal` and glide over ~2.2 s with an
 *   eased per-frame driver (hitch-proof: progress uses dt clamped to 50 ms,
 *   so a slow frame stretches the glide instead of teleporting).
 * - Slow auto-rotate (azimuth drift) pauses while the user interacts and
 *   ramps back up 5 s after they let go; off entirely during the tour.
 */
function CameraRig({ camGoal, autoRotate }: { camGoal: CamGoal | null; autoRotate: boolean }) {
  const controls = useRef<CameraControlsImpl | null>(null);
  const st = useRef({ interacting: false, resumeAt: 0 });
  const spin = useRef(0);
  const anim = useRef<TourAnim | null>(null);
  const autoRef = useRef(autoRotate);
  autoRef.current = autoRotate;
  const tourRef = useRef(camGoal !== null);
  tourRef.current = camGoal !== null;

  useEffect(() => {
    const c = controls.current;
    if (c === null) return;
    c.setTarget(CAM_HOME_TGT[0], CAM_HOME_TGT[1], CAM_HOME_TGT[2], false);
    const v = new THREE.Vector3();
    window.__solarisCam = {
      target: () => {
        c.getTarget(v);
        return [v.x, v.y, v.z];
      },
      position: () => {
        c.getPosition(v);
        return [v.x, v.y, v.z];
      },
    };
    return () => {
      window.__solarisCam = undefined;
    };
  }, []);

  useEffect(() => {
    if (camGoal === null) {
      anim.current = null;
      return;
    }
    const c = controls.current;
    if (c === null) return;
    const fp = new THREE.Vector3();
    const ft = new THREE.Vector3();
    c.getPosition(fp);
    c.getTarget(ft);
    anim.current = {
      t: 0,
      fp,
      ft,
      tp: new THREE.Vector3(camGoal.pos[0], camGoal.pos[1], camGoal.pos[2]),
      tt: new THREE.Vector3(camGoal.tgt[0], camGoal.tgt[1], camGoal.tgt[2]),
    };
  }, [camGoal]);

  const handleStart = useCallback(() => {
    st.current.interacting = true;
    /* The user grabbed the camera mid-glide: hand over control immediately. */
    anim.current = null;
  }, []);
  const handleEnd = useCallback(() => {
    st.current.interacting = false;
    st.current.resumeAt = performance.now() + 5000;
  }, []);

  useFrame((_, rawDt) => {
    const c = controls.current;
    if (c === null) return;
    // Wall-clock pacing down to ~4 fps; bigger hitches stretch the motion instead of snapping.
    const dt = Math.min(rawDt, 0.25);
    const s = st.current;
    const want =
      autoRef.current && !tourRef.current && !s.interacting && performance.now() >= s.resumeAt;
    spin.current = THREE.MathUtils.damp(spin.current, want ? AUTO_ROTATE_SPEED : 0, 4, dt);
    if (Math.abs(spin.current) > 1e-4) c.azimuthAngle += spin.current * dt;
    const a = anim.current;
    if (a !== null && !s.interacting) {
      a.t += dt / TOUR_GLIDE_S;
      const k = a.t >= 1 ? 1 : easeInOutCubic(a.t);
      _glidePos.lerpVectors(a.fp, a.tp, k);
      _glideTgt.lerpVectors(a.ft, a.tt, k);
      void c.setLookAt(_glidePos.x, _glidePos.y, _glidePos.z, _glideTgt.x, _glideTgt.y, _glideTgt.z, false);
      if (a.t >= 1) anim.current = null;
    }
  });

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minPolarAngle={MIN_POLAR}
      maxPolarAngle={MAX_POLAR}
      minDistance={MIN_DIST}
      maxDistance={MAX_DIST}
      smoothTime={0.8}
      draggingSmoothTime={0.15}
      dollySpeed={0.8}
      onStart={handleStart}
      onEnd={handleEnd}
    />
  );
}

function Effects({ degraded }: { degraded: boolean }) {
  return (
    <EffectComposer multisampling={0}>
      <Bloom luminanceThreshold={0.55} intensity={degraded ? 0.35 : 0.6} mipmapBlur />
      {!degraded && <SMAA />}
      {!degraded && <Vignette offset={0.3} darkness={0.45} />}
    </EffectComposer>
  );
}

/** Always-on cheap sampler: Playwright probes read `window.__solarisFps`. */
const FpsProbe = memo(function FpsProbe() {
  const acc = useRef({ n: 0, t: 0 });
  useFrame(() => {
    const a = acc.current;
    if (a.t === 0) a.t = performance.now();
    a.n += 1;
    const now = performance.now();
    if (now - a.t >= 500) {
      const fps = (a.n * 1000) / (now - a.t);
      window.__solarisFps = Math.round(fps * 10) / 10;
      const el = document.getElementById('solaris-fps');
      if (el !== null) el.textContent = `${window.__solarisFps.toFixed(0)} fps`;
      a.n = 0;
      a.t = now;
    }
  });
  return null;
});

function VillageSceneInner({ autoRotate, camGoal, onFocus }: VillageSceneProps) {
  const [degraded, setDegraded] = useState(false);
  const tagEls = useRef<Array<HTMLDivElement | null>>([]);
  /* Stop rendering entirely while the scene is scrolled out of view (frees the GPU for the page). */
  const wrap = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = wrap.current;
    if (el === null) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const mountT = useRef(0);
  if (mountT.current === 0) mountT.current = performance.now();
  /* Distinguish click-to-deselect from orbit drags: only a near-stationary
   * press that misses every mesh returns to overview. */
  const downAt = useRef<{ x: number; y: number } | null>(null);
  const handlePointerDown = useCallback((e: { clientX: number; clientY: number }) => {
    downAt.current = { x: e.clientX, y: e.clientY };
  }, []);
  const handlePointerMissed = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const d = downAt.current;
      downAt.current = null;
      if (d === null) {
        onFocus(null);
        return;
      }
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) onFocus(null);
    },
    [onFocus],
  );
  /* Ignore slow frames during load/shader warmup so quality starts high. */
  const onDecline = useCallback(() => {
    if (performance.now() - mountT.current > 4000) setDegraded(true);
  }, []);
  const onIncline = useCallback(() => {
    setDegraded(false);
  }, []);
  const showFps = useMemo(
    () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('fps'),
    [],
  );
  return (
    <div ref={wrap} style={{ position: 'relative', width: '100%', height: '100%' }} onPointerDown={handlePointerDown}>
      {showFps && (
        <div
          id="solaris-fps"
          style={{
            position: 'absolute',
            left: 8,
            bottom: 8,
            zIndex: 30,
            background: 'rgba(0,0,0,0.65)',
            color: '#7dff9a',
            fontSize: 11,
            fontFamily: 'monospace',
            padding: '2px 6px',
            borderRadius: 4,
            pointerEvents: 'none',
          }}
        >
          -- fps
        </div>
      )}
      <TagOverlay els={tagEls} />
      <Canvas
        frameloop={visible ? 'always' : 'never'}
        shadows
        dpr={DPR_RANGE}
        camera={CAMERA_PROPS}
        gl={GL_PROPS}
        onPointerMissed={handlePointerMissed}
      >
        <PerformanceMonitor onDecline={onDecline} onIncline={onIncline} flipflops={3} ms={500}>
          <StaticWorld onFocus={onFocus} />
          <Savanna terrainH={terrainH} paths={PATHS} treeSpots={TREE_SPOTS} sky={smoothSky} />
          <Signs />
          <HubLed />
          <Tags els={tagEls} />
          <Dynamics />
          <Flows />
          <Starfield />
          <Clouds />
          <Lamps />
          <CameraRig camGoal={camGoal} autoRotate={autoRotate} />
          <FpsProbe />
          <Effects degraded={degraded} />
        </PerformanceMonitor>
        <AdaptiveDpr />
      </Canvas>
    </div>
  );
}

/**
 * The scene ignores continuous sim values (they arrive via `sceneLive` + damping),
 * so dashboard updates at 4 Hz must not re-render it — only camera intent and
 * discrete state flips get through.
 */
function scenePropsEqual(prev: VillageSceneProps, next: VillageSceneProps): boolean {
  return (
    prev.autoRotate === next.autoRotate &&
    prev.camGoal === next.camGoal &&
    prev.snap.evStatus === next.snap.evStatus &&
    prev.snap.cloudActive === next.snap.cloudActive &&
    prev.snap.spikeActive === next.snap.spikeActive &&
    prev.snap.backendMode === next.snap.backendMode &&
    prev.snap.stateKey === next.snap.stateKey
  );
}

const VillageScene = memo(VillageSceneInner, scenePropsEqual);
export default VillageScene;
