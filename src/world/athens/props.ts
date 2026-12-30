import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { Knockables } from '../knockables';
import { createChunkedInstances, createInstances } from '../meshBuilder';
import { createRandom } from '../random';
import type { RoadNetwork } from '../roadNetwork';
import { paintTexture } from '../textures';
import { isInside, type Occupancy } from './buildings';
import type { AthensMap } from './mapData';
import {
  createBigTree, createBin, createCafeTable, createCypress, createKiosk, createLampPole, createOrangeTree, createScooter,
} from './propModels';

const LAMP_HEIGHT = 6.5;
const SCOOTER_COLORS = [0xb8322c, 0xd9d4c7, 0x2c3e63, 0x1d1f24, 0x7b9b8b, 0xd9a02f, 0x5d6167];

interface Place {
  x: number;
  z: number;
  heading: number;
}

/** Where everything on the pavement stands. Pure data, so physics and graphics always agree. */
export interface PropPlan {
  lamps: Place[];
  scooters: Place[];
  bins: Place[];
  orangeTrees: Place[];
  tables: Place[];
  kiosks: Place[];
  bigTrees: Place[];
  cypresses: Place[];
  ramps: Place[];
}

export function planProps(map: AthensMap, roads: RoadNetwork, occupied: Occupancy): PropPlan {
  const random = createRandom(21);
  const plan: PropPlan = {
    lamps: [], scooters: [], bins: [], orangeTrees: [], tables: [], kiosks: [], bigTrees: [], cypresses: [], ramps: [],
  };
  const clearOfRoads = (x: number, z: number, margin: number) => {
    const nearest = roads.nearest(x, z);
    return !nearest || nearest.away > nearest.road.width / 2 + margin;
  };

  for (const road of roads.roads) {
    if (road.length < 14) continue;
    const beside = (distance: number, side: number, gap: number): Place => {
      const { x, z, heading } = roads.pointAt(road, distance);
      const offset = side * (road.width / 2 + gap);
      return { x: x + Math.cos(heading) * offset, z: z - Math.sin(heading) * offset, heading: heading + (side > 0 ? 0 : Math.PI) };
    };
    const big = road.width >= 9;
    let side = random() < 0.5 ? 1 : -1;
    for (let distance = 7; distance < road.length - 5; distance += big ? 24 : 30) {
      const lamp = beside(distance, side, 0.5);
      if (occupied.isFree(lamp.x, lamp.z) && clearOfRoads(lamp.x, lamp.z, 0.3)) plan.lamps.push(lamp);
      side = -side;
    }
    for (let distance = 9; distance < road.length - 9; distance += 5 + random() * 9) {
      const kerb = random() < 0.5 ? 1 : -1;
      const chance = random();
      const place = beside(distance, kerb, chance < 0.55 ? 0.95 : 1.5);
      if (!occupied.isFree(place.x, place.z, 0.7) || !clearOfRoads(place.x, place.z, 0.5)) continue;
      if (chance < 0.55) {
        // Scooters are always parked in little rows.
        const count = 1 + Math.floor(random() * 4);
        for (let i = 0; i < count; i++) {
          const spot = beside(distance + i * 0.95, kerb, 0.95);
          if (!occupied.isFree(spot.x, spot.z, 0.6)) break;
          plan.scooters.push({ ...spot, heading: spot.heading + Math.PI / 2 + (random() - 0.5) * 0.35 });
        }
      } else if (chance < 0.68) {
        plan.bins.push({ ...place, heading: place.heading + Math.PI / 2 });
      } else if (chance < 0.92 || !big) {
        plan.orangeTrees.push(place);
      } else if (plan.kiosks.every((kiosk) => Math.hypot(kiosk.x - place.x, kiosk.z - place.z) > 110)) {
        const kiosk = beside(distance, kerb, 3);
        if (occupied.isFree(kiosk.x, kiosk.z, 2.3) && clearOfRoads(kiosk.x, kiosk.z, 2)) plan.kiosks.push(kiosk);
      }
    }
  }

  for (const [x, z] of map.trees as [number, number][]) {
    if (clearOfRoads(x, z, 1)) plan.bigTrees.push({ x, z, heading: random() * 6 });
  }
  scatter(map, 'green', 9.5, random, (x, z) => {
    if (!occupied.isFree(x, z, 1) || !clearOfRoads(x, z, 2)) return;
    (random() < 0.24 ? plan.cypresses : plan.bigTrees).push({ x, z, heading: random() * 6 });
  });
  scatter(map, 'stone', 9, random, (x, z) => {
    if (random() < 0.3 && occupied.isFree(x, z, 1.4) && clearOfRoads(x, z, 1.5)) {
      plan.tables.push({ x, z, heading: random() * 6 });
    }
  });

  // Ramps on the widest streets, to one side so that you can also pass.
  for (const road of roads.roads) {
    if (road.width < 14 || road.length < 75) continue;
    const { x, z, heading } = roads.pointAt(road, road.length * 0.55);
    if (plan.ramps.some((ramp) => Math.hypot(ramp.x - x, ramp.z - z) < 170)) continue;
    plan.ramps.push({ x: x + Math.cos(heading) * 4, z: z - Math.sin(heading) * 4, heading });
  }
  return plan;
}

