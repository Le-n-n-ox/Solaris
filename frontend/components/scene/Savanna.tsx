'use client';

/**
 * Savanna dressing for the village: dense grass tufts, flat-topped acacias,
 * a distant plain and mountain ridges on the horizon. Everything is built
 * once into instanced / merged geometry (a few draw calls total) and is
 * deterministic (seeded RNG), so the scene looks identical on every load.
 */
import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

type Seg = [[number, number], [number, number]];

export type SavannaProps = {
  terrainH: (x: number, z: number) => number;
  /** Dirt roads (kept clear of grass). */
  paths: Seg[];
  /** Hand-placed tree spots [x, z, scale]; more are scattered around the rim. */
  treeSpots: Array<[number, number, number]>;
  /** Live sky state (0..1 night factor), written by the scene every frame. */
  sky: { nightK: number };
};

/* ---------- helpers ---------- */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function distToSeg(px: number, pz: number, [[ax, az], [bx, bz]]: Seg): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

/** Same rule the terrain uses to paint murram: grass only where the ground is grassy. */
function grassy(x: number, z: number, paths: Seg[]): boolean {
  const r = Math.hypot(x, z);
  if (r > 35) return false;
  let pathK = 0;
  for (const s of paths) {
    const d = distToSeg(x, z, s);
    if (d < 1.6) pathK = Math.max(pathK, 1 - d / 1.6);
  }
  const murramK = Math.max((1 - smoothstep(11, 19, r)) * 0.75, pathK * 0.9);
  return murramK < 0.42;
}

/* ---------- grass tufts ---------- */
const TUFT_COUNT = 4200;

/** One tuft = 6 thin blades fanned out, merged into a single small geometry. */
function makeTuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const blades = 6;
  for (let i = 0; i < blades; i++) {
    const ang = (i / blades) * Math.PI * 2 + i * 0.7;
    const h = 0.32 + ((i * 37) % 7) * 0.035;
    const w = 0.045;
    const lean = 0.12 + (i % 3) * 0.05;
    const cx = Math.cos(ang);
    const sz = Math.sin(ang);
    // blade base (two points across the blade) and a tip leaning outward
    const px = -sz * w;
    const pz = cx * w;
    pos.push(px, 0, pz, -px, 0, -pz, cx * lean, h, sz * lean);
    // darker base, sun-bleached tip
    col.push(0.55, 0.55, 0.55, 0.55, 0.55, 0.55, 1.15, 1.1, 0.95);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // Soft, mostly-up normals so blades light like a meadow, not like paper.
  const n = new Float32Array((pos.length / 3) * 3);
  for (let i = 0; i < n.length; i += 3) {
    n[i] = 0;
    n[i + 1] = 1;
    n[i + 2] = 0;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

const GrassTufts = memo(function GrassTufts({ terrainH, paths }: Pick<SavannaProps, 'terrainH' | 'paths'>) {
  const mesh = useMemo(() => {
    const geo = makeTuftGeometry();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
    const im = new THREE.InstancedMesh(geo, mat, TUFT_COUNT);
    const rnd = mulberry32(20261215);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    const dry = new THREE.Color(0xc9ae68);
    const green = new THREE.Color(0x86a548);
    const dark = new THREE.Color(0x5b7a35);
    let placed = 0;
    for (let tries = 0; placed < TUFT_COUNT && tries < TUFT_COUNT * 6; tries++) {
      const r = 9 + Math.sqrt(rnd()) * 26;
      const a = rnd() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!grassy(x, z, paths)) continue;
      p.set(x, terrainH(x, z) - 0.02, z);
      q.setFromAxisAngle(up, rnd() * Math.PI * 2);
      const k = 0.7 + rnd() * 0.9;
      s.set(k, k * (0.8 + rnd() * 0.6), k);
      m.compose(p, q, s);
      im.setMatrixAt(placed, m);
      // patchy savanna: mostly dry gold, some green, a few dark clumps
      const v = rnd();
      c.copy(v < 0.55 ? dry : v < 0.88 ? green : dark).offsetHSL(0, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.08);
      im.setColorAt(placed, c);
      placed++;
    }
    im.count = placed;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    return im;
  }, [terrainH, paths]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh],
  );
  return <primitive object={mesh} />;
});

