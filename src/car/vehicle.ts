import RAPIER from '@dimforge/rapier3d-compat';
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { DriverControls } from '../input/controls';
import type { CarConfig } from './config';
import { DriftModel } from './drift';
import { NitroTank } from './nitro';

/** Below this speed the brake pedal switches to reverse. */
export const REVERSE_THRESHOLD = 0.6;

/** The front wheels cannot turn further than this, helped or not. */
const MAX_STEER = 0.8;
/** Limits how hard the drift helpers may turn the car, in rad/s². */
const MAX_YAW_HELP = 14;
/** Even in a hard corner a tyre keeps this much of its grip for driving and braking. */
const MIN_DRIVE_GRIP = 0.5;
/** Sideways sliding speed at which a tyre smokes the most, in m/s. */
const FULL_SKID_SPEED = 7;

export interface WheelState {
  /** Position of the wheel's suspension mount in the car's own space. */
  readonly mount: Vector3;
  readonly isFront: boolean;
  /** Current distance from the mount to the wheel centre. */
  suspensionLength: number;
  grounded: boolean;
  /** Where the tyre touches the road, in world space. */
  readonly contact: Vector3;
  /** How hard the tyre is sliding, 0..1. Drives smoke, marks and sound. */
  skid: number;
  /** Rolling rotation in radians, only for the visuals. */
  spin: number;
}

export interface Impact {
  /** Sudden change of speed in m/s. */
  strength: number;
  /** From the obstacle into the car, in the car's own space. */
  direction: Vector3;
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
  /** Speed over the ground in any direction, in m/s. */
  speed = 0;
  /**
   * Angle between where the car points and where it moves, in radians.
   * Positive = the nose points left of the movement (a left-hand drift).
   */
  slipAngle = 0;
  /** Share of engine power that is left after damage. */
  power = 1;
  /** The hardest knock since the game last looked, or null. */
  private impact: Impact | null = null;
  private readonly expectedVelocity = new Vector3();
  readonly drift: DriftModel;
  readonly nitro: NitroTank;

  // The last two physics poses. Rendering blends between them.
  private readonly previousPosition = new Vector3();
  private readonly previousRotation = new Quaternion();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();

  private readonly collider: RAPIER.Collider;
  private previousSlip = 0;
  private yawInertia = 1;

