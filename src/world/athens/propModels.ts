import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { colorTexture } from '../textures';

/** Joins simple shapes into one, each with its own flat colour. */
export function merge(parts: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  const colored = parts.map(([part, hex]) => {
    const geometry = part.index ? part.toNonIndexed() : part;
    geometry.deleteAttribute('uv');
    const color = new THREE.Color(hex);
    const count = geometry.getAttribute('position').count;
    geometry.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [color.r, color.g, color.b]).flat(), 3),
    );
    return geometry;
  });
  return mergeGeometries(colored);
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const pipe = (radius: number, length: number, x: number, y: number, z: number, tilt = 0) =>
  new THREE.CylinderGeometry(radius, radius, length, 5).rotateX(tilt).translate(x, y, z);

export function createScooter(): THREE.BufferGeometry {
  const wheel = (z: number) => new THREE.TorusGeometry(0.2, 0.07, 4, 9).rotateY(Math.PI / 2).translate(0, 0.27, z);
  const body = new THREE.SphereGeometry(0.28, 7, 5).scale(0.75, 0.75, 1.5).translate(0, 0.55, 0.42);
  const shield = new THREE.CylinderGeometry(0.24, 0.17, 0.62, 5, 1, true, 0, Math.PI)
    .rotateY(Math.PI / 2).scale(1, 1, 0.5).translate(0, 0.68, -0.42);
  return merge([
    [wheel(-0.62), 0x111114], [wheel(0.62), 0x111114],
    [body, 0xffffff], [shield, 0xffffff],
    [box(0.3, 0.07, 0.6, 0, 0.36, -0.1), 0x999999],
    [box(0.3, 0.1, 0.72, 0, 0.82, 0.4), 0x1d1a18],
    [pipe(0.03, 0.75, 0, 0.72, -0.55, 0.28), 0x888888],
    [box(0.62, 0.05, 0.05, 0, 1.06, -0.46), 0x222222],
    [new THREE.OctahedronGeometry(0.09).translate(0, 0.95, -0.56), 0xfff2cc],
    [box(0.34, 0.32, 0.32, 0, 1.03, 0.82), 0x26282c],
  ]);
}

/** The green municipal bins on every Athenian corner. */
export function createBin(): THREE.BufferGeometry {
  return merge([
    [box(1.25, 0.95, 0.95, 0, 0.72, 0), 0x2f6b45],
    [box(1.32, 0.12, 1.02, 0, 1.24, 0), 0x24543a],
    [box(0.1, 0.25, 0.1, -0.5, 0.13, 0.35), 0x111111], [box(0.1, 0.25, 0.1, 0.5, 0.13, 0.35), 0x111111],
    [box(0.1, 0.25, 0.1, -0.5, 0.13, -0.35), 0x111111], [box(0.1, 0.25, 0.1, 0.5, 0.13, -0.35), 0x111111],
  ]);
}

export function createCafeTable(): THREE.BufferGeometry {
  const chair = (x: number) => [
    [box(0.42, 0.05, 0.42, x, 0.45, 0), 0xb98a4e], [box(0.05, 0.5, 0.42, x + Math.sign(x) * 0.2, 0.7, 0), 0xb98a4e],
    [box(0.36, 0.42, 0.36, x, 0.22, 0), 0x4a3421],
  ] as [THREE.BufferGeometry, number][];
  return merge([
    [new THREE.CylinderGeometry(0.4, 0.4, 0.05, 12).translate(0, 0.75, 0), 0xe5e0d2],
    [pipe(0.05, 0.74, 0, 0.37, 0), 0x333333],
    ...chair(-0.75), ...chair(0.75),
  ]);
}

export function createLampPole(height: number): THREE.BufferGeometry {
  return merge([
    [new THREE.CylinderGeometry(0.06, 0.11, height, 7).translate(0, height / 2, 0), 0x4a5063],
    [box(1.7, 0.08, 0.1, -0.8, height, 0), 0x4a5063],
  ]);
}