/** Calls `use` on a loose grid of points inside one kind of ground. */
function scatter(
  map: AthensMap, kind: 'green' | 'stone', spacing: number, random: () => number, use: (x: number, z: number) => void,
): void {
  for (const tile of map.tiles) {
    for (const [outline, ...holes] of tile[kind]) {
      const xs = outline!.filter((_, i) => i % 2 === 0);
      const zs = outline!.filter((_, i) => i % 2 === 1);
      for (let x = Math.min(...xs) + spacing / 2; x < Math.max(...xs); x += spacing) {
        for (let z = Math.min(...zs) + spacing / 2; z < Math.max(...zs); z += spacing) {
          const px = x + (random() - 0.5) * spacing * 0.8;
          const pz = z + (random() - 0.5) * spacing * 0.8;
          if (isInside(outline!, px, pz) && !holes.some((hole) => isInside(hole, px, pz))) use(px, pz);
        }
      }
    }
  }
}

export const RAMP = { width: 4.2, length: 8, height: 1.5 };

/** Corners of the ramp wedge, rising towards -Z. */
function rampPoints(): number[] {
  const { width, length, height } = RAMP;
  const [w, l] = [width / 2, length / 2];
  return [-w, 0, l, w, 0, l, -w, 0, -l, w, 0, -l, -w, height, -l, w, height, -l];
}

/** Things that do not give way: trees, kiosks and ramps. */
export function createPropColliders(world: RAPIER.World, plan: PropPlan): void {
  const upright = (heading: number) => ({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) });
  for (const { x, z } of [...plan.bigTrees, ...plan.cypresses]) {
    world.createCollider(RAPIER.ColliderDesc.cylinder(2, 0.28).setTranslation(x, 2, z));
  }
  for (const { x, z, heading } of plan.kiosks) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.7, 1.4, 1.2).setTranslation(x, 1.4, z).setRotation(upright(heading)),
    );
  }
  for (const { x, z, heading } of plan.ramps) {
    const shape = RAPIER.ColliderDesc.convexHull(new Float32Array(rampPoints()))!;
    world.createCollider(shape.setTranslation(x, 0, z).setRotation(upright(heading)));
  }
}

export interface PropVisuals {
  group: THREE.Group;
  knockables: Knockables;
}