  // Scratch vectors, reused so that a step does not create garbage.
  private readonly up = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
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
    spawn: SpawnPoint,
  ) {
    this.drift = new DriftModel(config);
    this.nitro = new NitroTank(config);
    const half = config.halfExtents;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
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
    this.applyConfig();
    this.placeAt(spawn);
  }

  /** Hands the physics engine the values it stores itself. Call after changing the config. */
  applyConfig(): void {
    const { config } = this;
    const { mass, halfExtents: half } = config;
    // Resistance to rotation of a solid box around each axis.
    const inertia = (a: number, b: number) => (mass / 3) * (a * a + b * b);
    this.yawInertia = inertia(half.x, half.z);
    this.collider.setMassProperties(
      mass,
      { x: 0, y: config.centerOfMassY, z: 0 },
      { x: inertia(half.y, half.z), y: this.yawInertia, z: inertia(half.x, half.y) },
      { x: 0, y: 0, z: 0, w: 1 },
    );
    // Without this the old mass would still be used for one more step.
    this.body.recomputeMassPropertiesFromColliders();
    this.body.setAngularDamping(config.angularDamping);
    for (const { mount, isFront } of this.wheels) {
      const x = isFront ? config.wheelXFront : config.wheelXRear;
      mount.set(Math.sign(mount.x) * x, config.suspensionTopY, isFront ? -config.axleZ : config.axleZ);
    }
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
    this.right.crossVectors(this.forward, this.up);
    this.forwardSpeed = this.linearVelocity.dot(this.forward);
    this.updateSlip();

    this.drift.update(controls, this.slipAngle, this.speed, dt);
    this.nitro.update(controls, this.slipAngle, this.speed, this.drift.isDrifting, dt);
    this.updateSteering(controls.steer, dt);
    const { drive, brake } = this.pedalForces(controls);

    for (const wheel of this.wheels) {
      this.applyWheel(wheel, drive, brake, controls.handbrake, dt);
      const locked = controls.handbrake && !wheel.isFront;
      if (!locked) wheel.spin += (this.forwardSpeed / config.wheelRadius) * dt;
    }
    this.applyDrag(dt);
    this.applyDriftHelp(controls, dt);
    this.previousSlip = this.slipAngle;
    this.expectedVelocity.copy(body.linvel());
  }

  /** Remembers the new pose. Call right after every physics step. */
  capturePose(): void {
    this.previousPosition.copy(this.position);
    this.previousRotation.copy(this.rotation);
    this.position.copy(this.body.translation());
    this.rotation.copy(this.body.rotation());

    // Only a collision changes the speed between our forces and the end of the step.
    const change = this.impulse.copy(this.body.linvel()).sub(this.expectedVelocity).setY(0);
    const strength = change.length();
    if (strength > 1 && strength > (this.impact?.strength ?? 0)) {
      const direction = change.clone().normalize().applyQuaternion(this.rotation.clone().invert());
      this.impact = { strength, direction };
    }
  }

  takeImpact(): Impact | null {
    const { impact } = this;
    this.impact = null;
    return impact;
  }

  get isAirborne(): boolean {
    return this.wheels.every((wheel) => !wheel.grounded);
  }

  /** Smooth pose for rendering; alpha is the value returned by Simulation.advance. */
  interpolatePose(alpha: number, position: Vector3, rotation: Quaternion): void {
    position.lerpVectors(this.previousPosition, this.position, alpha);
    rotation.slerpQuaternions(this.previousRotation, this.rotation, alpha);
  }

  private createWheel(side: -1 | 1, end: -1 | 1): WheelState {
    return {
      // Only the signs matter here; applyConfig fills in the distances.
      mount: new Vector3(side, 0, end),
      isFront: end === -1,
      suspensionLength: this.config.suspensionRest,
      grounded: false,
      contact: new Vector3(),
      skid: 0,
      spin: 0,
    };
  }

  /** Puts the car somewhere, stopped and upright. */
  placeAt({ position, heading }: SpawnPoint): void {
    this.position.copy(position);
    this.rotation.setFromAxisAngle(new Vector3(0, 1, 0), heading);
    this.previousPosition.copy(this.position);
    this.previousRotation.copy(this.rotation);
    this.body.setTranslation(this.position, true);
    this.body.setRotation(this.rotation, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steerAngle = 0;
    this.forwardSpeed = this.speed = this.slipAngle = this.previousSlip = 0;
    this.drift.reset();
    this.impact = null;
    this.expectedVelocity.set(0, 0, 0);
  }

  private updateSlip(): void {
    const side = this.linearVelocity.dot(this.right);
    this.speed = Math.hypot(side, this.forwardSpeed);
    // The angle is meaningless when almost standing still.
    this.slipAngle = Math.atan2(side, this.forwardSpeed) * MathUtils.smoothstep(this.speed, 1.5, 4);
  }

  private updateSteering(steer: number, dt: number): void {
    const { config, slipAngle } = this;
    // Full lock at 150 km/h would spin the car, so the range narrows with speed.
    const t = Math.min(Math.abs(this.forwardSpeed) / config.steerHighSpeed, 1);
    const normal = MathUtils.lerp(config.steerAngleLow, config.steerAngleHigh, Math.sqrt(t));
    // Sliding needs more steering than gripping does.
    const range = MathUtils.lerp(normal, Math.max(normal, config.steerAngleDrift), this.drift.amount);
    // Point the front wheels where the car is going, then add the player's steering.
    const sliding = this.forwardSpeed > 0 ? MathUtils.smoothstep(Math.abs(slipAngle), 0.05, 0.17) : 0;
    const assist = slipAngle * config.counterSteerAssist * sliding;
    const target = MathUtils.clamp(steer * range + assist, -MAX_STEER, MAX_STEER);
    this.steerAngle = MathUtils.damp(this.steerAngle, target, config.steerResponse, dt);
  }

  /** Turns pedals into total forces for the whole car. */
  private pedalForces({ throttle, brake, handbrake }: DriverControls): { drive: number; brake: number } {
    const { config, forwardSpeed: speed } = this;
    // Pulls hard at low speed and fades to nothing at the top speed.
    const pull = (limit: number) =>
      this.power * config.engineForce * Math.max(0, 1 - (Math.abs(speed) / limit) ** 2);

    // The clutch is in: no drive at all while the handbrake is held.
    if (handbrake) return { drive: 0, brake: brake > 0 ? config.brakeForce * brake : 0 };
    if ((throttle > 0 || this.nitro.active) && brake === 0) {
      if (speed < -REVERSE_THRESHOLD) return { drive: 0, brake: config.brakeForce };
      return { drive: pull(config.topSpeed) * throttle + this.nitro.force(speed), brake: 0 };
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
      wheel.skid = 0;
      return;
    }
    wheel.suspensionLength = Math.max(0, hit.timeOfImpact - config.wheelRadius);
    this.normal.copy(hit.normal);
    this.contact.copy(this.mountWorld).addScaledVector(this.up, -hit.timeOfImpact);
    wheel.contact.copy(this.contact);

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
    const driveShare = wheel.isFront ? config.driveFrontShare : 1 - config.driveFrontShare;
    const along =
      (drive * driveShare) / 2 - Math.sign(alongSpeed) * Math.min(braking, stopForce);
    const across = -sideSpeed * wheelMass * config.gripResponse;

    // A tyre has limited grip. Cornering takes its part first and the rest is
    // left for driving. A drifting rear tyre loses grip sideways only.
    const limit = (wheel.isFront ? config.gripFront : config.gripRear) * load;
    const sideLimit = limit * (wheel.isFront ? 1 : this.drift.rearGrip);
    const acrossForce = MathUtils.clamp(across, -sideLimit, sideLimit);
    const alongLimit = Math.max(MIN_DRIVE_GRIP * limit, Math.sqrt(limit ** 2 - acrossForce ** 2));
    const alongForce = MathUtils.clamp(along, -alongLimit, alongLimit);

    const locked = rearHandbrake ? MathUtils.smoothstep(this.speed, 1, 8) * 0.6 : 0;
    const sliding = MathUtils.smoothstep(Math.abs(sideSpeed), 1.5, FULL_SKID_SPEED);
    wheel.skid = Math.max(locked, sliding);

    // Raising the point where tyre forces act reduces body roll and flipping.
    const height = this.up.dot(this.centerOfMass) - this.up.dot(this.contact);
    this.contact.addScaledVector(this.up, height * (1 - config.rollInfluence));
    this.impulse
      .copy(this.wheelForward)
      .multiplyScalar(alongForce * dt)
      .addScaledVector(this.wheelSide, acrossForce * dt);
    body.applyImpulseAtPoint(this.impulse, this.contact, true);
  }

  /** Brings the car back to its normal top speed once the nitro is off. */
  private applyDrag(dt: number): void {
    const { config } = this;
    const tooFast = this.speed - (this.nitro.active ? config.nitroTopSpeed : config.topSpeed);
    if (tooFast <= 0) return;
    this.impulse
      .copy(this.linearVelocity)
      .multiplyScalar((-tooFast * config.overspeedDrag * dt) / this.speed);
    this.body.applyImpulse(this.impulse, true);
  }

  /**
   * The arcade part: turns the car around its own vertical axis so that the
   * drift angle follows the steering and never runs away into a spin. It only
   * rotates the car, so it can never add speed.
   */
  private applyDriftHelp({ steer, throttle }: DriverControls, dt: number): void {
    const { config, slipAngle: slip } = this;
    const rearGrounded = this.wheels.some((wheel) => !wheel.isFront && wheel.grounded);
    // Fades out when slow, and when the car is already travelling backwards.
    const active =
      MathUtils.smoothstep(this.speed, 3, 8) * (1 - MathUtils.smoothstep(Math.abs(slip), 2.2, 2.8));
    if (!rearGrounded || active === 0) return;

    const direction = Math.sign(slip);
    const slipRate = (slip - this.previousSlip) / dt;
    // 1 = steering fully into the drift, 0 = steering fully out of it.
    const into = (1 - steer * direction) / 2;
    const wanted = direction * config.maxSlipAngle * into ** 2 * throttle;
    let yaw =
      this.drift.amount * MathUtils.smoothstep(Math.abs(slip), 0.05, config.driftEntryAngle) *
      (config.driftControl * (wanted - slip) - config.driftDamping * slipRate);

    const beyond = Math.abs(slip) - config.maxSlipAngle;
    if (beyond > 0) {
      yaw -= direction * config.spinProtection * beyond;
      if (slipRate * direction > 0) yaw -= config.driftDamping * slipRate;
    }
    yaw = MathUtils.clamp(yaw, -MAX_YAW_HELP, MAX_YAW_HELP);
    this.impulse.copy(this.up).multiplyScalar(yaw * active * this.yawInertia * dt);
    this.body.applyTorqueImpulse(this.impulse, true);
  }
}