/** Bitter orange trees line the streets of Athens. */
export function createOrangeTree(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, number][] = [
    [new THREE.CylinderGeometry(0.08, 0.12, 1.8, 6).translate(0, 0.9, 0), 0x4b3a2a],
    [new THREE.IcosahedronGeometry(1.05, 1).scale(1, 0.95, 1).translate(0, 2.6, 0), 0x2c5230],
    [new THREE.IcosahedronGeometry(0.7, 0).translate(0.45, 3.1, 0.3), 0x356339],
  ];
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4;
    const y = 2.1 + (i % 5) * 0.24;
    const radius = Math.sqrt(Math.max(0.1, 1.1 - (y - 2.6) ** 2));
    parts.push([
      new THREE.OctahedronGeometry(0.1).translate(Math.cos(angle) * radius, y, Math.sin(angle) * radius), 0xf08a1c,
    ]);
  }
  return merge(parts);
}

export function createBigTree(): THREE.BufferGeometry {
  return merge([
    [new THREE.CylinderGeometry(0.18, 0.32, 3.6, 7).translate(0, 1.8, 0), 0x41352a],
    [new THREE.IcosahedronGeometry(2.3, 1).scale(1, 0.85, 1).translate(0, 5, 0), 0x223f29],
    [new THREE.IcosahedronGeometry(1.7, 0).translate(1, 6.1, 0.5), 0x2a4b30],
    [new THREE.IcosahedronGeometry(1.5, 0).translate(-0.9, 5.9, -0.7), 0x1d3724],
  ]);
}

export function createCypress(): THREE.BufferGeometry {
  return merge([
    [new THREE.CylinderGeometry(0.12, 0.16, 1, 6).translate(0, 0.5, 0), 0x41352a],
    [new THREE.SphereGeometry(1, 8, 10).scale(0.75, 4, 0.75).translate(0, 4.6, 0), 0x1f3a28],
  ]);
}

/** Periptero: the street kiosk with its roof, magazines, fridges and yellow light. */
export function createKiosk(): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry; glowMaterial: THREE.Material } {
  const solid = merge([
    [box(2.1, 2.3, 1.7, 0, 1.15, 0), 0xd8b24a],
    [box(4, 0.14, 3.6, 0, 2.62, 0), 0xe9e4d4],
    [box(4.05, 0.34, 0.06, 0, 2.5, -1.8), 0x2d5f9e], [box(4.05, 0.34, 0.06, 0, 2.5, 1.8), 0x2d5f9e],
    [box(0.06, 0.34, 3.6, -2, 2.5, 0), 0x2d5f9e], [box(0.06, 0.34, 3.6, 2, 2.5, 0), 0x2d5f9e],
    [box(0.75, 1.9, 0.7, -1.6, 0.95, 0.9), 0xb03232], [box(0.75, 1.9, 0.7, -1.6, 0.95, -0.1), 0x2c62a8],
    [box(1.9, 0.75, 0.5, 0.1, 0.38, -1.15), 0x6d5a3e], [box(1.9, 0.75, 0.5, 0.1, 0.38, 1.15), 0x6d5a3e],
  ]);
  const panel = (w: number, h: number) => new THREE.PlaneGeometry(w, h);
  const glow = mergeGeometries([
    panel(1.9, 1.1).translate(0.1, 1.55, 0.87),
    panel(1.9, 1.1).rotateY(Math.PI).translate(0.1, 1.55, -0.87),
    panel(1.5, 1.1).rotateY(Math.PI / 2).translate(1.07, 1.55, 0),
    panel(0.6, 1.5).rotateY(-Math.PI / 2).translate(-1.99, 1.05, 0.9),
    panel(0.6, 1.5).rotateY(-Math.PI / 2).translate(-1.99, 1.05, -0.1),
  ]);
  const texture = colorTexture(256, 128, (context) => {
    context.fillStyle = '#ffdf9a';
    context.fillRect(0, 0, 256, 128);
    // Rows of magazines, snacks and bottles.
    for (let y = 6; y < 120; y += 30) {
      for (let x = 4; x < 250; x += 18) {
        context.fillStyle = `hsl(${(x * 47 + y * 13) % 360} 70% ${40 + ((x + y) % 5) * 6}%)`;
        context.fillRect(x, y, 14, 24);
      }
    }
  });
  return { solid, glow, glowMaterial: new THREE.MeshBasicMaterial({ map: texture, color: 0xd8d0c0 }) };
}
