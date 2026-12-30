import * as THREE from 'three';

const MAX_PIECES = 900;
const MIN_LENGTH = 0.25;
/** A longer jump means the car was reset, so the line must break. */
const MAX_LENGTH = 3;
const HALF_WIDTH = 0.16;
/** Just above every painted line on the road. */
const HEIGHT = 0.045;

interface Trail {
  centre: THREE.Vector3;
  left: THREE.Vector3;
  right: THREE.Vector3;
  opacity: number;
}

/** Dark strips on the road in one mesh. When it is full, the oldest are replaced. */
export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private readonly positions = new THREE.BufferAttribute(new Float32Array(MAX_PIECES * 12), 3);
  private readonly colors = new THREE.BufferAttribute(new Float32Array(MAX_PIECES * 16), 4);
  private readonly trails = new Map<number, Trail>();
  private readonly side = new THREE.Vector3();
  private next = 0;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.positions.setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', this.colors.setUsage(THREE.DynamicDrawUsage));
    geometry.setIndex(
      Array.from({ length: MAX_PIECES }, (_, i) => [0, 1, 2, 1, 3, 2].map((k) => i * 4 + k)).flat(),
    );
    const material = new THREE.MeshBasicMaterial({
      color: 0x050506, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
  }

  /** Continues the line of one tyre. An amount of 0 ends it. */
  draw(tyre: number, at: THREE.Vector3, amount: number): void {
    if (amount < 0.2) {
      this.trails.delete(tyre);
      return;
    }
    const last = this.trails.get(tyre);
    const length = last ? last.centre.distanceTo(at) : Infinity;
    if (length < MIN_LENGTH) return;

    if (last) this.side.set(at.z - last.centre.z, 0, last.centre.x - at.x).normalize();
    const trail: Trail = {
      centre: at.clone(),
      left: at.clone().addScaledVector(this.side, -HALF_WIDTH).setY(at.y + HEIGHT),
      right: at.clone().addScaledVector(this.side, HALF_WIDTH).setY(at.y + HEIGHT),
      opacity: Math.min(amount, 1) * 0.6,
    };
    if (last && length < MAX_LENGTH) this.addPiece(last, trail);
    this.trails.set(tyre, trail);
  }

  private addPiece(from: Trail, to: Trail): void {
    const first = this.next * 4;
    this.next = (this.next + 1) % MAX_PIECES;
    [from.left, from.right, to.left, to.right].forEach((corner, k) => {
      this.positions.setXYZ(first + k, corner.x, corner.y, corner.z);
      this.colors.setXYZW(first + k, 1, 1, 1, k < 2 ? from.opacity : to.opacity);
    });
    // Send only the changed piece to the graphics card.
    this.positions.addUpdateRange(first * 3, 12);
    this.colors.addUpdateRange(first * 4, 16);
    this.positions.needsUpdate = this.colors.needsUpdate = true;
  }
}
