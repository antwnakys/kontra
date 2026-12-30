import RAPIER from '@dimforge/rapier3d-compat';
import { MathUtils } from 'three';

export const AI_KINDS = ['sedan', 'hatch', 'taxi', 'van', 'police'] as const;
export type AiKind = (typeof AI_KINDS)[number];

/** What is needed to draw a car, and to send it to other players. */
export interface AiPose {
  id: number;
  kind: AiKind;
  color: number;
  x: number;
  z: number;
  heading: number;
  braking: boolean;
  /** Police only: lights and siren on. */
  siren: boolean;
}

const HALF = { x: 0.86, y: 0.55, z: 2.05 };
const HEIGHT = 0.75;
/** A knock that changes the speed by more than this makes the driver lose control. */
const SPIN_THRESHOLD = 3.5;
const SPIN_TIME = 2.6;

let nextId = 1;

/**
 * A simple car for traffic and police: a box that slides over flat ground.
 * It steers itself, but collisions are real, so it can be pushed and spun.
 */
export class AiCar {
  readonly pose: AiPose;
  /** Speed along the nose, m/s. */
  speed = 0;
  vx = 0;
  vz = 0;
  /** Seconds until the driver has the car under control again. */
  spinning = 0;
  /** Set for one step after a hard hit. */
  wasHit = false;
  private readonly body: RAPIER.RigidBody;
  private expectedX = 0;
  private expectedZ = 0;

  constructor(private readonly world: RAPIER.World, kind: AiKind, color: number, x: number, z: number, heading: number, mass = 1300) {
    this.pose = { id: nextId++, kind, color, x, z, heading, braking: false, siren: false };
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, HEIGHT, z)
        .setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) })
        .enabledTranslations(true, false, true)
        .enabledRotations(false, true, false)
        .setCcdEnabled(true),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(HALF.x, HALF.y, HALF.z).setMass(mass).setFriction(0.3).setRestitution(0.2), this.body,
    );
  }

  /** Reads the result of the last physics step. */
  sense(): void {
    const { x, z } = this.body.translation();
    const rotation = this.body.rotation();
    const velocity = this.body.linvel();
    const { pose } = this;
    pose.x = x;
    pose.z = z;
    pose.heading = 2 * Math.atan2(rotation.y, rotation.w);
    this.wasHit = Math.hypot(velocity.x - this.expectedX, velocity.z - this.expectedZ) > SPIN_THRESHOLD;
    if (this.wasHit) this.spinning = SPIN_TIME;
    this.vx = velocity.x;
    this.vz = velocity.z;
    this.speed = -velocity.x * Math.sin(pose.heading) - velocity.z * Math.cos(pose.heading);
  }

  /** Steers towards a point at the wanted speed. Call before every physics step. */
  drive(targetX: number, targetZ: number, wantedSpeed: number, power: number, dt: number): void {
    const { pose } = this;
    if (this.spinning > 0) {
      this.spinning -= dt;
      this.slide(dt);
      return;
    }
    const wanted = Math.atan2(pose.x - targetX, pose.z - targetZ);
    const turn = angleBetween(pose.heading, wanted);
    // Slow down for corners.
    const speedLimit = wantedSpeed * Math.max(0.3, 1 - Math.abs(turn) * 0.8);
    const change = MathUtils.clamp(speedLimit - this.speed, -14 * dt, power * dt);
    pose.braking = speedLimit < this.speed - 0.8;
    const speed = this.speed + change;

    // Like a real car it cannot turn while standing still.
    const grip = Math.min(Math.abs(speed) / 5, 1);
    const yawRate = MathUtils.clamp(turn * 4, -2.4, 2.4) * grip;
    this.body.setAngvel({ x: 0, y: yawRate, z: 0 }, true);

    const sideSpeed = (this.vx * Math.cos(pose.heading) - this.vz * Math.sin(pose.heading)) * Math.exp(-7 * dt);
    this.setVelocity(
      -Math.sin(pose.heading) * speed + Math.cos(pose.heading) * sideSpeed,
      -Math.cos(pose.heading) * speed - Math.sin(pose.heading) * sideSpeed,
    );
  }

  /** Backs away from a wall. */
  reverse(dt: number): void {
    const { heading } = this.pose;
    const speed = Math.max(this.speed - 12 * dt, -7);
    this.body.setAngvel({ x: 0, y: 0.9, z: 0 }, true);
    this.setVelocity(-Math.sin(heading) * speed, -Math.cos(heading) * speed);
  }

  moveTo(x: number, z: number, heading: number): void {
    this.body.setTranslation({ x, y: HEIGHT, z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.setVelocity(0, 0);
    this.spinning = this.speed = 0;
    Object.assign(this.pose, { x, z, heading });
  }

  remove(): void {
    this.world.removeRigidBody(this.body);
  }

  private slide(dt: number): void {
    const drag = Math.exp(-1.3 * dt);
    this.setVelocity(this.vx * drag, this.vz * drag);
    this.body.setAngvel({ x: 0, y: this.body.angvel().y * Math.exp(-1.6 * dt), z: 0 }, true);
  }

  private setVelocity(x: number, z: number): void {
    this.expectedX = x;
    this.expectedZ = z;
    this.body.setLinvel({ x, y: 0, z }, true);
  }
}

/** Shortest turn from one heading to another, -PI..PI. */
export function angleBetween(from: number, to: number): number {
  return MathUtils.euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;
}