/* ---------- acacia trees ---------- */
/** Flat umbrella canopy: a squat, slightly irregular disc. */
function makeCanopyGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1.75, 1.25, 0.42, 11, 1);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const wob = 1 + Math.sin(a * 3 + 1.3) * 0.09 + Math.sin(a * 5) * 0.06;
    pos.setX(i, x * wob);
    pos.setZ(i, z * wob);
    pos.setY(i, pos.getY(i) + Math.sin(a * 4) * 0.05);
  }
  g.computeVertexNormals();
  return g;
}

const Acacias = memo(function Acacias({ terrainH, paths, treeSpots }: Omit<SavannaProps, 'sky'>) {
  const spots = useMemo(() => {
    // Building centres after the village spread: no tree may grow on a roof.
    const keepOut: Array<[number, number]> = [[-11.6, -5.8], [-11.6, 5.8], [11.6, -8.7], [12.2, 0], [11.6, 8.7], [1.3, 11.9], [0, 0]];
    const clear = (x: number, z: number) => keepOut.every(([bx, bz]) => Math.hypot(bx - x, bz - z) > 6);
    const out: Array<[number, number, number]> = treeSpots
      .filter(([x, z]) => clear(x, z))
      .map(([x, z, k]) => [x, z, Math.min(k, 1.05) * 0.9]);
    const rnd = mulberry32(7741);
    for (let tries = 0; out.length < treeSpots.length + 24 && tries < 900; tries++) {
      const r = 17 + rnd() * 17;
      const a = rnd() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!grassy(x, z, paths) || !clear(x, z)) continue;
      if (out.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 5.5)) continue;
      out.push([x, z, 0.7 + rnd() * 0.4]);
    }
    return out;
  }, [treeSpots, paths]);

  const meshes = useMemo(() => {
    const n = spots.length;
    const trunkGeo = new THREE.CylinderGeometry(0.07, 0.14, 2.3, 6);
    trunkGeo.translate(0, 1.15, 0);
    const canopyGeo = makeCanopyGeometry();
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.95, flatShading: true });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    // two canopy layers per tree: the wide top and a smaller, lower side tier
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, n * 2);
    const rnd = mulberry32(99);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    const leaf = [new THREE.Color(0x557a32), new THREE.Color(0x628a38), new THREE.Color(0x6d943e)];
    spots.forEach(([x, z, k], i) => {
      const y = terrainH(x, z) - 0.05;
      const lean = (rnd() - 0.5) * 0.18;
      const yaw = rnd() * Math.PI * 2;
      e.set(lean, yaw, (rnd() - 0.5) * 0.18);
      q.setFromEuler(e);
      p.set(x, y, z);
      s.set(k, k * (0.95 + rnd() * 0.3), k);
      m.compose(p, q, s);
      trunks.setMatrixAt(i, m);
      const topY = y + 2.25 * s.y;
      const ox = Math.sin(lean) * 2.2 * k;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      p.set(x + ox, topY, z);
      s.set(k * 1.15, k, k * 1.15);
      m.compose(p, q, s);
      canopies.setMatrixAt(i * 2, m);
      c.copy(leaf[i % 3]);
      canopies.setColorAt(i * 2, c);
      p.set(x + ox + Math.cos(yaw) * 0.7 * k, topY - 0.45 * k, z + Math.sin(yaw) * 0.7 * k);
      s.set(k * 0.62, k * 0.8, k * 0.62);
      m.compose(p, q, s);
      canopies.setMatrixAt(i * 2 + 1, m);
      canopies.setColorAt(i * 2 + 1, c.offsetHSL(0, 0, -0.04));
    });
    for (const im of [trunks, canopies]) {
      im.castShadow = true;
      im.frustumCulled = false;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    return { trunks, canopies };
  }, [spots, terrainH]);
  useEffect(
    () => () => {
      for (const im of [meshes.trunks, meshes.canopies]) {
        im.geometry.dispose();
        (im.material as THREE.Material).dispose();
        im.dispose();
      }
    },
    [meshes],
  );
  return (
    <>
      <primitive object={meshes.trunks} />
      <primitive object={meshes.canopies} />
    </>
  );
});

