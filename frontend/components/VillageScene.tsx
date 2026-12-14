'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Html, OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import type { SimSnapshot } from './scene/types';

export type CamGoal = {
  pos: [number, number, number];
  tgt: [number, number, number];
};

export type VillageSceneProps = {
  snap: SimSnapshot;
  autoRotate: boolean;
  camGoal: CamGoal | null;
};

const NIGHT = new THREE.Color(0x0a1030);
const DAY = new THREE.Color(0x87ceeb);

function dayFactor(timeHrs: number): number {
  return Math.max(0, Math.sin(((timeHrs - 6) / 12) * Math.PI));
}

function servedRatio(served: number, requested: number): number {
  if (requested <= 0) return 1;
  return Math.max(0, Math.min(1, served / requested));
}

type FlowProps = {
  a: [number, number, number];
  b: [number, number, number];
  color: number;
  watts: number;
};

// One energy path: a dim line plus 8 glowing dots whose drift speed scales with watts.
// Negative watts reverse the drift (used for the battery leg when charging).
function Flow({ a, b, color, watts }: FlowProps) {
  const dots = useRef<Array<THREE.Mesh | null>>([]);
  const u = useRef(0);
  const va = useMemo(() => new THREE.Vector3(a[0], a[1], a[2]), [a]);
  const vb = useMemo(() => new THREE.Vector3(b[0], b[1], b[2]), [b]);
  const lineGeom = useMemo(() => new THREE.BufferGeometry().setFromPoints([va, vb]), [va, vb]);
  const lineMat = useMemo(
    () => new THREE.LineBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.45 }),
    [],
  );
  const lineObj = useMemo(() => new THREE.Line(lineGeom, lineMat), [lineGeom, lineMat]);
  useEffect(() => {
    return () => {
      lineGeom.dispose();
      lineMat.dispose();
    };
  }, [lineGeom, lineMat]);

  useFrame((_, dt) => {
    const clamped = Math.min(dt, 0.1);
    u.current = (u.current + clamped * Math.sign(watts) * (0.3 + Math.abs(watts) / 400) + 1) % 1;
    const on = Math.abs(watts) > 2;
    for (let i = 0; i < dots.current.length; i += 1) {
      const m = dots.current[i];
      if (m === null || m === undefined) continue;
      m.visible = on;
      if (on) m.position.lerpVectors(va, vb, (u.current + i / 8) % 1);
    }
  });

  return (
    <group>
      <primitive object={lineObj} />
      {Array.from({ length: 8 }, (__, i) => (
        <mesh
          key={i}
          ref={(m) => {
            dots.current[i] = m;
          }}
        >
          <sphereGeometry args={[0.16, 8, 8]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function HubLed() {
  const mat = useRef<THREE.MeshStandardMaterial | null>(null);
  useFrame(({ clock }) => {
    if (mat.current !== null) mat.current.emissiveIntensity = 1 + Math.sin(clock.elapsedTime * 5);
  });
  return (
    <mesh position={[0, 0.65, 0]}>
      <boxGeometry args={[0.3, 0.1, 0.3]} />
      <meshStandardMaterial ref={mat} color={0x00e676} emissive={0x00e676} emissiveIntensity={1} toneMapped={false} />
    </mesh>
  );
}

function EvScreen({ charging }: { charging: boolean }) {
  const mat = useRef<THREE.MeshStandardMaterial | null>(null);
  useFrame(({ clock }) => {
    if (mat.current !== null) {
      mat.current.emissiveIntensity = charging ? 1.5 + Math.sin(clock.elapsedTime * 6.67) : 0;
    }
  });
  return (
    <mesh name="EV_Screen" position={[0, 1.5, 8.27]}>
      <boxGeometry args={[0.4, 0.5, 0.05]} />
      <meshStandardMaterial
        ref={mat}
        color={0x00e5ff}
        emissive={0x00e5ff}
        emissiveIntensity={0}
        toneMapped={false}
      />
    </mesh>
  );
}

function CameraRig({
  camGoal,
  targetRef,
}: {
  camGoal: CamGoal | null;
  targetRef: { current: THREE.Vector3 | null };
}) {
  const posGoal = useMemo(() => new THREE.Vector3(), []);
  const tgtGoal = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, dt) => {
    if (camGoal === null) return;
    posGoal.set(camGoal.pos[0], camGoal.pos[1], camGoal.pos[2]);
    tgtGoal.set(camGoal.tgt[0], camGoal.tgt[1], camGoal.tgt[2]);
    const k = Math.min(1, dt * 1.5);
    camera.position.lerp(posGoal, k);
    if (targetRef.current !== null) targetRef.current.lerp(tgtGoal, k);
  });
  return null;
}

function Tag({ position, text }: { position: [number, number, number]; text: string }) {
  return (
    <Html position={position} center zIndexRange={[20, 0]}>
      <div
        className="scene-tag"
        style={{
          background: 'rgba(0,0,0,0.65)',
          color: '#fff',
          padding: '2px 8px',
          borderRadius: 6,
          fontSize: 12,
          fontWeight: 600,
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
        }}
      >
        {text}
      </div>
    </Html>
  );
}

function Acacia({ x, z, s }: { x: number; z: number; s: number }) {
  return (
    <group position={[x, 0, z]} scale={s}>
      <mesh position={[0, 0.6, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.2, 1.2, 6]} />
        <meshStandardMaterial color={0x6d4c2f} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.5, 0]} scale={[1, 0.35, 1]} castShadow>
        <sphereGeometry args={[1.6, 10, 8]} />
        <meshStandardMaterial color={0x4d7c3a} roughness={0.9} />
      </mesh>
    </group>
  );
}

function PowerPole({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 2, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.12, 4, 6]} />
        <meshStandardMaterial color={0x4e342e} roughness={0.9} />
      </mesh>
      <mesh position={[0, 3.5, 0]} castShadow>
        <boxGeometry args={[1.2, 0.12, 0.12]} />
        <meshStandardMaterial color={0x4e342e} roughness={0.9} />
      </mesh>
    </group>
  );
}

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

