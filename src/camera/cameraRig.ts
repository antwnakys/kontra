import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ChaseCamera, type ChaseTarget } from './chaseCamera';

export type CameraMode = 'chase' | 'cockpit' | 'photo';
const MODES: CameraMode[] = ['chase', 'cockpit', 'photo'];

/** Eye positions inside the car: driver, co-driver, rear left, rear right. */
export const SEAT_EYES = [
  new Vector3(-0.3, 0.2, 0.02), new Vector3(0.3, 0.2, 0.02),
  new Vector3(-0.3, 0.2, 0.86), new Vector3(0.3, 0.2, 0.86),
];

/** One camera with three ways to look: from behind, from a seat, and freely around the car. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(62, 1, 0.1, 3000);
  mode: CameraMode = 'chase';
  /** Which seat the cockpit view uses. */
  seat = 0;
  private readonly chase = new ChaseCamera(this.camera);
  private readonly orbit: OrbitControls;
  private readonly look = { yaw: 0, pitch: 0, dragging: false };
  private readonly lastPosition = new Vector3();
  private readonly eye = new Vector3();
  private readonly turn = new Quaternion();
  private readonly angles = new Euler();

  /** `clearShare` tells how much of the line between two points is free of walls, 0..1. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly clearShare: (from: Vector3, to: Vector3) => number,
  ) {
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enabled = false;
    this.orbit.enableDamping = true;
    this.orbit.enablePan = false;
    this.orbit.minDistance = 1.6;
    this.orbit.maxDistance = 14;
    this.orbit.maxPolarAngle = Math.PI * 0.53;

    canvas.addEventListener('pointerdown', (event) => {
      if (this.mode !== 'cockpit') return;
      this.look.dragging = true;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!this.look.dragging) return;
      this.look.yaw = MathUtils.clamp(this.look.yaw - event.movementX * 0.005, -2.6, 2.6);
      this.look.pitch = MathUtils.clamp(this.look.pitch - event.movementY * 0.005, -1, 1);
    });
    const stop = () => (this.look.dragging = false);
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
  }

  next(target: ChaseTarget): CameraMode {
    this.setMode(MODES[(MODES.indexOf(this.mode) + 1) % MODES.length]!, target);
    return this.mode;
  }

  setMode(mode: CameraMode, { position, rotation }: Pick<ChaseTarget, 'position' | 'rotation'>): void {
    this.mode = mode;
    this.look.yaw = this.look.pitch = 0;
    this.camera.near = mode === 'cockpit' ? 0.04 : 0.1;
    this.camera.up.set(0, 1, 0);
    this.orbit.enabled = mode === 'photo';
    this.canvas.style.cursor = mode === 'chase' ? '' : 'grab';
    if (mode === 'photo') {
      this.camera.position.set(-3.4, 1.1, -4.6).applyQuaternion(rotation).add(position);
      this.orbit.target.copy(position);
      this.lastPosition.copy(position);
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
    }
    this.snap();
  }

  /** Where the player looks inside the car, for the heads that friends see. */
  get lookAngles(): [yaw: number, pitch: number] {
    return this.mode === 'cockpit' ? [this.look.yaw, this.look.pitch] : [0, 0];
  }

  /** Slowly circles the car, for the menu. */
  set showcase(on: boolean) {
    this.orbit.autoRotate = on;
    this.orbit.autoRotateSpeed = 0.9;
  }

  snap(): void {
    this.chase.snap();
  }

  update(target: ChaseTarget, dt: number): void {
    const { position, rotation } = target;
    if (this.mode === 'chase') {
      this.chase.update(target, dt);
      this.stayOutOfWalls(position);
    } else if (this.mode === 'photo') {
      // Travel with the car while the player looks around it.
      this.camera.position.add(position).sub(this.lastPosition);
      this.lastPosition.copy(position);
      this.orbit.target.copy(position).y -= 0.1;
      this.orbit.update(dt);
      this.camera.position.y = Math.max(this.camera.position.y, position.y - 0.55);
      this.stayOutOfWalls(position);
    } else {
      // The driver's view returns to the road; passengers may keep looking around.
      if (this.seat === 0 && !this.look.dragging) {
        this.look.yaw = MathUtils.damp(this.look.yaw, 0, 3, dt);
        this.look.pitch = MathUtils.damp(this.look.pitch, 0, 3, dt);
      }
      this.camera.position.copy(SEAT_EYES[this.seat]!).applyQuaternion(rotation).add(position);
      this.angles.set(this.look.pitch - 0.05, this.look.yaw, 0, 'YXZ');
      this.camera.quaternion.copy(rotation).multiply(this.turn.setFromEuler(this.angles));
      const fast = Math.min(target.speed / 55, 1);
      this.camera.fov = 74 + fast * fast * 10 + (target.nitro ? 4 : 0);
      this.camera.updateProjectionMatrix();
    }
  }

  /** Comes closer instead of looking through a wall. */
  private stayOutOfWalls(car: Vector3): void {
    this.eye.copy(car).y += 0.7;
    const share = this.clearShare(this.eye, this.camera.position);
    if (share < 1) this.camera.position.lerpVectors(this.eye, this.camera.position, Math.max(share - 0.06, 0.15));
  }
}
