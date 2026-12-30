import { MathUtils, PerspectiveCamera, Vector3, type Quaternion } from 'three';

const DISTANCE = 6.2;
const HEIGHT = 2.3;
const LOOK_AHEAD = 3;
const LOOK_HEIGHT = 0.7;
/** How quickly the camera swings behind the car, in 1/s. Lower = lazier. */
const TURN_RESPONSE = 5;

/** Follows behind the car, a little late in the turns so you can see it rotate. */
export class ChaseCamera {
  readonly camera = new PerspectiveCamera(62, 1, 0.1, 600);
  private yaw: number | null = null;
  private readonly forward = new Vector3();

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Jumps straight behind the car on the next update. */
  snap(): void {
    this.yaw = null;
  }

  update(carPosition: Vector3, carRotation: Quaternion, dt: number): void {
    this.forward.set(0, 0, -1).applyQuaternion(carRotation);
    const carYaw = Math.atan2(-this.forward.x, -this.forward.z);
    if (this.yaw === null) this.yaw = carYaw;
    // Turn the short way round when the angle wraps from 180 to -180 degrees.
    const difference = MathUtils.euclideanModulo(carYaw - this.yaw + Math.PI, 2 * Math.PI) - Math.PI;
    this.yaw += difference * (1 - Math.exp(-TURN_RESPONSE * dt));

    const backX = Math.sin(this.yaw);
    const backZ = Math.cos(this.yaw);
    this.camera.position.set(
      carPosition.x + backX * DISTANCE,
      carPosition.y + HEIGHT,
      carPosition.z + backZ * DISTANCE,
    );
    this.camera.lookAt(
      carPosition.x - backX * LOOK_AHEAD,
      carPosition.y + LOOK_HEIGHT,
      carPosition.z - backZ * LOOK_AHEAD,
    );
  }
}
