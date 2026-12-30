import { MathUtils } from 'three';
import { createCarFrame, type CarFrame } from '../play/carFrame';
import { angleBetween, type AiPose } from '../traffic/aiCar';
import { decodeAi, decodeCar, type Messages } from './protocol';

/** We show the past by this much (seconds), so there is always a next state to move towards. */
const DELAY = 0.13;
const KEEP = 30;
/** Without news for this long the driver counts as away. */
const SILENT_AFTER = 2.5;

interface Snapshot {
  time: number;
  car: CarFrame;
  ai: AiPose[];
}

/** The passenger's side: turns 20 states per second into smooth movement. */
export class RemoteCar {
  readonly frame = createCarFrame();
  ai: AiPose[] = [];
  private snapshots: Snapshot[] = [];
  /** Driver's clock minus our clock; the fastest message gives the best guess. */
  private clockOffset: number | null = null;
  private lastNews = -Infinity;

  receive({ time, car, ai }: Messages['state'], now: number): void {
    const last = this.snapshots.at(-1);
    // Messages can overtake each other. A big step back means a new driver.
    if (last && time <= last.time && time > last.time - 3) return;
    if (last && time <= last.time) this.clear();
    this.snapshots.push({ time, car: decodeCar(car), ai: decodeAi(ai) });
    if (this.snapshots.length > KEEP) this.snapshots.shift();
    const offset = time - now;
    this.clockOffset = this.clockOffset === null ? offset : Math.max(this.clockOffset - 0.0005, offset);
    this.lastNews = now;
  }

  /** False until the first state has arrived. */
  get hasNews(): boolean {
    return this.lastNews > -Infinity;
  }

  isSilent(now: number): boolean {
    return now - this.lastNews > SILENT_AFTER;
  }

  clear(): void {
    this.snapshots = [];
    this.clockOffset = null;
  }

  update(now: number): void {
    if (this.snapshots.length === 0 || this.clockOffset === null) return;
    const time = now + this.clockOffset - DELAY;
    let next = this.snapshots.findIndex((snapshot) => snapshot.time > time);
    if (next === -1) next = this.snapshots.length - 1;
    const b = this.snapshots[next]!;
    const a = this.snapshots[Math.max(0, next - 1)]!;
    const t = a === b ? 1 : MathUtils.clamp((time - a.time) / (b.time - a.time), 0, 1);

    const { frame } = this;
    // A jump of many metres is a respawn, not a movement.
    const jumped = a.car.position.distanceTo(b.car.position) > 12;
    const share = jumped ? 1 : t;
    const { position, rotation, velocity } = frame;
    Object.assign(frame, b.car, { position, rotation, velocity });
    position.lerpVectors(a.car.position, b.car.position, share);
    rotation.slerpQuaternions(a.car.rotation, b.car.rotation, share);
    velocity.lerpVectors(a.car.velocity, b.car.velocity, share);
    for (const key of ['speed', 'forwardSpeed', 'slipAngle', 'steerAngle', 'throttle', 'skid', 'nitroLevel'] as const) {
      frame[key] = MathUtils.lerp(a.car[key], b.car[key], share);
    }
    frame.suspension = b.car.suspension.map((length, i) => MathUtils.lerp(a.car.suspension[i]!, length, share));

    this.ai = b.ai.map((pose) => {
      const before = a.ai.find(({ id }) => id === pose.id);
      if (!before || Math.hypot(before.x - pose.x, before.z - pose.z) > 12) return pose;
      return {
        ...pose,
        x: MathUtils.lerp(before.x, pose.x, t),
        z: MathUtils.lerp(before.z, pose.z, t),
        heading: before.heading + angleBetween(before.heading, pose.heading) * t,
      };
    });
  }
}
