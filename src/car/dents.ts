import * as THREE from 'three';

const RADIUS = 1.25;
const MAX_DEPTH = 0.16;
/** No point of the body may end up further than this from where it was. */
const MAX_TOTAL = 0.3;
/** The box that impacts are projected onto. */
const HALF = { x: 0.9, y: 0.25, z: 2 };

interface Panel {
  mesh: THREE.Mesh;
  toCar: THREE.Matrix4;
  fromCar: THREE.Matrix4;
  original: THREE.BufferAttribute;
}

/** Bends the bodywork where the car was hit, by moving the points of its surface. */
export class Dents {
  private panels: Panel[] | null = null;
  private readonly point = new THREE.Vector3();
  private readonly centre = new THREE.Vector3();
  private readonly push = new THREE.Vector3();
  private readonly home = new THREE.Vector3();
  private readonly moved = new THREE.Vector3();

  constructor(private readonly car: THREE.Object3D, private readonly parts: THREE.Object3D[]) {}

  /** `direction` points from the obstacle into the car, in the car's own space. */
  add(direction: THREE.Vector3, strength: number): void {
    this.panels ??= this.collectPanels();
    const { point, centre, push, home, moved } = this;
    const depth = Math.min(strength * 0.011, MAX_DEPTH);
    push.copy(direction).setY(direction.y * 0.3).normalize();
    const reach = Math.min(
      HALF.x / Math.max(Math.abs(push.x), 0.01), HALF.z / Math.max(Math.abs(push.z), 0.01),
    );
    centre.copy(push).multiplyScalar(-reach).setY(-0.1);
    for (const { mesh, toCar, fromCar, original } of this.panels) {
      const positions = mesh.geometry.getAttribute('position');
      let changed = false;
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(toCar);
        const away = point.distanceTo(centre);
        if (away > RADIUS) continue;
        // Uneven, so it looks like crumpled metal and not like a soft pillow.
        const crumple = 0.8 + 0.2 * Math.sin(point.x * 9 + 1) * Math.sin(point.y * 11 + point.z * 7);
        const falloff = (1 - (away / RADIUS) ** 2) ** 2;
        point.addScaledVector(push, depth * falloff * crumple);
        home.fromBufferAttribute(original, i).applyMatrix4(toCar);
        moved.copy(point).sub(home).clampLength(0, MAX_TOTAL);
        point.copy(home).add(moved).applyMatrix4(fromCar);
        positions.setXYZ(i, point.x, point.y, point.z);
        changed = true;
      }
      if (changed) positions.needsUpdate = true;
    }
  }

  repair(): void {
    for (const { mesh, original } of this.panels ?? []) {
      const positions = mesh.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        positions.setXYZ(i, original.getX(i), original.getY(i), original.getZ(i));
      }
      positions.needsUpdate = true;
    }
  }

  private collectPanels(): Panel[] {
    this.car.updateMatrixWorld(true);
    const toLocal = this.car.matrixWorld.clone().invert();
    const panels: Panel[] = [];
    for (const part of this.parts) {
      part.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const toCar = toLocal.clone().multiply(object.matrixWorld);
        const source = object.geometry.getAttribute('position');
        // Plain numbers instead of the compressed ones from the file.
        const plain = new THREE.BufferAttribute(new Float32Array(source.count * 3), 3);
        for (let i = 0; i < source.count; i++) plain.setXYZ(i, source.getX(i), source.getY(i), source.getZ(i));
        object.geometry.setAttribute('position', plain);
        panels.push({ mesh: object, toCar, fromCar: toCar.clone().invert(), original: plain.clone() });
      });
    }
    return panels;
  }
}
