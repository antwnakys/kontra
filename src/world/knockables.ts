import * as THREE from 'three';

const CELL = 12;
/** Objects are drawn in groups of this size, so that distant ones can be skipped. */
const DRAW_CHUNK = 160;
/** The car's outline, a little generous. */
const CAR_HALF = { width: 1, length: 2.2 };
const FALL_TIME = 6;

export interface KnockableKind {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Extra meshes that move together with the object, e.g. a glowing lamp head. */
  extras?: { geometry: THREE.BufferGeometry; material: THREE.Material }[];
  radius: number;
  /** Heavier things fly less and slow the car down more. */
  weight: number;
}

interface Item {
  kind: number;
  /** The meshes that draw it, and its number inside them. */
  meshes: THREE.InstancedMesh[];
  index: number;
  x: number;
  z: number;
  matrix: THREE.Matrix4;
  down: boolean;
}

interface Flying {
  item: Item;
  time: number;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotation: THREE.Quaternion;
  axis: THREE.Vector3;
  spin: number;
}

/**
 * Street furniture that the car can run over. It flies off with simple
 * hand-made motion: hundreds of real physics objects would be far too slow.
 */
export class Knockables {
  readonly group = new THREE.Group();
  private readonly cells = new Map<string, Item[]>();
  private readonly chunks: { x: number; z: number; group: THREE.Group }[] = [];
  private readonly flying: Flying[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor(private readonly kinds: KnockableKind[]) {}

  /** Adds all objects of one kind. */
  place(kind: number, matrices: THREE.Matrix4[], colors?: THREE.Color[]): void {
    const { geometry, material, extras = [] } = this.kinds[kind]!;
    const chunks = new Map<string, number[]>();
    matrices.forEach(({ elements }, i) => {
      const key = `${Math.floor(elements[12]! / DRAW_CHUNK)},${Math.floor(elements[14]! / DRAW_CHUNK)}`;
      if (!chunks.has(key)) chunks.set(key, []);
      chunks.get(key)!.push(i);
    });
    for (const [key, members] of chunks) {
      const group = new THREE.Group();
      const meshes = [{ geometry, material }, ...extras].map((part, partIndex) => {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, members.length);
        members.forEach((member, i) => {
          mesh.setMatrixAt(i, matrices[member]!);
          if (colors && partIndex === 0) mesh.setColorAt(i, colors[member]!);
        });
        mesh.computeBoundingSphere();
        // Room for objects that fly out of their group.
        mesh.boundingSphere!.radius += 25;
        group.add(mesh);
        return mesh;
      });
      const [cx, cz] = key.split(',').map((value) => (Number(value) + 0.5) * DRAW_CHUNK) as [number, number];
      this.chunks.push({ x: cx, z: cz, group });
      this.group.add(group);
      members.forEach((member, index) => {
        const matrix = matrices[member]!;
        const x = matrix.elements[12]!;
        const z = matrix.elements[14]!;
        const cell = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        if (!this.cells.has(cell)) this.cells.set(cell, []);
        this.cells.get(cell)!.push({ kind, meshes, index, x, z, matrix, down: false });
      });
    }
  }

  /** Hides groups that are too far away to see. */
  cull(camera: THREE.Vector3, distance: number): void {
    for (const { x, z, group } of this.chunks) {
      group.visible = Math.hypot(x - camera.x, z - camera.z) < distance + DRAW_CHUNK * 0.7;
    }
  }

  /**
   * Knocks over whatever the car touches.
   * Returns the total weight that was hit, so the car can be slowed down.
   */
  hit(car: THREE.Vector3, rotation: THREE.Quaternion, velocity: THREE.Vector3Like, speed: number): number {
    if (speed < 2) return 0;
    const sin = 2 * (rotation.w * rotation.y + rotation.x * rotation.z);
    const cos = 1 - 2 * (rotation.y * rotation.y + rotation.x * rotation.x);
    const cx = Math.floor(car.x / CELL);
    const cz = Math.floor(car.z / CELL);
    let weight = 0;
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        for (const item of this.cells.get(`${i},${j}`) ?? []) {
          if (item.down) continue;
          const dx = item.x - car.x;
          const dz = item.z - car.z;
          const { radius } = this.kinds[item.kind]!;
          // Position of the object as seen from the car.
          const side = Math.abs(dx * cos - dz * sin);
          const along = Math.abs(dx * sin + dz * cos);
          if (side > CAR_HALF.width + radius || along > CAR_HALF.length + radius) continue;
          weight += this.launch(item, dx, dz, velocity);
        }
      }
    }
    return weight;
  }

  update(dt: number): void {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const object = this.flying[i]!;
      const { item, position, velocity, rotation } = object;
      object.time += dt;
      velocity.y -= 14 * dt;
      position.addScaledVector(velocity, dt);
      if (position.y < 0.15) {
        position.y = 0.15;
        velocity.y = Math.abs(velocity.y) * 0.3;
        const drag = Math.exp(-4 * dt);
        velocity.x *= drag;
        velocity.z *= drag;
        object.spin *= drag;
        // Settle lying on its side.
        rotation.slerp(this.turn.setFromAxisAngle(object.axis, Math.PI / 2), 1 - Math.exp(-6 * dt));
      } else {
        rotation.premultiply(this.turn.setFromAxisAngle(object.axis, object.spin * dt));
      }
      this.matrix.compose(position, rotation, this.one);
      this.show(item, this.matrix);
      if (object.time > FALL_TIME) this.flying.splice(i, 1);
    }
  }

  /** Puts everything back in its place. */
  restore(): void {
    this.flying.length = 0;
    for (const items of this.cells.values()) {
      for (const item of items) {
        if (!item.down) continue;
        item.down = false;
        this.show(item, item.matrix);
      }
    }
  }

  private launch(item: Item, dx: number, dz: number, velocity: THREE.Vector3Like): number {
    const { weight } = this.kinds[item.kind]!;
    const push = 1.1 / Math.sqrt(weight);
    const away = Math.hypot(dx, dz) || 1;
    const speed = Math.hypot(velocity.x, velocity.z);
    const flight = new THREE.Vector3(
      velocity.x * push + (dx / away) * speed * 0.15,
      Math.min(speed * 0.22 * push, 6),
      velocity.z * push + (dz / away) * speed * 0.15,
    );
    item.down = true;
    this.flying.push({
      item,
      time: 0,
      position: new THREE.Vector3(item.x, 0.16, item.z),
      velocity: flight,
      rotation: new THREE.Quaternion().setFromRotationMatrix(item.matrix),
      axis: new THREE.Vector3(flight.z, 0, -flight.x).normalize(),
      spin: Math.min(speed * 0.4, 9) * push,
    });
    return weight;
  }

  private show(item: Item, matrix: THREE.Matrix4): void {
    for (const mesh of item.meshes) {
      mesh.setMatrixAt(item.index, matrix);
      mesh.instanceMatrix.addUpdateRange(item.index * 16, 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
