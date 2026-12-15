'use client';

/** Small village props: banana plants, thatched hut, battery hut + rack cabinet, clinic dressing. */
import { memo } from 'react';
import * as THREE from 'three';

type V3 = [number, number, number];

export function BananaPlant({ position, scale = 1 }: { position: V3; scale?: number }) {
  const leaves = [0, 1, 2, 3, 4, 5];
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.55, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.1, 1.1, 6]} />
        <meshStandardMaterial color={0x6d8b3a} roughness={0.9} />
      </mesh>
      {leaves.map((i) => (
        <group key={i} position={[0, 1.05, 0]} rotation={[0, (i / leaves.length) * Math.PI * 2 + i * 0.3, 0]}>
          <mesh position={[0, 0.12, 0.42]} rotation={[0.55 + (i % 2) * 0.25, 0, 0]} castShadow>
            <boxGeometry args={[0.26, 0.02, 0.95]} />
            <meshStandardMaterial color={i % 2 ? 0x5f9e3a : 0x4f8a32} roughness={0.85} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function ThatchedHut({ position }: { position: V3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.6, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.85, 0.9, 1.2, 14]} />
        <meshStandardMaterial color={0xc9a27a} roughness={0.95} />
      </mesh>
      <mesh position={[0, 1.65, 0]} castShadow>
        <coneGeometry args={[1.25, 1.1, 14]} />
        <meshStandardMaterial color={0xb8955a} roughness={1} flatShading />
      </mesh>
      <mesh position={[0, 0.45, 0.86]}>
        <boxGeometry args={[0.45, 0.85, 0.05]} />
        <meshStandardMaterial color={0x4a3424} roughness={0.9} />
      </mesh>
    </group>
  );
}

/** Clinic dressing (clinic-local coords): blue wall band, veranda floor, blue doors, benches, plants, hut. */
export const ClinicDressing = memo(function ClinicDressing() {
  return (
    <group>
      <mesh position={[8, 0.35, -6]} receiveShadow>
        <boxGeometry args={[3.04, 0.7, 3.04]} />
        <meshStandardMaterial color={0x1f5fb4} roughness={0.7} />
      </mesh>
      <mesh position={[8, 0.06, -3.6]} receiveShadow>
        <boxGeometry args={[4.2, 0.12, 1.8]} />
        <meshStandardMaterial color={0xbfc3c7} roughness={0.9} />
      </mesh>
      {[6.75, 9.25].map((x) => (
        <mesh key={x} position={[x, 0.55, -4.46]}>
          <boxGeometry args={[0.45, 1.0, 0.06]} />
          <meshStandardMaterial color={0x1f5fb4} roughness={0.6} />
        </mesh>
      ))}
      {[7.1, 8.9].map((x) => (
        <group key={x} position={[x, 0, -3.15]}>
          <mesh position={[0, 0.42, 0]} castShadow>
            <boxGeometry args={[1.0, 0.07, 0.3]} />
            <meshStandardMaterial color={0x8d5a34} roughness={0.85} />
          </mesh>
          {[-0.4, 0.4].map((dx) => (
            <mesh key={dx} position={[dx, 0.2, 0]}>
              <boxGeometry args={[0.07, 0.4, 0.26]} />
              <meshStandardMaterial color={0x5d3b22} roughness={0.9} />
            </mesh>
          ))}
        </group>
      ))}
      <BananaPlant position={[5.5, 0, -2.6]} scale={1.1} />
      <BananaPlant position={[5.3, 0, -5.4]} />
      <BananaPlant position={[10.7, 0, -5.2]} scale={0.9} />
      <ThatchedHut position={[11.6, 0, -3.0]} />
    </group>
  );
});

/** Battery hut + white rack cabinet around the glowing charge bar (battery-local coords). */
export const BatteryHut = memo(function BatteryHut() {
  const white = 0xf1f3f4;
  return (
    <group>
      {/* Block-wall hut with a blue gable roof; door faces the hub. */}
      <group position={[-10.1, 0, 3.2]}>
        <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.8, 1.7, 1.6]} />
          <meshStandardMaterial color={0xd9d5cc} roughness={0.95} />
        </mesh>
        {[-1, 1].map((sgn) => (
          <mesh key={sgn} position={[0, 1.93, sgn * 0.42]} rotation={[sgn * 0.5, 0, 0]} castShadow>
            <boxGeometry args={[2.0, 0.06, 0.98]} />
            <meshStandardMaterial color={0x2f62b0} roughness={0.5} metalness={0.3} />
          </mesh>
        ))}
        <mesh position={[0.92, 0.6, 0]}>
          <boxGeometry args={[0.05, 1.15, 0.6]} />
          <meshStandardMaterial color={0x37474f} roughness={0.6} />
        </mesh>
      </group>
      {/* Open-front battery rack cabinet (the live charge bar glows inside). */}
      <group position={[-8, 0, 4]}>
        <mesh position={[0, 1.05, -0.62]} castShadow receiveShadow>
          <boxGeometry args={[1.75, 2.1, 0.06]} />
          <meshStandardMaterial color={white} roughness={0.6} />
        </mesh>
        {[-0.86, 0.86].map((x) => (
          <mesh key={x} position={[x, 1.05, 0]} castShadow>
            <boxGeometry args={[0.06, 2.1, 1.3]} />
            <meshStandardMaterial color={white} roughness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 2.13, 0]} castShadow>
          <boxGeometry args={[1.8, 0.07, 1.34]} />
          <meshStandardMaterial color={white} roughness={0.6} />
        </mesh>
        {[0.04, 0.55, 1.05, 1.55].map((y) => (
          <mesh key={y} position={[0, y, 0.6]}>
            <boxGeometry args={[1.7, 0.05, 0.08]} />
            <meshStandardMaterial color={0xcfd4d8} roughness={0.5} metalness={0.3} />
          </mesh>
        ))}
      </group>
    </group>
  );
});

