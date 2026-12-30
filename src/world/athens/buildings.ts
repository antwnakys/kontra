import * as THREE from 'three';
import { MeshBuilder } from '../meshBuilder';
import { createRandom } from '../random';
import { createFacadeMaterials, FACADE_CELLS, type FacadeKind } from './facades';
import type { MapBuilding } from './mapData';

const CHUNK = 240;
const FLOOR_HEIGHT = 3.2;
const SHOP_HEIGHT = 4;
const BAY_WIDTH = 3.3;

/** Wall paint: Athens is mostly white, cream and grey concrete. */
const WALLS: Record<string, number[]> = {
  flats: [0xe9e4d6, 0xddd4c0, 0xcfcac0, 0xe6d9bd, 0xc4beb2, 0xd9c7a8],
  office: [0xb9c2cc, 0xa9b0b6, 0xc7c2b8],
  neoclassical: [0xf0d9a4, 0xeac495, 0xe8b59a, 0xf1e6cc, 0xd9c49a, 0xe3a88a],
  church: [0xe8d3ae, 0xe2c39a],
  landmark: [0xffe3ae],
};
const AWNINGS = [0x2f6f4f, 0xc75b39, 0xd9c08a, 0x3b5f8a, 0xb8443c];

type Materials = Record<FacadeKind | 'roof', THREE.Material>;

