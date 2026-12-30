import RAPIER from '@dimforge/rapier3d-compat';
import { AiCar } from '../traffic/aiCar';
import type { Player } from '../traffic/traffic';
import type { RoadNetwork } from '../world/roadNetwork';
import { Heat } from './heat';

/** Cars on duty and their top speed (m/s), for heat levels 0 to 5. */
const UNITS = [1, 1, 2, 3, 4, 5];
const SPEED = [10, 25, 29, 33, 37, 41];
const SPAWN_MIN = 85;
const SPAWN_MAX = 170;
const SIGHT = 95;
/** Closer than this they drive straight at you instead of following streets. */
const DIRECT = 38;
const ROUTE_REFRESH = 1.2;

const ARREST_DISTANCE = 7.5;
const ARREST_SPEED = 3;
const ARREST_TIME = 2.8;

interface Unit {
  car: AiCar;
  route: { x: number; z: number }[];
  routeAge: number;
  stuck: number;
  backing: number;
  seesPlayer: boolean;
}

/** Patrols when all is calm, hunts the player when it is not. */
export class Police {
  readonly heat = new Heat();
  readonly units: Unit[] = [];
  /** 0..1; at 1 you are arrested. */
  arrest = 0;
  private lookWait = 0;
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });

  constructor(private readonly world: RAPIER.World, private readonly roads: RoadNetwork) {}

  get seesPlayer(): boolean {
    return this.units.some((unit) => unit.seesPlayer);
  }

  update(player: Player, dt: number): { escaped: boolean; arrested: boolean } {
    const { level } = this.heat;
    for (const unit of this.units) unit.car.sense();
    this.manageUnits(player, level);

    this.lookWait -= dt;
    if (this.lookWait <= 0) {
      this.lookWait = 0.25;
      for (const unit of this.units) unit.seesPlayer = this.canSee(unit.car, player);
    }
    for (const unit of this.units) {
      unit.car.pose.siren = level > 0;
      this.driveUnit(unit, player, level, dt);
    }
    const escaped = this.heat.update(this.seesPlayer, dt);

    const caught = level > 0 && player.speed < ARREST_SPEED &&
      this.units.some(({ car }) => Math.hypot(car.pose.x - player.x, car.pose.z - player.z) < ARREST_DISTANCE);
    this.arrest = Math.max(0, Math.min(1, this.arrest + (caught ? dt / ARREST_TIME : -dt)));
    return { escaped, arrested: this.arrest >= 1 };
  }

  /** After an arrest or a new start. */
  standDown(): void {
    this.heat.clear();
    this.arrest = 0;
    this.units.splice(0).forEach(({ car }) => car.remove());
  }

  private manageUnits(player: Player, level: number): void {
    const wanted = UNITS[level]!;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const { car, stuck } = this.units[i]!;
      const away = Math.hypot(car.pose.x - player.x, car.pose.z - player.z);
      // Extra cars leave quietly; lost or stuck ones come back somewhere better.
      const isExtra = this.units.length > wanted && away > 60;
      if (isExtra || away > 230 || (stuck > 3 && away > 45)) {
        car.remove();
        this.units.splice(i, 1);
      }
    }
    if (this.units.length >= wanted) return;
    const place = this.findSpawn(player);
    if (!place) return;
    this.units.push({
      car: new AiCar(this.world, 'police', 0xe8eaee, place.x, place.z, place.heading, 1200),
      route: [], routeAge: ROUTE_REFRESH, stuck: 0, backing: 0, seesPlayer: false,
    });
  }

  private findSpawn(player: Player): { x: number; z: number; heading: number } | null {
    const { roads } = this.roads;
    const road = roads[Math.floor(Math.random() * roads.length)]!;
    if (road.width < 6.5 || road.length < 10 || !road.isClear) return null;
    const { x, z, heading } = this.roads.pointAt(road, road.length / 2);
    const away = Math.hypot(x - player.x, z - player.z);
    if (away < SPAWN_MIN || away > SPAWN_MAX) return null;
    // Face the player.
    const towards = -Math.sin(heading) * (player.x - x) - Math.cos(heading) * (player.z - z) > 0;
    return { x, z, heading: towards ? heading : heading + Math.PI };
  }

  private driveUnit(unit: Unit, player: Player, level: number, dt: number): void {
    const { car } = unit;
    if (unit.backing > 0) {
      unit.backing -= dt;
      car.reverse(dt);
      return;
    }
    const { x, z } = car.pose;
    const away = Math.hypot(player.x - x, player.z - z);
    const chasing = level > 0;
    let speed = SPEED[level]!;
    let target: { x: number; z: number };

    if (chasing && away < DIRECT && unit.seesPlayer) {
      // Aim where the player will be, but do not overshoot when they stand still.
      const lead = Math.min(away / 30, 0.7);
      target = { x: player.x + player.vx * lead, z: player.z + player.vz * lead };
      speed = Math.min(speed, player.speed + 1.5 + Math.max(0, away - 5.5) * 0.6);
      unit.route.length = 0;
      unit.routeAge = ROUTE_REFRESH;
    } else {
      unit.routeAge += dt;
      if (unit.route.length === 0 || (chasing && unit.routeAge > ROUTE_REFRESH)) {
        unit.routeAge = 0;
        const goal = chasing ? player : this.randomPlace(player);
        unit.route = this.roads.route(x, z, goal.x, goal.z);
      }
      while (unit.route.length > 1 && Math.hypot(unit.route[0]!.x - x, unit.route[0]!.z - z) < 9) unit.route.shift();
      if (unit.route.length === 1 && Math.hypot(unit.route[0]!.x - x, unit.route[0]!.z - z) < 9) unit.route.length = 0;
      target = unit.route[0] ?? player;
    }
    const isWaiting = chasing && away < ARREST_DISTANCE && player.speed < ARREST_SPEED;
    car.drive(target.x, target.z, isWaiting ? 0 : speed, 9 + level, dt);

    unit.stuck = !isWaiting && car.spinning <= 0 && Math.abs(car.speed) < 1.5 ? unit.stuck + dt : 0;
    if (unit.stuck > 1.4 && away < 60) {
      unit.stuck = 0;
      unit.backing = 1.1;
    }
  }

  private randomPlace(near: Player): { x: number; z: number } {
    const { roads } = this.roads;
    for (let i = 0; i < 20; i++) {
      const road = roads[Math.floor(Math.random() * roads.length)]!;
      const place = this.roads.pointAt(road, road.length / 2);
      if (Math.hypot(place.x - near.x, place.z - near.z) < 200) return place;
    }
    return near;
  }

  /** A straight line without a building in between. */
  private canSee(car: AiCar, player: Player): boolean {
    const dx = player.x - car.pose.x;
    const dz = player.z - car.pose.z;
    const away = Math.hypot(dx, dz);
    if (away > SIGHT) return false;
    if (away < 8) return true;
    this.ray.origin = { x: car.pose.x, y: 1.9, z: car.pose.z };
    this.ray.dir = { x: dx / away, y: 0, z: dz / away };
    return !this.world.castRay(this.ray, away, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
  }
}