/* ---------- homes ---------- */
const GABLE = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.86, 0);
  s.lineTo(0.86, 0);
  s.lineTo(0, 0.47);
  s.closePath();
  return s;
})();

/** One home: white walls with a coloured band, corrugated gable roof, door. */
export function HomeHouse({ x, band, roof }: { x: number; band: number; roof: number }) {
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, 0.7, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.7, 1.4, 1.7]} />
        <meshStandardMaterial color={0xf3efe6} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.25, 0]} receiveShadow>
        <boxGeometry args={[1.72, 0.5, 1.72]} />
        <meshStandardMaterial color={band} roughness={0.8} />
      </mesh>
      {[-0.85, 0.85].map((gx) => (
        <mesh key={gx} position={[gx, 1.4, 0]} rotation={[0, Math.PI / 2, 0]}>
          <shapeGeometry args={[GABLE]} />
          <meshStandardMaterial color={0xf3efe6} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {[1, -1].map((sg) => (
        <mesh key={sg} position={[0, 1.6, sg * 0.45]} rotation={[sg * 0.55, 0, 0]} castShadow>
          <boxGeometry args={[2.0, 0.05, 1.08]} />
          <meshStandardMaterial color={roof} roughness={0.45} metalness={0.35} />
        </mesh>
      ))}
      <mesh position={[-0.5, 0.5, 0.865]}>
        <boxGeometry args={[0.45, 1.0, 0.05]} />
        <meshStandardMaterial color={band} roughness={0.7} />
      </mesh>
    </group>
  );
}

/* ---------- shops ---------- */
/** Shop-row dressing (shops-local coords): coloured facades, long tin awning, veranda, jerrycans. */
export const ShopDressing = memo(function ShopDressing() {
  const facades: Array<[number, number]> = [
    [6.5, 0x2e9e44],
    [8, 0xf6c90e],
    [9.5, 0x1565c0],
  ];
  return (
    <group>
      {facades.map(([x, c]) => (
        <group key={x}>
          <mesh position={[x, 0.9, 7.252]}>
            <boxGeometry args={[1.48, 1.8, 0.004]} />
            <meshStandardMaterial color={c} roughness={0.8} />
          </mesh>
          <mesh position={[x - 0.42, 0.55, 7.27]}>
            <boxGeometry args={[0.42, 1.05, 0.04]} />
            <meshStandardMaterial color={0x2b2b2b} roughness={0.6} />
          </mesh>
        </group>
      ))}
      {/* Concrete veranda + long corrugated awning on posts. */}
      <mesh position={[8, 0.05, 7.95]} receiveShadow>
        <boxGeometry args={[4.8, 0.1, 1.4]} />
        <meshStandardMaterial color={0xbfc3c7} roughness={0.9} />
      </mesh>
      <mesh position={[8, 1.98, 7.95]} rotation={[0.22, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.9, 0.05, 1.45]} />
        <meshStandardMaterial color={0x8fa3b8} roughness={0.4} metalness={0.45} />
      </mesh>
      {[5.75, 8, 10.25].map((x) => (
        <mesh key={x} position={[x, 0.92, 8.55]} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 1.84, 6]} />
          <meshStandardMaterial color={0x5d3b22} roughness={0.85} />
        </mesh>
      ))}
      {/* Water jerrycans (blue / yellow / green) by the electricals shop. */}
      {[
        [9.55, 0x1e88e5],
        [9.85, 0xfdd835],
        [10.15, 0x43a047],
      ].map(([x, c]) => (
        <mesh key={x} position={[x, 0.3, 8.25]} castShadow>
          <boxGeometry args={[0.24, 0.4, 0.17]} />
          <meshStandardMaterial color={c} roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
});

/* ---------- e-boda charging station ---------- */
/** Charging-station dressing (ev-local coords): slab, bay lines, pillar plinth/cap/stripe, holster + cable. */
export const ChargerStation = memo(function ChargerStation() {
  const teal = 0x00838f;
  return (
    <group>
      <mesh position={[0.9, 0.05, 8.2]} receiveShadow>
        <boxGeometry args={[4.6, 0.1, 2.8]} />
        <meshStandardMaterial color={0xc9cdd1} roughness={0.9} />
      </mesh>
      {[0.95, 2.25].map((x) => (
        <mesh key={x} position={[x, 0.106, 8.25]}>
          <boxGeometry args={[0.06, 0.012, 2.3]} />
          <meshStandardMaterial color={0xf5f5f5} roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[1.6, 0.106, 9.4]}>
        <boxGeometry args={[1.36, 0.012, 0.06]} />
        <meshStandardMaterial color={0xf5f5f5} roughness={0.8} />
      </mesh>
      {/* Charger pillar: plinth, teal cap, side stripe, holster with a hanging cable. */}
      <mesh position={[0, 0.17, 8]} castShadow receiveShadow>
        <boxGeometry args={[0.7, 0.14, 0.7]} />
        <meshStandardMaterial color={0x263238} roughness={0.7} />
      </mesh>
      <mesh position={[0, 2.06, 8]} castShadow>
        <boxGeometry args={[0.58, 0.16, 0.58]} />
        <meshStandardMaterial color={teal} roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0.256, 1.1, 8]}>
        <boxGeometry args={[0.02, 1.3, 0.32]} />
        <meshStandardMaterial color={0x00acc1} roughness={0.5} />
      </mesh>
      <mesh position={[0.32, 1.15, 8.12]} castShadow>
        <boxGeometry args={[0.12, 0.26, 0.12]} />
        <meshStandardMaterial color={0x1c2126} roughness={0.6} />
      </mesh>
      <mesh position={[0.46, 0.8, 8.2]} rotation={[0, 0, Math.PI]}>
        <torusGeometry args={[0.3, 0.025, 6, 18, Math.PI]} />
        <meshStandardMaterial color={0x1c2126} roughness={0.6} />
      </mesh>
    </group>
  );
});