export function createBuildings(buildings: MapBuilding[], withBalconies: boolean): THREE.Group {
  const group = new THREE.Group();
  const materials: Materials = {
    ...createFacadeMaterials(),
    roof: new THREE.MeshLambertMaterial({ vertexColors: true }),
  };
  const chunks = new Map<string, Chunk>();
  const random = createRandom(5);
  const occupied = new Occupancy(buildings);

  for (const building of buildings) {
    const [x, z] = building.points as [number, number];
    const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    if (!chunks.has(key)) chunks.set(key, new Chunk());
    chunks.get(key)!.add(building, occupied, random);
  }
  const shapes = { balcony: createBalconyGeometry(), awning: createAwningGeometry() };
  const details = {
    balcony: new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
    awning: new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
  };
  for (const chunk of chunks.values()) {
    for (const [kind, builder] of chunk.builders) group.add(builder.build(materials[kind]));
    if (!withBalconies) continue;
    for (const kind of ['balcony', 'awning'] as const) {
      const items = chunk[kind];
      if (items.length === 0) continue;
      const mesh = new THREE.InstancedMesh(shapes[kind], details[kind], items.length);
      items.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return group;
}

interface Detail {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

class Chunk {
  readonly builders = new Map<FacadeKind | 'roof', MeshBuilder>();
  readonly balcony: Detail[] = [];
  readonly awning: Detail[] = [];

  add({ style, height, points }: MapBuilding, occupied: Occupancy, random: () => number): void {
    const palette = WALLS[style]!;
    const wall = new THREE.Color(palette[Math.floor(random() * palette.length)]!);
    const facade: FacadeKind = style === 'church' || style === 'landmark' ? 'neoclassical' : style;
    const hasShops = (style === 'flats' || style === 'office') && height > 7;
    const bottom = hasShops ? SHOP_HEIGHT : 0;
    const floorHeight = style === 'landmark' ? 6.2 : FLOOR_HEIGHT;
    const floors = Math.max(1, Math.round((height - bottom) / floorHeight));
    const shiftU = Math.floor(random() * FACADE_CELLS);
    const shiftV = Math.floor(random() * FACADE_CELLS);

    // Street lamps light the lower floors more than the upper ones.
    const shade = (y: number) => {
      const light = 0.34 + 0.75 * Math.exp(-y / 9) + (style === 'landmark' ? 0.9 : 0);
      return [wall.r * light * 1.15, wall.g * light, wall.b * light * 0.82];
    };

    for (let i = 0; i < points.length; i += 2) {
      const x0 = points[i]!;
      const z0 = points[i + 1]!;
      const x1 = points[(i + 2) % points.length]!;
      const z1 = points[(i + 3) % points.length]!;
      const length = Math.hypot(x1 - x0, z1 - z0);
      if (length < 0.2) continue;
      // The outlines run so that this points out of the building.
      const normal = [(z1 - z0) / length, 0, (x0 - x1) / length];
      const bays = Math.max(length < 2 ? 0 : 1, Math.round(length / (BAY_WIDTH * (style === 'landmark' ? 1.7 : 1))));
      const face = (kind: FacadeKind, y0: number, y1: number, v0: number, v1: number) => {
        const u0 = shiftU / FACADE_CELLS;
        const u1 = u0 + (bays === 0 ? 0.01 : bays / FACADE_CELLS);
        this.builder(kind).quad(
          [[x1, y0, z1], [x0, y0, z0], [x0, y1, z0], [x1, y1, z1]],
          normal, [u0, v0, u1, v0, u1, v1, u0, v1],
          [shade(y0), shade(y0), shade(y1), shade(y1)],
        );
      };
      if (hasShops) face('shops', 0, SHOP_HEIGHT, shiftV / FACADE_CELLS, (shiftV + 1) / FACADE_CELLS);
      face(facade, bottom, height, shiftV / FACADE_CELLS, (shiftV + floors) / FACADE_CELLS);

      const open = length > 4 && occupied.isFree((x0 + x1) / 2 + normal[0]! * 1.8, (z0 + z1) / 2 + normal[2]! * 1.8);
      if (open && hasShops) {
        this.addDetails({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, normal, length, floors, wall, style }, random);
      }
    }
    const top = shade(height).map((value) => value * 0.55);
    this.builder('roof').area([points], height, 1, top);
  }

  private addDetails(
    { x, z, normal, length, floors, wall, style }:
      { x: number; z: number; normal: number[]; length: number; floors: number; wall: THREE.Color; style: string },
    random: () => number,
  ): void {
    const rotation = Math.atan2(normal[0]!, normal[2]!);
    const place = (y: number, width: number, depth: number, height = 1) =>
      new THREE.Matrix4()
        .makeRotationY(rotation)
        .setPosition(x, y, z)
        .multiply(new THREE.Matrix4().makeScale(width, height, depth));
    const awningColor = () => new THREE.Color(AWNINGS[Math.floor(random() * AWNINGS.length)]!).multiplyScalar(0.75);
    if (random() < 0.5) this.awning.push({ matrix: place(3.1, length * 0.8, 1.6), color: awningColor() });
    if (style !== 'flats') return;
    const width = length * (0.6 + random() * 0.35);
    const depth = 1 + random() * 0.5;
    const color = wall.clone().multiplyScalar(0.62);
    for (let floor = 0; floor < floors; floor++) {
      const y = SHOP_HEIGHT + floor * FLOOR_HEIGHT;
      const fade = 0.55 + 0.6 * Math.exp(-y / 12);
      this.balcony.push({ matrix: place(y, width, depth), color: color.clone().multiplyScalar(fade) });
      if (random() < 0.16) this.awning.push({ matrix: place(y + 2.55, width, depth), color: awningColor().multiplyScalar(fade) });
    }
  }

  private builder(kind: FacadeKind | 'roof'): MeshBuilder {
    if (!this.builders.has(kind)) this.builders.set(kind, new MeshBuilder());
    return this.builders.get(kind)!;
  }
}

/** Answers "is there a building at this point?" quickly. */
export class Occupancy {
  private readonly cells = new Map<string, number[][]>();

  constructor(buildings: MapBuilding[]) {
    for (const { points } of buildings) {
      const xs = points.filter((_, i) => i % 2 === 0);
      const zs = points.filter((_, i) => i % 2 === 1);
      for (let cx = cell(Math.min(...xs)); cx <= cell(Math.max(...xs)); cx++) {
        for (let cz = cell(Math.min(...zs)); cz <= cell(Math.max(...zs)); cz++) {
          const key = `${cx},${cz}`;
          if (!this.cells.has(key)) this.cells.set(key, []);
          this.cells.get(key)!.push(points);
        }
      }
    }
  }

  /** With a radius it also checks eight points around. */
  isFree(x: number, z: number, radius = 0): boolean {
    if (radius > 0) {
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        if (!this.isFree(x + Math.cos(angle) * radius, z + Math.sin(angle) * radius)) return false;
      }
    }
    return !this.cells.get(`${cell(x)},${cell(z)}`)?.some((points) => isInside(points, x, z));
  }
}

function cell(value: number): number {
  return Math.floor(value / 30);
}

export function isInside(points: number[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const xi = points[i]!;
    const zi = points[i + 1]!;
    const xj = points[j]!;
    const zj = points[j + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** One metre wide and deep: a slab with a low wall on three sides. Scaled to fit. */
function createBalconyGeometry(): THREE.BufferGeometry {
  const builder = new MeshBuilder();
  const uv = [0, 0, 0, 0, 0, 0, 0, 0];
  const add = (corners: number[][], normal: number[], light: number) =>
    builder.quad(corners, normal, uv, [[light, light, light]]);
  const l = -0.5;
  const r = 0.5;
  add([[l, 0, 0], [r, 0, 0], [r, 0, 1], [l, 0, 1]], [0, -1, 0], 0.7);
  add([[l, 0.12, 1], [r, 0.12, 1], [r, 0.12, 0], [l, 0.12, 0]], [0, 1, 0], 0.8);
  add([[l, 0, 1], [r, 0, 1], [r, 0.95, 1], [l, 0.95, 1]], [0, 0, 1], 1);
  add([[l, 0, 0], [l, 0, 1], [l, 0.95, 1], [l, 0.95, 0]], [-1, 0, 0], 0.85);
  add([[r, 0, 1], [r, 0, 0], [r, 0.95, 0], [r, 0.95, 1]], [1, 0, 0], 0.85);
  return builder.build(new THREE.Material()).geometry;
}

function createAwningGeometry(): THREE.BufferGeometry {
  const builder = new MeshBuilder();
  builder.quad(
    [[-0.5, -0.55, 1.1], [0.5, -0.55, 1.1], [0.5, 0.1, 0], [-0.5, 0.1, 0]],
    [0, 0.86, 0.5], [0, 0, 0, 0, 0, 0, 0, 0], [[1, 1, 1]],
  );
  return builder.build(new THREE.Material()).geometry;
}
