import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SpawnPoint } from '../car/vehicle';
import { paintTexture } from './textures';
import type { GameWorld } from './world';
import { OVAL, sampleOval, type OvalPoint } from './oval';

const GROUND_HALF = { x: 110, z: 210 };
const BARRIER = { length: 4, height: 0.9, thickness: 0.5 };
const BARRIER_OFFSET = OVAL.roadWidth / 2 + 1.5;
const LAMP_OFFSET = OVAL.roadWidth / 2 + 3;
const LAMP_HEIGHT = 7;

export const TRACK_SPAWN: SpawnPoint = {
  position: { x: OVAL.radius, y: 0.8, z: 60 },
  heading: 0,
};

export function createTrackWorld(): GameWorld {
  return {
    name: 'track',
    spawn: TRACK_SPAWN,
    bounds: [-GROUND_HALF.x, -GROUND_HALF.z, GROUND_HALF.x, GROUND_HALF.z],
    roads: null,
    lamps: sampleOval(LAMP_OFFSET, 32),
    createColliders: createTrackColliders,
    createVisuals(scene) {
      createTrackVisuals(scene);
      return null;
    },
  };
}

/** Collision shapes only, so tests can use them without a browser. */
export function createTrackColliders(world: RAPIER.World): void {
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(GROUND_HALF.x, 0.5, GROUND_HALF.z).setTranslation(0, -0.5, 0),
  );
  for (const { x, z, heading } of barrierPoints()) {
    // Colliders are taller than the visible barrier so the car cannot hop over.
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(BARRIER.thickness / 2, 2, BARRIER.length / 2 + 0.1)
        .setTranslation(x, 2, z)
        .setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }),
    );
  }
}

export function createTrackVisuals(scene: THREE.Scene): void {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND_HALF.x * 2, GROUND_HALF.z * 2),
    new THREE.MeshLambertMaterial({ map: createGridTexture() }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const edge = OVAL.roadWidth / 2;
  scene.add(createRibbon(-edge, edge, 0.01, 0x30343f));
  scene.add(createRibbon(-edge, -edge + 0.3, 0.02, 0xe8e4d8));
  scene.add(createRibbon(edge - 0.3, edge, 0.02, 0xe8e4d8));
  scene.add(createLaneDashes(), createStartLine(), createBarriers(), ...createLamps());
}

function barrierPoints(): OvalPoint[] {
  return sampleOval(BARRIER_OFFSET, BARRIER.length);
}

/** A flat strip that follows the oval between two sideways offsets. */
function createRibbon(inner: number, outer: number, y: number, color: number): THREE.Mesh {
  // Same number of points on both edges: sample the middle, then push sideways.
  const points = sampleOval(0, 3);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  points.forEach(({ x, z, heading }, i) => {
    const outX = Math.cos(heading);
    const outZ = -Math.sin(heading);
    positions.push(x + outX * inner, y, z + outZ * inner);
    positions.push(x + outX * outer, y, z + outZ * outer);
    normals.push(0, 1, 0, 0, 1, 0);
    const a = i * 2;
    const b = ((i + 1) % points.length) * 2;
    indices.push(a, a + 1, b, a + 1, b + 1, b);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
  mesh.receiveShadow = true;
  return mesh;
}

/** Draws one shape at many places with a single draw call. */
function createInstances(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  points: OvalPoint[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, points.length);
  const matrix = new THREE.Matrix4();
  points.forEach(({ x, z, heading }, i) => {
    mesh.setMatrixAt(i, matrix.makeRotationY(heading).setPosition(x, 0, z));
  });
  return mesh;
}

function createLaneDashes(): THREE.InstancedMesh {
  const geometry = new THREE.PlaneGeometry(0.2, 3).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
  return createInstances(
    geometry,
    new THREE.MeshLambertMaterial({ color: 0xe8e4d8 }),
    sampleOval(0, 9),
  );
}

function createStartLine(): THREE.Mesh {
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(OVAL.roadWidth - 0.6, 0.6),
    new THREE.MeshLambertMaterial({ color: 0x77726a }),
  );
  line.rotation.x = -Math.PI / 2;
  line.position.set(OVAL.radius, 0.03, TRACK_SPAWN.position.z - 6);
  return line;
}

function createBarriers(): THREE.InstancedMesh {
  const { thickness, height, length } = BARRIER;
  const geometry = new THREE.BoxGeometry(thickness, height, length).translate(0, height / 2, 0);
  const points = barrierPoints();
  const mesh = createInstances(geometry, new THREE.MeshLambertMaterial(), points);
  const colors = [new THREE.Color(0xd9483b), new THREE.Color(0xe8e4d8)];
  points.forEach((_, i) => mesh.setColorAt(i, colors[i % 2]!));
  mesh.castShadow = true;
  return mesh;
}

/**
 * Real lights are expensive, so the lamps only pretend: a glowing head plus a
 * soft bright circle painted on the ground.
 */
function createLamps(): THREE.InstancedMesh[] {
  const points = sampleOval(LAMP_OFFSET, 32);
  const pole = new THREE.CylinderGeometry(0.08, 0.12, LAMP_HEIGHT, 6);
  pole.translate(0, LAMP_HEIGHT / 2, 0);
  const head = new THREE.BoxGeometry(2, 0.15, 0.4).translate(-0.9, LAMP_HEIGHT, 0);
  const pool = new THREE.CircleGeometry(11, 24).rotateX(-Math.PI / 2).translate(-5, 0.04, 0);
  return [
    createInstances(pole, new THREE.MeshLambertMaterial({ color: 0x4a5063 }), points),
    createInstances(head, new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), points),
    createInstances(
      pool,
      new THREE.MeshBasicMaterial({
        map: createGlowTexture(),
        color: 0xff9d45,
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      points,
    ),
  ];
}

/** Grid lines on open asphalt make speed visible where there is no road. */
function createGridTexture(): THREE.CanvasTexture {
  const texture = paintTexture(256, 256, (context) => {
    context.fillStyle = '#1d212c';
    context.fillRect(0, 0, 256, 256);
    context.strokeStyle = '#343b4d';
    context.lineWidth = 4;
    context.strokeRect(0, 0, 256, 256);
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.repeat.set(GROUND_HALF.x / 5, GROUND_HALF.z / 5);
  return texture;
}

function createGlowTexture(): THREE.CanvasTexture {
  return paintTexture(128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(1, '#000000');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  });
}