export function createPropVisuals(plan: PropPlan): PropVisuals {
  const group = new THREE.Group();
  const painted = new THREE.MeshLambertMaterial({ vertexColors: true });
  const foliage = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const matrices = (places: Place[]) =>
    places.map(({ x, z, heading }) => new THREE.Matrix4().makeRotationY(heading).setPosition(x, 0, z));

  const lampGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc988).multiplyScalar(2.6) });
  const knockables = new Knockables([
    {
      geometry: createLampPole(LAMP_HEIGHT), material: painted, radius: 0.12, weight: 4,
      extras: [{ geometry: new THREE.BoxGeometry(0.9, 0.08, 0.26).translate(-1.3, LAMP_HEIGHT - 0.07, 0), material: lampGlow }],
    },
    { geometry: createScooter(), material: painted, radius: 0.35, weight: 2.2 },
    { geometry: createBin(), material: painted, radius: 0.55, weight: 3 },
    { geometry: createOrangeTree(), material: foliage, radius: 0.15, weight: 3 },
    { geometry: createCafeTable(), material: painted, radius: 0.7, weight: 1 },
  ]);
  const scooterColors = plan.scooters.map((_, i) => new THREE.Color(SCOOTER_COLORS[(i * 5) % SCOOTER_COLORS.length]!));
  [plan.lamps, plan.scooters, plan.bins, plan.orangeTrees, plan.tables].forEach((places, kind) =>
    knockables.place(kind, matrices(places), kind === 1 ? scooterColors : undefined),
  );
  group.add(knockables.group, createLightPools(plan));

  group.add(
    createChunkedInstances(createBigTree(), foliage, matrices(plan.bigTrees)),
    createChunkedInstances(createCypress(), foliage, matrices(plan.cypresses)),
  );
  const kiosk = createKiosk();
  group.add(
    createInstances(kiosk.solid, painted, matrices(plan.kiosks)),
    createInstances(kiosk.glow, kiosk.glowMaterial, matrices(plan.kiosks)),
    createInstances(createRampGeometry(), createRampMaterial(), matrices(plan.ramps)),
  );
  return { group, knockables };
}

/** Painted circles of light. Hundreds of real lamps would stop any graphics card. */
function createLightPools(plan: PropPlan): THREE.Group {
  const texture = paintTexture(128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(0.35, '#777');
    gradient.addColorStop(1, '#000');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  });
  const material = new THREE.MeshBasicMaterial({
    map: texture, color: 0xff9d4a, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  const lamps = plan.lamps.map(({ x, z, heading }) =>
    new THREE.Matrix4().makeRotationY(heading).setPosition(x, 0, z));
  const kiosks = plan.kiosks.map(({ x, z }) => new THREE.Matrix4().makeTranslation(x, 0, z));
  return createChunkedInstances(
    new THREE.PlaneGeometry(21, 21).rotateX(-Math.PI / 2).translate(-1.6, 0.03, 0), material, [...lamps, ...kiosks],
  );
}

function createRampGeometry(): THREE.BufferGeometry {
  const p = rampPoints();
  const corner = (i: number) => p.slice(i * 3, i * 3 + 3);
  const faces = [[0, 1, 5, 4], [2, 3, 1, 0], [3, 2, 4, 5], [0, 4, 2, 2], [1, 3, 5, 5]];
  const positions: number[] = [];
  const uvs: number[] = [];
  faces.forEach(([a, b, c, d], face) => {
    for (const i of [a!, b!, c!, a!, c!, d!]) positions.push(...corner(i));
    const top = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
    uvs.push(...(face === 0 ? top : top.map(() => 0.02)));
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

function createRampMaterial(): THREE.Material {
  const map = paintTexture(128, 256, (context) => {
    context.fillStyle = '#4a4d55';
    context.fillRect(0, 0, 128, 256);
    context.strokeStyle = '#f2b632';
    context.lineWidth = 16;
    for (let y = 250; y > 0; y -= 62) {
      context.beginPath();
      context.moveTo(14, y);
      context.lineTo(64, y - 40);
      context.lineTo(114, y);
      context.stroke();
    }
  });
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.25, side: THREE.DoubleSide });
}
