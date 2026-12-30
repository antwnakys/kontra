import * as THREE from 'three';
import { createRandom } from './random';

export function paintTexture(width: number, height: number, paint: (context: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  paint(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

export function colorTexture(...args: Parameters<typeof paintTexture>): THREE.CanvasTexture {
  const texture = paintTexture(...args);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Soft random hills from 0 to 1 that repeat without a seam. */
export function createNoise(size: number, cells: number, octaves: number, seed: number): Float32Array {
  const result = new Float32Array(size * size);
  const random = createRandom(seed);
  let strength = 1;
  let total = 0;
  for (let octave = 0; octave < octaves; octave++) {
    const count = cells * 2 ** octave;
    const grid = Float32Array.from({ length: count * count }, random);
    const at = (x: number, y: number) => grid[(y % count) * count + (x % count)]!;
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * count;
      const y0 = Math.floor(gy);
      const ty = smooth(gy - y0);
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * count;
        const x0 = Math.floor(gx);
        const tx = smooth(gx - x0);
        const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
        const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
        result[y * size + x]! += (top * (1 - ty) + bottom * ty) * strength;
      }
    }
    total += strength;
    strength /= 2;
  }
  return result.map((value) => value / total);
}

/** Fills a texture from a function that gives [red, green, blue] (0..255) per pixel. */
export function pixelTexture(size: number, pixel: (index: number) => [number, number, number]): THREE.CanvasTexture {
  return paintTexture(size, size, (context) => {
    const image = context.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const [r, g, b] = pixel(i);
      image.data.set([r, g, b, 255], i * 4);
    }
    context.putImageData(image, 0, 0);
  });
}

/** Turns a height picture into a normal map, which makes flat ground catch light like rough ground. */
export function normalTexture(heights: Float32Array, size: number, strength: number): THREE.CanvasTexture {
  return pixelTexture(size, (i) => {
    const x = i % size;
    const y = Math.floor(i / size);
    const at = (dx: number, dy: number) =>
      heights[((y + dy + size) % size) * size + ((x + dx + size) % size)]!;
    const nx = (at(-1, 0) - at(1, 0)) * strength;
    const ny = (at(0, -1) - at(0, 1)) * strength;
    const length = Math.hypot(nx, ny, 1);
    return [128 + (nx / length) * 127, 128 - (ny / length) * 127, 128 + 127 / length];
  });
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