/* ---------- distant plain + mountain ridges ---------- */
function ridgeNoise(a: number, seed: number): number {
  return (
    Math.sin(a * 3 + seed) * 0.5 +
    Math.sin(a * 7 + seed * 1.7) * 0.3 +
    Math.sin(a * 17 + seed * 0.3) * 0.14 +
    Math.sin(a * 41 + seed * 2.1) * 0.06
  );
}

function makeRidge(radius: number, base: number, minH: number, maxH: number, seed: number): THREE.BufferGeometry {
  const seg = 220;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const n = (ridgeNoise(a, seed) + 1) / 2;
    const h = minH + Math.pow(n, 1.6) * (maxH - minH);
    const r = radius + ridgeNoise(a * 1.3, seed + 5) * 6;
    pos.push(Math.cos(a) * r, base, Math.sin(a) * r, Math.cos(a) * r, base + h, Math.sin(a) * r);
  }
  for (let i = 0; i < seg; i++) {
    const b = i * 2;
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const NIGHT_NEAR = new THREE.Color(0x141a2b);
const NIGHT_FAR = new THREE.Color(0x232c46);
const DAY_NEAR = new THREE.Color(0x86a090); // hazy green-grey hills
const DAY_FAR = new THREE.Color(0xaec2c8);
const PLAIN_DAY = new THREE.Color(0x76964a);
const PLAIN_NIGHT = new THREE.Color(0x10160d);

const Horizon = memo(function Horizon({ sky }: Pick<SavannaProps, 'sky'>) {
  const parts = useMemo(() => {
    const near = new THREE.Mesh(
      makeRidge(105, -3, 4, 13, 1.3),
      new THREE.MeshBasicMaterial({ color: DAY_NEAR.clone(), side: THREE.DoubleSide }),
    );
    const far = new THREE.Mesh(
      makeRidge(150, -3, 8, 22, 4.2),
      new THREE.MeshBasicMaterial({ color: DAY_FAR.clone(), side: THREE.DoubleSide }),
    );
    const plainGeo = new THREE.RingGeometry(30, 170, 72, 1);
    plainGeo.rotateX(-Math.PI / 2);
    const plain = new THREE.Mesh(plainGeo, new THREE.MeshBasicMaterial({ color: PLAIN_DAY.clone() }));
    plain.position.y = -2.2;
    for (const o of [near, far, plain]) o.frustumCulled = false;
    return { near, far, plain };
  }, []);
  useEffect(
    () => () => {
      for (const o of [parts.near, parts.far, parts.plain]) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    },
    [parts],
  );
  const last = useRef(-1);
  useFrame(() => {
    const k = sky.nightK;
    if (Math.abs(k - last.current) < 0.002) return;
    last.current = k;
    (parts.near.material as THREE.MeshBasicMaterial).color.copy(DAY_NEAR).lerp(NIGHT_NEAR, k);
    (parts.far.material as THREE.MeshBasicMaterial).color.copy(DAY_FAR).lerp(NIGHT_FAR, k);
    (parts.plain.material as THREE.MeshBasicMaterial).color.copy(PLAIN_DAY).lerp(PLAIN_NIGHT, k);
  });
  return (
    <>
      <primitive object={parts.far} />
      <primitive object={parts.near} />
      <primitive object={parts.plain} />
    </>
  );
});

export const Savanna = memo(function Savanna({ terrainH, paths, treeSpots, sky }: SavannaProps) {
  return (
    <>
      <Horizon sky={sky} />
      <GrassTufts terrainH={terrainH} paths={paths} />
      <Acacias terrainH={terrainH} paths={paths} treeSpots={treeSpots} />
    </>
  );
});
