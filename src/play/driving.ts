import { Vector3 } from 'three';
import type { CarConfig } from '../car/config';
import { Damage } from '../car/damage';
import { lightState } from '../car/lights';
import { Vehicle, type SpawnPoint } from '../car/vehicle';
import { NO_INPUT, type DriverControls } from '../input/controls';
import type { Simulation } from '../physics/simulation';
import type { Offence } from '../police/heat';
import { Police } from '../police/police';
import { NearMisses } from '../score/nearMiss';
import { Score, type ScoreEvent } from '../score/score';
import type { AiPose } from '../traffic/aiCar';
import { Traffic, type Player } from '../traffic/traffic';
import type { GameWorld } from '../world/world';
import { createCarFrame, headingOf, type CarFrame } from './carFrame';

/** Impacts above this (m/s) break the combo. */
const COMBO_BREAK = 5;
const FINE_SHARE = 0.3;
const SPEEDING = 28;
const FREEZE_TIME = 2.6;
/** Speed lost per unit of street furniture weight, as a share. */
const KNOCK_SLOWDOWN = 0.012;

/** Things that happen once; other players need to hear about them too. */
export type DriveEvent =
  | { type: 'score'; event: ScoreEvent }
  | { type: 'crash'; direction: [number, number, number]; strength: number }
  | { type: 'repair' }
  | { type: 'wrecked' }
  | { type: 'arrested'; fine: number };

/** The rules of the game, run by whoever drives: physics, traffic, police, damage and score. */
export class Driving {
  readonly vehicle: Vehicle;
  readonly frame = createCarFrame();
  /** What happened since the last look. The reader empties it. */
  readonly events: DriveEvent[] = [];
  readonly score = new Score();
  readonly traffic: Traffic | null = null;
  readonly police: Police | null = null;
  readonly damage = new Damage();
  private readonly nearMisses = new NearMisses();
  private airTime = 0;
  private speedingWait = 0;
  /** Seconds left while the wreck is replaced or the arrest is shown. */
  private frozen = 0;

  constructor(
    private readonly simulation: Simulation, private readonly world: GameWorld, config: CarConfig, trafficCars: number,
  ) {
    this.vehicle = new Vehicle(simulation.world, config, world.spawn);
    if (world.roads) {
      this.traffic = new Traffic(simulation.world, world.roads, trafficCars);
      this.police = new Police(simulation.world, world.roads);
    }
  }

  update(wanted: DriverControls, dt: number): void {
    const { vehicle, police } = this;
    const controls = this.frozen > 0 ? { ...NO_INPUT, handbrake: true } : wanted;
    let escaped = false;
    let arrested = false;
    const alpha = this.simulation.advance(
      dt,
      (step) => {
        vehicle.applyForces(controls, step);
        const player = this.player();
        this.traffic?.update(player, police?.units.map(({ car }) => car) ?? [], step);
        const outcome = police?.update(player, step);
        escaped ||= outcome?.escaped ?? false;
        arrested ||= outcome?.arrested ?? false;
      },
      () => vehicle.capturePose(),
    );
    const crashed = this.handleImpact();
    this.updateTricks(crashed, dt);
    if (escaped) this.score.trick('escape', 1000);
    if (arrested) this.arrest();
    if (this.frozen > 0) {
      this.frozen -= dt;
      if (this.frozen <= 0) this.respawn();
    }
    this.score.update(vehicle.drift.isDrifting, vehicle.slipAngle, vehicle.speed, dt);
    for (const event of this.score.events.splice(0)) this.events.push({ type: 'score', event });
    this.fillFrame(controls, alpha);
  }

  player(): Player {
    const { body, speed } = this.vehicle;
    const { x, z } = body.translation();
    const velocity = body.linvel();
    return { x, z, vx: velocity.x, vz: velocity.z, speed, heading: headingOf(body.rotation()) };
  }

  aiPoses(): AiPose[] {
    return [...(this.police?.units ?? []), ...(this.traffic?.cars ?? [])].map(({ car }) => car.pose);
  }

  /** The car ran over street furniture of this total weight. */
  knock(weight: number): void {
    const { body } = this.vehicle;
    const velocity = body.linvel();
    const keep = Math.max(0.8, 1 - weight * KNOCK_SLOWDOWN);
    body.setLinvel({ x: velocity.x * keep, y: velocity.y, z: velocity.z * keep }, true);
    this.score.trick('knock', weight * 15);
    this.report('furniture');
  }

  reachWaypoint(): void {
    this.score.trick('waypoint', 500);
  }