const HOME_XS = [6, 8.4, 10.8];

function SceneContent({ snap, autoRotate, camGoal }: VillageSceneProps) {
  const controlsTarget = useRef<THREE.Vector3 | null>(null);
  const day = dayFactor(snap.timeHrs);
  const ang = ((snap.timeHrs - 6) / 12) * Math.PI;
  const sunPos: [number, number, number] = [28 * Math.cos(ang), 22 * Math.sin(ang), -8];
  const bg = useMemo(() => {
    const c = NIGHT.clone().lerp(DAY, Math.min(1, day * 1.5) * (snap.cloudActive ? 0.6 : 1));
    return `#${c.getHexString()}`;
  }, [day, snap.cloudActive]);

  const glow = day < 0.3 ? 2 : 0.4;
  const cliRatio = servedRatio(snap.alloc.clinic, snap.req.clinic);
  const homeRatio = servedRatio(snap.alloc.homes, snap.req.homes);
  const shopRatio = servedRatio(snap.alloc.shops, snap.req.shops);

  const batColor = snap.soc < 20 ? 0xe53935 : snap.soc < 50 ? 0xffb300 : 0x66bb6a;
  const batScaleY = Math.max(0.02, (snap.soc / 100) * 1.9);
  const bodaVisible = snap.evStatus !== 'idle' && snap.evStatus !== 'done';
  const charging = snap.alloc.ev > 1;

  return (
    <>
      <color attach="background" args={[bg]} />
      <hemisphereLight args={[0xbbddff, 0x223322, 0.15 + 0.45 * day]} />
      <directionalLight
        position={sunPos}
        intensity={1.6 * day * (snap.cloudActive ? 0.35 : 1)}
        color={0xffeecc}
        castShadow
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={20}
      />
      <mesh position={sunPos}>
        <sphereGeometry args={[1.3, 24, 16]} />
        <meshBasicMaterial color={0xffcc33} toneMapped={false} />
      </mesh>
      {snap.spikeActive ? (
        <pointLight position={[8, 3, 6]} color={0xff7043} intensity={6} distance={12} />
      ) : null}

      {/* Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[32, 48]} />
        <meshStandardMaterial color={0x5a7d3a} roughness={1} />
      </mesh>
      <ContactShadows position={[0, 0.02, 0]} opacity={0.45} scale={60} blur={2} far={8} />

      {/* Solar array: 6 tilted panels near (-8, 1.2, -4) */}
      {Array.from({ length: 6 }, (__, i) => {
        const x = -10 + (i % 3) * 2.2;
        const z = -5 + Math.floor(i / 3) * 1.8;
        return (
          <mesh key={i} position={[x, 1.2, z]} rotation={[-0.5, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[2, 0.1, 1.4]} />
            <meshStandardMaterial color={0x0d2a6b} metalness={0.6} roughness={0.3} />
          </mesh>
        );
      })}
      <Tag position={[-8, 3.3, -4.2]} text="Solar / Jua" />

      {/* Battery hut with charge bar */}
      <mesh position={[-8, 1.1, 4]} castShadow receiveShadow>
        <boxGeometry args={[1.8, 2.2, 1.4]} />
        <meshStandardMaterial color={0x90a4ae} transparent opacity={0.25} roughness={0.4} />
      </mesh>
      <mesh position={[-8, batScaleY / 2 + 0.05, 4]} scale={[1, batScaleY, 1]}>
        <boxGeometry args={[1.5, 1, 1.1]} />
        <meshStandardMaterial
          color={batColor}
          emissive={batColor}
          emissiveIntensity={0.6}
          toneMapped={false}
        />
      </mesh>
      <Tag position={[-8, 3.4, 4]} text="Battery / Betri" />

      {/* ESP32 hub */}
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.2, 0.6, 1.2]} />
        <meshStandardMaterial color={0x263238} roughness={0.6} />
      </mesh>
      <HubLed />
      <Tag position={[0, 1.8, 0]} text="ESP32 + AI" />

      {/* Clinic */}
      <mesh position={[8, 1.25, -6]} castShadow receiveShadow>
        <boxGeometry args={[3, 2.5, 3]} />
        <meshStandardMaterial color={0xf5f5f5} roughness={0.8} />
      </mesh>
      <mesh position={[8, 2.55, -6]}>
        <boxGeometry args={[0.3, 0.06, 1.2]} />
        <meshStandardMaterial color={0xff1744} emissive={0xff1744} emissiveIntensity={0.4} />
      </mesh>
      <mesh position={[8, 2.55, -6]}>
        <boxGeometry args={[1.2, 0.06, 0.3]} />
        <meshStandardMaterial color={0xff1744} emissive={0xff1744} emissiveIntensity={0.4} />
      </mesh>
      <mesh name="Clinic_Window" position={[8, 1.4, -4.48]}>
        <boxGeometry args={[2.2, 0.7, 0.05]} />
        <meshStandardMaterial
          color={0xffe08a}
          emissive={0xffc94d}
          emissiveIntensity={glow * cliRatio}
          toneMapped={false}
        />
      </mesh>
      <Tag position={[8, 4, -6]} text="Clinic / Kliniki" />

      {/* Homes */}
      {HOME_XS.map((x, i) => (
        <group key={x}>
          <mesh position={[x, 0.7, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.7, 1.4, 1.7]} />
            <meshStandardMaterial color={0xd7a86e} roughness={0.9} />
          </mesh>
          <mesh position={[x, 1.9, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[1.4, 1, 4]} />
            <meshStandardMaterial color={0x8d4b2a} roughness={0.9} />
          </mesh>
          <mesh name={`Home_Window_${i}`} position={[x, 0.8, 0.86]}>
            <boxGeometry args={[0.7, 0.5, 0.05]} />
            <meshStandardMaterial
              color={0xffe08a}
              emissive={0xffc94d}
              emissiveIntensity={glow * homeRatio}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
      <Tag position={[8.4, 3.2, 0]} text="Homes / Nyumba" />

      {/* Shops */}
      <mesh position={[8, 1, 6]} castShadow receiveShadow>
        <boxGeometry args={[4.5, 2, 2.5]} />
        <meshStandardMaterial color={0xffb74d} roughness={0.85} />
      </mesh>
      <mesh name="Shop_Window" position={[8, 1.1, 7.27]}>
        <boxGeometry args={[3.5, 0.8, 0.05]} />
        <meshStandardMaterial
          color={0xffe08a}
          emissive={0xffc94d}
          emissiveIntensity={glow * shopRatio}
          toneMapped={false}
        />
      </mesh>
      <Tag position={[8, 3.4, 6]} text="Shops / Maduka" />

      {/* Charger post + e-boda */}
      <mesh position={[0, 1, 8]} castShadow receiveShadow>
        <boxGeometry args={[0.5, 2, 0.5]} />
        <meshStandardMaterial color={0x37474f} roughness={0.6} />
      </mesh>
      <EvScreen charging={charging} />
      <group position={[1.8, 0, 8.3]} visible={bodaVisible}>
        <mesh position={[0, 0.75, 0]} castShadow>
          <boxGeometry args={[1.6, 0.4, 0.35]} />
          <meshStandardMaterial color={0xe53935} roughness={0.5} />
        </mesh>
        {[-0.65, 0.65].map((x) => (
          <mesh key={x} position={[x, 0.4, 0]}>
            <torusGeometry args={[0.32, 0.09, 8, 16]} />
            <meshStandardMaterial color={0x111111} roughness={0.8} />
          </mesh>
        ))}
      </group>
      <Tag position={[0, 3, 8]} text="E-Boda Charger" />

      {/* Depth: acacia trees + power poles */}
      {TREE_SPOTS.map(([x, z, s]) => (
        <Acacia key={`${x},${z}`} x={x} z={z} s={s} />
      ))}
      {POLE_SPOTS.map(([x, z]) => (
        <PowerPole key={`${x},${z}`} x={x} z={z} />
      ))}

      {/* Energy flows (speed scales with watts from snap) */}
      <Flow a={[-8, 1.3, -4]} b={[0, 0.6, 0]} color={0xffd54f} watts={snap.solarW} />
      {/* Signed battery power: discharge runs battery -> hub, charge runs hub -> battery. */}
      <Flow a={[-8, 1.2, 4]} b={[0, 0.6, 0]} color={0x66bb6a} watts={snap.alloc.dischargeW - snap.alloc.batteryCharge} />
      <Flow a={[0, 0.6, 0]} b={[8, 1, -4.4]} color={0xff5252} watts={snap.alloc.clinic} />
      <Flow a={[0, 0.6, 0]} b={[8.4, 0.8, 0.9]} color={0xffffff} watts={snap.alloc.homes} />
      <Flow a={[0, 0.6, 0]} b={[8, 1, 7.2]} color={0x42a5f5} watts={snap.alloc.shops} />
      <Flow a={[0, 0.6, 0]} b={[0, 1.2, 8.3]} color={0x00e5ff} watts={snap.alloc.ev} />

      <OrbitControls
        ref={(c) => {
          controlsTarget.current = c === null ? null : c.target;
        }}
        target={[1, 1, 1]}
        enableDamping
        autoRotate={autoRotate}
        autoRotateSpeed={0.3}
      />
      <CameraRig camGoal={camGoal} targetRef={controlsTarget} />
      <EffectComposer>
        <Bloom luminanceThreshold={0.55} intensity={0.6} mipmapBlur />
      </EffectComposer>
    </>
  );
}

export default function VillageScene({ snap, autoRotate, camGoal }: VillageSceneProps) {
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [20, 15, 24], fov: 50 }}>
      <SceneContent snap={snap} autoRotate={autoRotate} camGoal={camGoal} />
    </Canvas>
  );
}
