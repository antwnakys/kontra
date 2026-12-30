import * as THREE from 'three';
import type { GroundKind } from './athens/mapData';
import { createNoise, normalTexture, pixelTexture } from './textures';

const SIZE = 512;
/** One texture covers this many metres. */
export const GROUND_TEXTURE_METRES = 7;

/**
 * Ground surfaces, painted by code. The roughness maps have smooth patches:
 * they reflect the city lights, which reads as a slightly wet night.
 */
export function createGroundMaterials(): Record<GroundKind, THREE.MeshStandardMaterial> {
  const grain = createNoise(SIZE, 128, 2, 1);
  const patches = createNoise(SIZE, 2, 4, 2);

  const asphalt = createMaterial({
    heights: grain,
    normalStrength: 0.55,
    color: (i) => {
      const value = 40 + grain[i]! * 22 + patches[i]! * 10;
      return [value, value, value + 4];
    },
    roughness: (i) => 0.42 + 0.42 * step(patches[i]!, 0.34, 0.66) + grain[i]! * 0.08,
  });

  // Square paving stones with dark joints.
  const tile = SIZE / 14;
  const slabs = Float32Array.from({ length: SIZE * SIZE }, (_, i) => {
    const x = (i % SIZE) % tile;
    const y = Math.floor(i / SIZE) % tile;
    return x < 2 || y < 2 ? 0 : 0.8 + grain[i]! * 0.2;
  });
  const pavement = createMaterial({
    heights: slabs,
    normalStrength: 0.9,
    color: (i) => {
      const value = 58 + slabs[i]! * 36 + patches[i]! * 18;
      return [value, value * 0.98, value * 0.94];
    },
    roughness: (i) => 0.6 + 0.3 * step(patches[i]!, 0.3, 0.65),
  });
  // Bigger, lighter, polished: the marble of the squares and walking streets.
  const slab = SIZE / 6;
  const marbleHeights = Float32Array.from({ length: SIZE * SIZE }, (_, i) => {
    const row = Math.floor(Math.floor(i / SIZE) / slab);
    const x = ((i % SIZE) + (row % 2) * (slab / 2)) % slab;
    const y = Math.floor(i / SIZE) % slab;
    return x < 2 || y < 2 ? 0 : 1;
  });
  const stone = createMaterial({
    heights: marbleHeights,
    normalStrength: 0.6,
    color: (i) => {
      const value = 92 + marbleHeights[i]! * 34 + patches[i]! * 26;
      return [value, value * 0.95, value * 0.85];
    },
    roughness: (i) => 0.42 + 0.35 * step(patches[i]!, 0.3, 0.7),
  });
  const green = createMaterial({
    heights: grain,
    normalStrength: 3,
    color: (i) => {
      const value = 0.55 + grain[i]! * 0.5 + patches[i]! * 0.4;
      return [30 * value, 46 * value, 24 * value];
    },
    roughness: () => 0.98,
  });
  return { road: asphalt, pavement, stone, green };
}

interface Recipe {
  heights: Float32Array;
  normalStrength: number;
  color: (index: number) => [number, number, number];
  roughness: (index: number) => number;
}

function createMaterial({ heights, normalStrength, color, roughness }: Recipe): THREE.MeshStandardMaterial {
  const map = pixelTexture(SIZE, color);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map,
    normalMap: normalTexture(heights, SIZE, normalStrength),
    // Three.js reads roughness from the green channel.
    roughnessMap: pixelTexture(SIZE, (i) => [0, Math.min(roughness(i), 1) * 255, 0]),
  });
}

function step(value: number, from: number, to: number): number {
  return THREE.MathUtils.smoothstep(value, from, to);
}
