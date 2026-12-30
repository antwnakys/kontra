import * as THREE from 'three';
import { merge } from '../world/athens/propModels';
import type { AiKind } from './aiCar';

interface Shape {
  /** Side view as [z, y], nose at negative z. */
  body: [number, number][];
  cabin: [number, number][];
  width: number;
}

const SEDAN: Shape = {
  body: [[-2.15, 0.35], [-2.2, 0.62], [-2, 0.78], [-0.95, 0.9], [1.35, 0.94], [2.1, 0.9], [2.18, 0.62], [2.12, 0.35]],
  cabin: [[-0.95, 0.88], [-0.2, 1.4], [0.85, 1.42], [1.5, 0.92]],
  width: 1.74,
};
const HATCH: Shape = {
  body: [[-1.85, 0.35], [-1.92, 0.65], [-1.72, 0.84], [-0.95, 0.96], [1.75, 0.98], [1.86, 0.65], [1.8, 0.35]],
  cabin: [[-1, 0.94], [-0.35, 1.5], [1.15, 1.52], [1.72, 0.96]],
  width: 1.68,
};
const VAN: Shape = {
  body: [[-2.3, 0.4], [-2.36, 0.8], [-2.1, 1.05], [-1.4, 1.95], [2.3, 2.02], [2.34, 0.4]],
  cabin: [[-1.98, 1.14], [-1.42, 1.86], [-0.55, 1.88], [-0.55, 1.14]],
  width: 1.9,
};
const SHAPES: Record<AiKind, Shape> = { sedan: SEDAN, taxi: SEDAN, police: SEDAN, hatch: HATCH, van: VAN };

/** Generic low-poly cars that resemble no real model. White parts take the paint colour. */
export function createCarShape(kind: AiKind): { body: THREE.BufferGeometry; lights: THREE.BufferGeometry } {
  const { body, cabin, width } = SHAPES[kind];
  const nose = body[0]![0];
  const tail = body.at(-1)![0];
  const axle = Math.abs(nose) - 0.75;
  const parts: [THREE.BufferGeometry, number][] = [
    [extrude(body, width, 0.07), 0xffffff],
    [extrude(cabin, width - (kind === 'van' ? -0.02 : 0.2), 0.05), 0x10151d],
    [new THREE.BoxGeometry(width - 0.1, 0.16, tail - nose - 0.3).translate(0, 0.33, 0), 0x15161a],
  ];
  if (kind !== 'van') {
    const [a, b] = [cabin[1]!, cabin[2]!];
    parts.push([
      new THREE.BoxGeometry(width - 0.34, 0.05, b[0] - a[0] + 0.1).translate(0, (a[1] + b[1]) / 2 + 0.06, (a[0] + b[0]) / 2), 0xffffff,
    ]);
  }
  for (const side of [-1, 1]) {
    for (const z of [-axle, axle]) {
      const wheel = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12).rotateZ(Math.PI / 2);
      const rim = new THREE.CylinderGeometry(0.19, 0.19, 0.24, 8).rotateZ(Math.PI / 2);
      parts.push([wheel.translate(side * (width / 2 - 0.06), 0.32, z), 0x0c0c0e], [rim.translate(side * (width / 2 - 0.06), 0.32, z), 0x9a9da3]);
    }
  }
  if (kind === 'taxi') parts.push([new THREE.BoxGeometry(0.62, 0.18, 0.2).translate(0, 1.56, 0.3), 0xfff4c0]);
  if (kind === 'police') {
    const y = 0.68;
    parts.push(
      [new THREE.BoxGeometry(width + 0.05, 0.16, 3.3).translate(0, y, 0), 0x1c3f9e],
      [new THREE.BoxGeometry(1.1, 0.06, 0.26).translate(0, 1.5, 0.3), 0x222222],
    );
  }
  const lamp = (x: number, y: number, z: number, w: number) => new THREE.BoxGeometry(w, 0.13, 0.08).translate(x, y, z);
  const lights: [THREE.BufferGeometry, number][] = [];
  const height = kind === 'van' ? 0.82 : 0.66;
  for (const side of [-1, 1]) {
    lights.push([lamp(side * (width / 2 - 0.26), height, nose - 0.08, 0.34), 0xfff2d0]);
    lights.push([lamp(side * (width / 2 - 0.22), height + 0.06, tail + 0.06, 0.3), 0xd01008]);
  }
  return { body: merge(parts), lights: merge(lights) };
}

function extrude(profile: [number, number][], width: number, bevel: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
  const depth = width - bevel * 2;
  return new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel * 0.7, bevelThickness: bevel, bevelSegments: 1,
  }).translate(0, 0, -depth / 2).rotateY(Math.PI / 2);
}
