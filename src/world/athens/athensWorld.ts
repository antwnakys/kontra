import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createInstances } from '../meshBuilder';
import { createRandom } from '../random';
import { RoadNetwork } from '../roadNetwork';
import type { GameWorld } from '../world';
import { createBuildings, Occupancy } from './buildings';
import { createGround } from './ground';
import { createLandmarks } from './landmarks';
import { loadAthensMap, type MapBuilding } from './mapData';
import { createPropColliders, createPropVisuals, planProps } from './props';

/** Collision walls only need to be taller than a jump. */
const WALL_HEIGHT = 9;
const BARRIER_LENGTH = 4;

export async function createAthensWorld(): Promise<GameWorld> {
  const map = await loadAthensMap();
  const roads = new RoadNetwork(map.roads);
  const occupied = new Occupancy(map.buildings);
  roads.findClearRoads((x, z) => occupied.isFree(x, z, 1.1));
  const plan = planProps(map, roads, occupied);
  const [left, top, right, bottom] = map.bounds as [number, number, number, number];

  return {
    name: 'athens',
    // Amalias avenue, with the square on the left and the Parliament ahead on the right.
    spawn: roads.respawnPoint(60, 118, 0.75)!,
    bounds: map.bounds,
    roads,
    lamps: plan.lamps,
    createColliders(world) {
      const [cx, cz] = [(left + right) / 2, (top + bottom) / 2];
      const [hx, hz] = [(right - left) / 2, (bottom - top) / 2];
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx + 20, 0.5, hz + 20).setTranslation(cx, -0.5, cz));
      for (const [x, z, w, d] of [
        [left - 1, cz, 1, hz + 2], [right + 1, cz, 1, hz + 2], [cx, top - 1, hx + 2, 1], [cx, bottom + 1, hx + 2, 1],
      ] as const) {
        world.createCollider(RAPIER.ColliderDesc.cuboid(w, 10, d).setTranslation(x, 10, z));
      }
      world.createCollider(createBuildingCollider(map.buildings));
      createPropColliders(world, plan);
    },
    createVisuals(scene, detailed) {
      const props = createPropVisuals(plan);
      scene.add(
        createGround(map, roads),
        createBuildings([...map.buildings, ...createBackdrop(map.bounds)], detailed),
        createLandmarks(),
        createEdgeBarriers(map.bounds),
        props.group,
      );
      return props.knockables;
    },
  };
}

/** All building walls as one collision mesh. */
function createBuildingCollider(buildings: MapBuilding[]): RAPIER.ColliderDesc {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const { points } of buildings) {
    const first = vertices.length / 3;
    const count = points.length / 2;
    for (let i = 0; i < count; i++) {
      vertices.push(points[i * 2]!, -1, points[i * 2 + 1]!, points[i * 2]!, WALL_HEIGHT, points[i * 2 + 1]!);
      const [a, b] = [first + i * 2, first + ((i + 1) % count) * 2];
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return RAPIER.ColliderDesc.trimesh(
    new Float32Array(vertices), new Uint32Array(indices), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
  );
}

/** Invented buildings beyond the edge, so that the city does not simply stop. */
function createBackdrop([left, top, right, bottom]: number[]): MapBuilding[] {
  const random = createRandom(9);
  const result: MapBuilding[] = [];
  const add = (x: number, z: number, w: number, d: number) =>
    result.push({
      style: random() < 0.75 ? 'flats' : 'office',
      height: 15 + Math.floor(random() * 4) * 3.2,
      points: [x, z, x + w, z, x + w, z + d, x, z + d],
    });
  for (const row of [6, 40]) {
    for (let x = left! - 60; x < right! + 60; x += 24) {
      if (random() < 0.88) add(x, top! - row - 24, 21, 24);
      if (random() < 0.88) add(x, bottom! + row, 21, 24);
    }
    for (let z = top!; z < bottom!; z += 24) {
      if (random() < 0.88) add(left! - row - 24, z, 24, 21);
      if (random() < 0.88) add(right! + row, z, 24, 21);
    }
  }
  return result;
}

function createEdgeBarriers([left, top, right, bottom]: number[]): THREE.InstancedMesh {
  const matrices: THREE.Matrix4[] = [];
  const place = (x: number, z: number, heading: number) =>
    matrices.push(new THREE.Matrix4().makeRotationY(heading).setPosition(x, 0, z));
  for (let x = left! + 2; x < right!; x += BARRIER_LENGTH) {
    place(x, top!, Math.PI / 2);
    place(x, bottom!, Math.PI / 2);
  }
  for (let z = top! + 2; z < bottom!; z += BARRIER_LENGTH) {
    place(left!, z, 0);
    place(right!, z, 0);
  }
  const mesh = createInstances(
    new THREE.BoxGeometry(0.5, 0.95, BARRIER_LENGTH).translate(0, 0.47, 0), new THREE.MeshLambertMaterial(), matrices,
  );
  const colors = [new THREE.Color(0xc7432f), new THREE.Color(0xd8d4c8)];
  matrices.forEach((_, i) => mesh.setColorAt(i, colors[Math.floor(i / 2) % 2]!));
  return mesh;
}
