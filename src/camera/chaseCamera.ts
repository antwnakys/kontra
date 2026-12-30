import { MathUtils, PerspectiveCamera, Vector3, type Quaternion } from 'three';

const DISTANCE = 5.9;
const HEIGHT = 2.3;
const LOOK_AHEAD = 3;
const LOOK_HEIGHT = 0.7;
/** How quickly the camera swings behind the car, in 1/s. Lower = lazier. */
const TURN_RESPONSE = 5.5;
/** 0 = look where the car points, 1 = look where it is going. */
const SLIDE_SHARE = 0.5;

const BASE_FOV = 62;
const SPEED_FOV = 13;
const NITRO_FOV = 9;
/** Speed for the full effect, in m/s. */
const FAST = 55;

export interface ChaseTarget {
  position: Vector3;
  rotation: Quaternion;
  slipAngle: number;
  speed: number;
  nitro: boolean;
}

/** Follows behind the car, a little late, and swings out so you see it slide. */
export class ChaseCamera {
  readonly camera = new PerspectiveCamera(BASE_FOV, 1, 0.1, 600);
  private yaw: number | null = null;
  private slide = 0;
  private boost = 0;
  private time = 0;
  private readonly forward = new Vector3();
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Jumps straight behind the car on the next update. */
  snap(): void {
    this.yaw = null;
    this.slide = this.boost = 0;
  }

  update({ position, rotation, slipAngle, speed, nitro }: ChaseTarget, dt: number): void {
    this.forward.set(0, 0, -1).applyQuaternion(rotation);
    // While rolling backwards the slip angle is near 180 degrees; ignore it there.
    const slide = Math.abs(slipAngle) < 1.7 ? slipAngle * SLIDE_SHARE : 0;
    this.slide = MathUtils.damp(this.slide, slide, 6, dt);
    const wantedYaw = Math.atan2(-this.forward.x, -this.forward.z) - this.slide;
    if (this.yaw === null) this.yaw = wantedYaw;
    // Turn the short way round when the angle wraps from 180 to -180 degrees.
    const difference =
      MathUtils.euclideanModulo(wantedYaw - this.yaw + Math.PI, 2 * Math.PI) - Math.PI;
    this.yaw += difference * (1 - Math.exp(-TURN_RESPONSE * dt));

    const calm = this.calm.matches;
    const fast = Math.min(speed / FAST, 1);
    this.boost = MathUtils.damp(this.boost, nitro ? 1 : 0, nitro ? 7 : 3, dt);
    this.camera.fov = BASE_FOV + (calm ? 0 : fast * fast * SPEED_FOV + this.boost * NITRO_FOV);
    this.camera.updateProjectionMatrix();

    this.time += dt;
    const shake = calm ? 0 : 0.012 * fast ** 3 + 0.014 * this.boost + 0.008 * Math.abs(this.slide) * fast;
    const shakeX = Math.sin(this.time * 47) * Math.sin(this.time * 31) * shake;
    const shakeY = Math.sin(this.time * 53) * Math.cos(this.time * 37) * shake;

    const backX = Math.sin(this.yaw);
    const backZ = Math.cos(this.yaw);
    const distance = DISTANCE + this.boost * 0.5;
    this.camera.position.set(
      position.x + backX * distance + backZ * shakeX,
      position.y + HEIGHT + shakeY,
      position.z + backZ * distance - backX * shakeX,
    );
    this.camera.lookAt(
      position.x - backX * LOOK_AHEAD,
      position.y + LOOK_HEIGHT,
      position.z - backZ * LOOK_AHEAD,
    );
  }
}
