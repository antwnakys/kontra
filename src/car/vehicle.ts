import RAPIER from '@dimforge/rapier3d-compat';
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { DriverControls } from '../input/controls';
import type { CarConfig } from './config';

/** Below this speed the brake pedal switches to reverse. */
export const REVERSE_THRESHOLD = 0.6;

export interface WheelState {
  /** Position of the wheel's suspension mount in the car's own space. */
  readonly mount: Vector3;
  readonly isFront: boolean;
  /** Current distance from the mount to the wheel centre. */
  suspensionLength: number;
  grounded: boolean;
  /** Rolling rotation in radians, only for the visuals. */
  spin: number;
}

export interface SpawnPoint {
  position: { x: number; y: number; z: number };
  /** Rotation around the vertical axis. 0 faces -Z. */
  heading: number;
}

/**
 * Car physics: one rigid box held up by four springs.
 *
 * Every step, each wheel casts a ray to the ground. The ray's length gives the
 * spring force, and the wheel's velocity gives the tyre force (engine/brakes
 * along the wheel, grip across it). Local axes: -Z forward, +X right, +Y up.
 */
export class Vehicle {
  readonly body: RAPIER.RigidBody;
  readonly wheels: WheelState[];
  /** Current front wheel angle in radians; positive = right. */
  steerAngle = 0;
  /** Signed speed along the car's nose, in m/s. */
  forwardSpeed = 0;

  // The last two physics poses. Rendering blends between them.
  private readonly previousPosition = new Vector3();
  private readonly previousRotation = new Quaternion();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();