  /** Repaired and upright, on the nearest street; on the test track back at the start. */
  respawn(): void {
    const { x, z } = this.vehicle.body.translation();
    const spot: SpawnPoint = this.world.roads?.respawnPoint(x, z, 0.75) ?? this.world.spawn;
    this.vehicle.placeAt(spot);
    this.score.breakCombo();
    this.damage.repair();
    this.vehicle.power = 1;
    this.frozen = 0;
    this.events.push({ type: 'repair' });
  }

  /** Continues where another driver left off. */
  takeOver(frame: CarFrame): void {
    const { vehicle } = this;
    vehicle.placeAt({ position: frame.position, heading: headingOf(frame.rotation) });
    vehicle.body.setLinvel(frame.velocity, true);
    vehicle.nitro.level = frame.nitroLevel;
    this.damage.level = frame.damage;
    vehicle.power = this.damage.power;
    this.score.total = frame.total;
    this.frozen = 0;
  }

  /** Somebody else drives now: remove all cars that only this computer moves. */
  stop(): void {
    this.police?.standDown();
    this.traffic?.clear();
    this.score.breakCombo();
    this.events.length = 0;
  }

  private fillFrame(controls: DriverControls, alpha: number): void {
    const { vehicle, frame, police, score } = this;
    vehicle.interpolatePose(alpha, frame.position, frame.rotation);
    frame.velocity.copy(vehicle.body.linvel());
    const { speed, forwardSpeed, slipAngle, steerAngle, wheels } = vehicle;
    Object.assign(frame, lightState(controls, forwardSpeed), {
      speed, forwardSpeed, slipAngle, steerAngle,
      throttle: controls.throttle,
      suspension: wheels.map((wheel) => wheel.suspensionLength),
      grounded: wheels.some((wheel) => wheel.grounded),
      skid: Math.max(wheels[2]!.skid, wheels[3]!.skid),
      drifting: vehicle.drift.isDrifting,
      nitroActive: vehicle.nitro.active,
      nitroLevel: vehicle.nitro.level,
      damage: this.damage.level,
      heat: police?.heat.level ?? 0,
      escaping: police?.heat.escaping ?? 0,
      arrest: police?.arrest ?? 0,
      total: score.total,
      combo: score.combo,
      multiplier: score.multiplier,
    } satisfies Partial<CarFrame>);
  }

  /** Returns true for a real crash. */
  private handleImpact(): boolean {
    const impact = this.vehicle.takeImpact();
    if (!impact || this.frozen > 0 || !this.damage.hit(impact.strength)) return false;
    const { strength, direction } = impact;
    this.vehicle.power = this.damage.power;
    this.events.push({ type: 'crash', direction: direction.toArray(), strength });
    if (strength > COMBO_BREAK) this.score.breakCombo();

    const { x, z } = this.player();
    const isClose = ({ car: { pose } }: { car: { pose: AiPose } }) => Math.hypot(pose.x - x, pose.z - z) < 5.5;
    if (this.police?.units.some(isClose)) this.police.heat.report('hitPolice', true);
    else if (this.traffic?.cars.some(isClose)) this.report('hitCar');

    if (this.damage.isWrecked) {
      this.events.push({ type: 'wrecked' });
      this.frozen = FREEZE_TIME;
    }
    return true;
  }

  private updateTricks(crashed: boolean, dt: number): void {
    const player = this.player();
    for (const closeness of this.nearMisses.update(player, this.aiPoses(), crashed, dt)) {
      this.score.trick('nearMiss', 80 + closeness * 120 + player.speed * 2);
      this.report('nearMiss');
    }
    if (this.vehicle.isAirborne) {
      this.airTime += dt;
    } else {
      if (this.airTime > 0.45 && !crashed) this.score.trick('air', this.airTime * 400);
      this.airTime = 0;
    }
    this.speedingWait -= dt;
    if (player.speed > SPEEDING && this.speedingWait <= 0 && this.police?.seesPlayer) {
      this.speedingWait = 1.5;
      this.report('speeding');
    }
  }

  private arrest(): void {
    const fine = this.score.fine(FINE_SHARE);
    this.score.breakCombo();
    this.police!.standDown();
    this.events.push({ type: 'arrested', fine });
    this.frozen = FREEZE_TIME;
  }

  private report(offence: Offence): void {
    this.police?.heat.report(offence, this.police.seesPlayer);
  }
}

/** Where the tyres touch the road, in world space. Used for smoke and marks. */
export function rearContact(frame: CarFrame, config: CarConfig, side: -1 | 1, target: Vector3): Vector3 {
  const suspension = frame.suspension[side < 0 ? 2 : 3]!;
  return target
    .set(side * config.wheelXRear, config.suspensionTopY - suspension - config.wheelRadius, config.axleZ)
    .applyQuaternion(frame.rotation)
    .add(frame.position);
}
