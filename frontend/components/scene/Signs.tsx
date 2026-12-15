'use client';

/** Painted signboards (crisp canvas-text textures) and a Kenyan flag for the village. */
import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { OFF } from './layout';

type Line = { text: string; size: number; color: string; weight?: number };

function signTexture(w: number, h: number, bg: string, lines: Line[], border?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = Math.max(4, h * 0.04);
    g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const total = lines.reduce((n, l) => n + l.size * 1.25, 0);
  let y = h / 2 - total / 2;
  for (const l of lines) {
    y += (l.size * 1.25) / 2;
    g.fillStyle = l.color;
    g.font = `${l.weight ?? 800} ${l.size}px Arial, Helvetica, sans-serif`;
    g.fillText(l.text, w / 2, y, w * 0.92);
    y += (l.size * 1.25) / 2;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function kenyaFlagTexture(): THREE.CanvasTexture {
  const w = 600;
  const h = 400;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const band = (y: number, hh: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(0, y, w, hh);
  };
  band(0, h, '#ffffff');
  band(0, 120, '#000000');
  band(140, 120, '#bb0000');
  band(280, 120, '#006600');
  // Maasai shield and spears (simplified)
  g.strokeStyle = '#ffffff';
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(230, 330);
  g.lineTo(370, 70);
  g.moveTo(370, 330);
  g.lineTo(230, 70);
  g.stroke();
  g.fillStyle = '#000000';
  g.beginPath();
  g.ellipse(300, 200, 55, 125, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#bb0000';
  g.beginPath();
  g.ellipse(300, 200, 38, 120, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  for (const dy of [-55, 0, 55]) {
    g.beginPath();
    g.ellipse(300, 200 + dy, 9, 16, 0, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function Board({
  tex,
  w,
  h,
  position,
  rotationY = 0,
}: {
  tex: THREE.Texture;
  w: number;
  h: number;
  position: [number, number, number];
  rotationY?: number;
}) {
  return (
    <mesh position={position} rotation={[0, rotationY, 0]} castShadow>
      <boxGeometry args={[w, h, 0.05]} />
      <meshStandardMaterial attach="material-0" color={0xdddddd} />
      <meshStandardMaterial attach="material-1" color={0xdddddd} />
      <meshStandardMaterial attach="material-2" color={0xdddddd} />
      <meshStandardMaterial attach="material-3" color={0xdddddd} />
      <meshStandardMaterial attach="material-4" map={tex} roughness={0.7} />
      <meshStandardMaterial attach="material-5" color={0x9e9e9e} />
    </mesh>
  );
}

export const Signs = memo(function Signs() {
  const tex = useMemo(
    () => ({
      mpesa: signTexture(600, 300, '#2e9e44', [
        { text: 'M-PESA', size: 120, color: '#ffffff' },
        { text: 'Lipa na M-PESA · Agent · Airtime', size: 34, color: '#eaffea', weight: 600 },
      ]),
      mama: signTexture(600, 300, '#f6c90e', [
        { text: 'MAMA SHIRO SHOP', size: 74, color: '#c62828' },
        { text: 'Unga · Sukari · Mafuta · Sabuni', size: 36, color: '#3b2a00', weight: 600 },
      ]),
      elec: signTexture(600, 300, '#1565c0', [
        { text: 'SOLARIS ELECTRICALS', size: 62, color: '#ffffff' },
        { text: 'Phone charging · Bulbs · Hardware', size: 36, color: '#dbe9ff', weight: 600 },
      ]),
      clinic: signTexture(
        800,
        360,
        '#ffffff',
        [
          { text: 'SOLARIS COMMUNITY', size: 70, color: '#1a3f8f' },
          { text: 'DISPENSARY', size: 84, color: '#1a3f8f' },
          { text: 'Ministry of Health · Open 24 hrs', size: 34, color: '#c62828', weight: 600 },
        ],
        '#1a3f8f',
      ),
      lipa: signTexture(360, 220, '#2e9e44', [
        { text: 'Lipa na', size: 56, color: '#ffffff', weight: 700 },
        { text: 'M-PESA', size: 84, color: '#ffffff' },
      ]),
      ebodaSign: signTexture(1100, 140, '#00838f', [
        { text: '⚡ E-BODA CHARGING · Kuchaji Pikipiki', size: 70, color: '#ffffff' },
      ]),
      flag: kenyaFlagTexture(),
    }),
    [],
  );
  useEffect(() => () => Object.values(tex).forEach((t) => t.dispose()), [tex]);

  return (
    <group>
      {/* Shop row signboard band above the awnings (three businesses, one building). */}
      <group position={OFF.shops}>
      <Board tex={tex.mpesa} w={1.5} h={0.75} position={[6.5, 2.4, 7.3]} />
      <Board tex={tex.mama} w={1.5} h={0.75} position={[8, 2.4, 7.3]} />
      <Board tex={tex.elec} w={1.5} h={0.75} position={[9.5, 2.4, 7.3]} />
      </group>

      <group position={OFF.clinic}>
      {/* Clinic signboard on two posts, angled toward the road. */}
      <group position={[9.4, 0, -1.7]} rotation={[0, 0.5, 0]}>
        {[-0.75, 0.75].map((x) => (
          <mesh key={x} position={[x, 0.75, -0.04]} castShadow>
            <cylinderGeometry args={[0.04, 0.04, 1.5, 6]} />
            <meshStandardMaterial color={0x6b6b6b} roughness={0.6} metalness={0.4} />
          </mesh>
        ))}
        <Board tex={tex.clinic} w={1.8} h={0.82} position={[0, 1.35, 0]} />
      </group>

      {/* Kenyan flag beside the clinic. */}
      <group position={[10.1, 0, -4.1]}>
        <mesh position={[0, 2, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.05, 4, 8]} />
          <meshStandardMaterial color={0xbfc5cc} metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0.6, 3.55, 0]} rotation={[0, 0.35, 0]}>
          <planeGeometry args={[1.2, 0.8]} />
          <meshStandardMaterial map={tex.flag} side={THREE.DoubleSide} roughness={0.8} />
        </mesh>
      </group>

      </group>
      {/* E-boda canopy fascia sign (front edge of the shade roof). */}
      <group position={OFF.ev}>
        <Board tex={tex.ebodaSign} w={4.4} h={0.56} position={[0.9, 2.36, 9.52]} />
        {/* "Lipa na M-PESA" sticker on the charger pillar (ties to the payment demo). */}
        <Board tex={tex.lipa} w={0.36} h={0.22} position={[0, 0.82, 8.27]} />
      </group>
    </group>
  );
});
