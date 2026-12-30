import * as THREE from 'three';
import { createGroundMaterials, GROUND_TEXTURE_METRES } from '../groundMaterials';
import { createInstances, MeshBuilder } from '../meshBuilder';
import type { RoadNetwork } from '../roadNetwork';
import type { AthensMap, GroundKind } from './mapData';

const KINDS: GroundKind[] = ['road', 'pavement', 'stone', 'green'];
const WHITE = [1, 1, 1];
/** Paint lies this far above the road. */
const PAINT_Y = 0.015;
/** Map tiles are 120 m; joining 2 x 2 keeps the number of draw calls low. */
const CHUNK = 240;

export function createGround(map: AthensMap, roads: RoadNetwork): THREE.Group {
  const group = new THREE.Group();
  const materials = createGroundMaterials();
  const chunks = new Map<string, MeshBuilder>();
  const curbs = new MeshBuilder();

  for (const tile of map.tiles) {
    for (const kind of KINDS) {
      for (const rings of tile[kind]) {
        const [x, z] = rings[0]! as [number, number];
        const key = `${kind},${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
        if (!chunks.has(key)) chunks.set(key, new MeshBuilder());
        chunks.get(key)!.area(rings, 0, GROUND_TEXTURE_METRES, WHITE);
        if (kind === 'road') rings.forEach((ring) => addCurbs(curbs, ring));
      }
    }
  }
  for (const [key, builder] of chunks) {
    if (builder.isEmpty) continue;
    const mesh = builder.build(materials[key.split(',')[0] as GroundKind]);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const paint = new THREE.MeshStandardMaterial({
    color: 0xbcb9ae, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const curb = paint.clone();
  curb.color.set(0x8d8a82);
  group.add(curbs.build(curb), createLaneMarks(roads, paint), createCrossings(map, paint));

  // Everything beyond the map edge.
  const outside = new THREE.Mesh(
    new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x14161d }),
  );
  outside.position.y = -0.3;
  group.add(outside);
  return group;
}

/** Light edge stones between road and pavement. */
function addCurbs(builder: MeshBuilder, ring: number[]): void {
  const isTileEdge = (value: number, next: number, origin: number) =>
    Math.abs(value - next) < 0.05 && Math.abs((value - origin) % 120) < 0.05;
  for (let i = 0; i < ring.length; i += 2) {
    const x0 = ring[i]!;
    const z0 = ring[i + 1]!;
    const x1 = ring[(i + 2) % ring.length]!;
    const z1 = ring[(i + 3) % ring.length]!;
    const length = Math.hypot(x1 - x0, z1 - z0);
    // The map is cut into tiles; those cuts are not real edges.
    if (length < 0.3 || isTileEdge(x0, x1, -480) || isTileEdge(z0, z1, -470)) continue;
    const nx = ((z1 - z0) / length) * 0.12;
    const nz = ((x0 - x1) / length) * 0.12;
    const corner = (x: number, z: number, side: number) => [x + nx * side, PAINT_Y, z + nz * side];
    builder.quad(
      [corner(x0, z0, 1), corner(x0, z0, -1), corner(x1, z1, -1), corner(x1, z1, 1)],
      [0, 1, 0], [0, 0, 0, 0, 0, 0, 0, 0], [WHITE],
    );
  }
}

function createLaneMarks(network: RoadNetwork, material: THREE.Material): THREE.InstancedMesh {
  const matrices: THREE.Matrix4[] = [];
  for (const road of network.roads) {
    if (road.width < 9 || road.length < 20) continue;
    const lanes = road.width >= 14 ? 3 : 2;
    for (let distance = 9; distance < road.length - 9; distance += 7) {
      const { x, z, heading } = network.pointAt(road, distance);
      for (let line = 1; line < lanes; line++) {
        const side = (line / lanes - 0.5) * road.width;
        matrices.push(
          new THREE.Matrix4()
            .makeRotationY(heading)
            .setPosition(x + Math.cos(heading) * side, PAINT_Y, z - Math.sin(heading) * side),
        );
      }
    }
  }
  return createInstances(new THREE.PlaneGeometry(0.14, 2.6).rotateX(-Math.PI / 2), material, matrices);
}

/** Zebra crossings: stripes along the driving direction, repeated across the road. */
function createCrossings(map: AthensMap, material: THREE.Material): THREE.InstancedMesh {
  const matrices: THREE.Matrix4[] = [];
  for (const { points } of map.crossings) {
    const [x0, z0, x1, z1] = points as [number, number, number, number];
    const length = Math.hypot(x1 - x0, z1 - z0);
    const heading = Math.atan2(x0 - x1, z0 - z1);
    for (let distance = 0.5; distance < length; distance += 1) {
      const t = distance / length;
      matrices.push(
        new THREE.Matrix4()
          .makeRotationY(heading)
          .setPosition(x0 + (x1 - x0) * t, PAINT_Y, z0 + (z1 - z0) * t),
      );
    }
  }
  return createInstances(new THREE.PlaneGeometry(3.2, 0.5).rotateX(-Math.PI / 2), material, matrices);
}
