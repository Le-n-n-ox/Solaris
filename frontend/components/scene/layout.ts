/**
 * Village spread: each building cluster is pushed outward from the ESP32 hub by
 * SPREAD_K of its distance, so the village breathes (buildings keep their size).
 * Every piece that belongs to a building (static meshes, live windows, click
 * proxies, labels, signs, energy-flow cables, dirt roads) uses the same offset.
 */
export const SPREAD_K = 0.45;

const off = (x: number, z: number): [number, number, number] => [x * SPREAD_K, 0, z * SPREAD_K];

export const OFF = {
  solar: off(-8, -4),
  battery: off(-8, 4),
  clinic: off(8, -6),
  homes: off(8.4, 0),
  shops: off(8, 6),
  ev: off(0.9, 8.2),
} as const;

export type ClusterKey = keyof typeof OFF;

/** Shift a point by a cluster's offset (`k` scales it, e.g. 0.5 for cable mid-points). */
export function S(key: ClusterKey, p: readonly [number, number, number], k = 1): [number, number, number] {
  const o = OFF[key];
  return [p[0] + o[0] * k, p[1], p[2] + o[2] * k];
}