  // Scratch vectors, reused so that a step does not create garbage.
  private readonly up = new Vector3();
  private readonly forward = new Vector3();
  private readonly centerOfMass = new Vector3();
  private readonly linearVelocity = new Vector3();
  private readonly angularVelocity = new Vector3();
  private readonly mountWorld = new Vector3();
  private readonly contact = new Vector3();
  private readonly normal = new Vector3();
  private readonly pointVelocity = new Vector3();
  private readonly wheelForward = new Vector3();
  private readonly wheelSide = new Vector3();
  private readonly impulse = new Vector3();
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  constructor(
    private readonly world: RAPIER.World,
    readonly config: CarConfig,
    private readonly spawn: SpawnPoint,
  ) {
    const { mass, halfExtents: half } = config;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setAngularDamping(config.angularDamping)
        .setCanSleep(false)
        .setCcdEnabled(true),
    );
    // Resistance to rotation of a solid box around each axis.
    const inertia = (a: number, b: number) => (mass / 3) * (a * a + b * b);
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
        .setMassProperties(
          mass,
          { x: 0, y: config.centerOfMassY, z: 0 },
          { x: inertia(half.y, half.z), y: inertia(half.x, half.z), z: inertia(half.x, half.y) },
          { x: 0, y: 0, z: 0, w: 1 },
        )
        // Low friction lets the car slide along walls instead of sticking to them.
        .setFriction(0.2)
        .setRestitution(0.15),
      this.body,
    );

    this.wheels = [
      this.createWheel(-1, -1),
      this.createWheel(1, -1),
      this.createWheel(-1, 1),
      this.createWheel(1, 1),
    ];
    this.placeAt(spawn);
  }

  /** Puts the car back at its starting point, stopped and upright. */
  reset(): void {
    this.placeAt(this.spawn);
  }

  /** Applies all wheel forces. Call right before every physics step. */
  applyForces(controls: DriverControls, dt: number): void {
    const { body, config } = this;
    this.position.copy(body.translation());
    this.rotation.copy(body.rotation());
    this.linearVelocity.copy(body.linvel());
    this.angularVelocity.copy(body.angvel());
    this.centerOfMass.copy(body.worldCom());
    this.up.set(0, 1, 0).applyQuaternion(this.rotation);
    this.forward.set(0, 0, -1).applyQuaternion(this.rotation);
    this.forwardSpeed = this.linearVelocity.dot(this.forward);

    this.updateSteering(controls.steer, dt);
    const { drive, brake } = this.pedalForces(controls);

    for (const wheel of this.wheels) {
      this.applyWheel(wheel, drive, brake, controls.handbrake, dt);
      wheel.spin += (this.forwardSpeed / config.wheelRadius) * dt;
    }
  }

  /** Remembers the new pose. Call right after every physics step. */
  capturePose(): void {
    this.previousPosition.copy(this.position);
    this.previousRotation.copy(this.rotation);
    this.position.copy(this.body.translation());
    this.rotation.copy(this.body.rotation());
  }

  /** Smooth pose for rendering; alpha is the value returned by Simulation.advance. */
  interpolatePose(alpha: number, position: Vector3, rotation: Quaternion): void {
    position.lerpVectors(this.previousPosition, this.position, alpha);
    rotation.slerpQuaternions(this.previousRotation, this.rotation, alpha);
  }

  private createWheel(side: -1 | 1, end: -1 | 1): WheelState {
    const { wheelX, axleZ, suspensionTopY, suspensionRest } = this.config;
    return {
      mount: new Vector3(side * wheelX, suspensionTopY, end * axleZ),
      isFront: end === -1,
      suspensionLength: suspensionRest,
      grounded: false,
      spin: 0,
    };
  }

  private placeAt({ position, heading }: SpawnPoint): void {
    this.position.copy(position);
    this.rotation.setFromAxisAngle(new Vector3(0, 1, 0), heading);
    this.previousPosition.copy(this.position);
    this.previousRotation.copy(this.rotation);
    this.body.setTranslation(this.position, true);
    this.body.setRotation(this.rotation, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steerAngle = 0;
    this.forwardSpeed = 0;
  }

  private updateSteering(steer: number, dt: number): void {
    const { steerAngleLow, steerAngleHigh, steerHighSpeed, steerResponse } = this.config;
    // Full lock at 150 km/h would spin the car, so the range narrows with speed.
    const t = Math.min(Math.abs(this.forwardSpeed) / steerHighSpeed, 1);
    const target = steer * MathUtils.lerp(steerAngleLow, steerAngleHigh, Math.sqrt(t));
    this.steerAngle = MathUtils.damp(this.steerAngle, target, steerResponse, dt);
  }

  /** Turns pedals into total forces for the whole car. */
  private pedalForces({ throttle, brake }: DriverControls): { drive: number; brake: number } {
    const { config, forwardSpeed: speed } = this;
    // Pulls hard at low speed and fades to nothing at the top speed.
    const pull = (limit: number) =>
      config.engineForce * Math.max(0, 1 - (Math.abs(speed) / limit) ** 2);

    if (throttle > 0 && brake === 0) {
      if (speed < -REVERSE_THRESHOLD) return { drive: 0, brake: config.brakeForce * throttle };
      return { drive: pull(config.topSpeed) * throttle, brake: 0 };
    }
    if (brake > 0) {
      const canReverse = throttle === 0 && speed <= REVERSE_THRESHOLD;
      if (!canReverse) return { drive: 0, brake: config.brakeForce * brake };
      return { drive: -pull(config.reverseTopSpeed) * brake, brake: 0 };
    }
    return { drive: 0, brake: config.coastForce };
  }

  private applyWheel(
    wheel: WheelState,
    drive: number,
    brake: number,
    handbrake: boolean,
    dt: number,
  ): void {
    const { body, config } = this;
    this.mountWorld.copy(wheel.mount).applyQuaternion(this.rotation).add(this.position);
    const rayLength = config.suspensionRest + config.wheelRadius;
    this.ray.origin = this.mountWorld;
    this.ray.dir = { x: -this.up.x, y: -this.up.y, z: -this.up.z };
    const hit = this.world.castRayAndGetNormal(
      this.ray, rayLength, true, undefined, undefined, undefined, body,
    );

    wheel.grounded = hit !== null;
    if (!hit) {
      wheel.suspensionLength = config.suspensionRest;
      return;
    }
    wheel.suspensionLength = Math.max(0, hit.timeOfImpact - config.wheelRadius);
    this.normal.copy(hit.normal);
    this.contact.copy(this.mountWorld).addScaledVector(this.up, -hit.timeOfImpact);

    // Velocity of the car at the point where this wheel touches the ground.
    this.pointVelocity
      .copy(this.contact)
      .sub(this.centerOfMass)
      .cross(this.angularVelocity)
      .negate()
      .add(this.linearVelocity);

    // Spring pushes the car up, damper stops it from bouncing.
    const compression = config.suspensionRest - wheel.suspensionLength;
    const load = Math.max(
      0,
      compression * config.suspensionStiffness -
        this.pointVelocity.dot(this.up) * config.suspensionDamping,
    );
    this.impulse.copy(this.normal).multiplyScalar(load * dt);
    body.applyImpulseAtPoint(this.impulse, this.contact, true);

    // Directions along and across the wheel, flat on the ground.
    this.wheelForward.copy(this.forward);
    if (wheel.isFront) this.wheelForward.applyAxisAngle(this.up, -this.steerAngle);
    this.wheelForward.projectOnPlane(this.normal).normalize();
    this.wheelSide.crossVectors(this.wheelForward, this.normal);

    const alongSpeed = this.pointVelocity.dot(this.wheelForward);
    const sideSpeed = this.pointVelocity.dot(this.wheelSide);
    const wheelMass = config.mass / 4;
    const rearHandbrake = handbrake && !wheel.isFront;

    // Brakes may stop the wheel but never push it backwards.
    const braking = brake / 4 + (rearHandbrake ? config.handbrakeForce / 2 : 0);
    const stopForce = (Math.abs(alongSpeed) * wheelMass) / dt;
    let along = drive / 4 - Math.sign(alongSpeed) * Math.min(braking, stopForce);
    let across = -sideSpeed * wheelMass * config.gripResponse;

    // A tyre has a limited total grip, shared by both directions.
    const grip =
      (wheel.isFront ? config.gripFront : config.gripRear) *
      (rearHandbrake ? config.handbrakeGrip : 1);
    const wanted = Math.hypot(along, across);
    const scale = wanted > 0 ? Math.min(1, (grip * load) / wanted) : 0;
    along *= scale;
    across *= scale;

    // Raising the point where tyre forces act reduces body roll and flipping.
    const height = this.up.dot(this.centerOfMass) - this.up.dot(this.contact);
    this.contact.addScaledVector(this.up, height * (1 - config.rollInfluence));
    this.impulse
      .copy(this.wheelForward)
      .multiplyScalar(along * dt)
      .addScaledVector(this.wheelSide, across * dt);
    body.applyImpulseAtPoint(this.impulse, this.contact, true);
  }
}
