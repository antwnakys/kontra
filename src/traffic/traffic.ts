import type RAPIER from '@dimforge/rapier3d-compat';
import type { Lane, RoadNetwork } from '../world/roadNetwork';
import { AiCar, type AiKind } from './aiCar';

const SPAWN_MIN = 90;
const SPAWN_MAX = 210;
const REMOVE_AT = 250;
const LOOK_AHEAD = 7;
const COLORS = [0xd8d8d6, 0x2a2c30, 0x8c9299, 0x9e2b25, 0x27466b, 0xc9b98f, 0x55624f, 0xf0efe9];
const TAXI_YELLOW = 0xf2c21a;

export interface Player {
  x: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  heading: number;
}

interface TrafficCar {
  car: AiCar;
  lane: Lane;
  next: Lane | null;
  /** Metres travelled along the lane. */
  travelled: number;
  cruise: number;
  /** Which of two lanes to use on wide one-way streets. */
  side: number;
  blocked: number;
}

/** Ordinary drivers. Only a small bubble of cars exists, always around the player. */
export class Traffic {
  readonly cars: TrafficCar[] = [];
  private spawnWait = 0;

  constructor(
    private readonly world: RAPIER.World,
    private readonly roads: RoadNetwork,
    private readonly count: number,
    private readonly random: () => number = Math.random,
  ) {}

  update(player: Player, others: AiCar[], dt: number): void {
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const entry = this.cars[i]!;
      entry.car.sense();
      const { x, z } = entry.car.pose;
      if (Math.hypot(x - player.x, z - player.z) > REMOVE_AT || entry.blocked > 25) {
        entry.car.remove();
        this.cars.splice(i, 1);
      }
    }
    this.spawnWait -= dt;
    if (this.cars.length < this.count && this.spawnWait <= 0) {
      this.spawnWait = 0.1;
      for (let i = 0; i < 5 && this.cars.length < this.count; i++) this.trySpawn(player);
    }
    for (const entry of this.cars) this.steer(entry, player, others, dt);
  }

  clear(): void {
    this.cars.splice(0).forEach(({ car }) => car.remove());
  }

  private steer(entry: TrafficCar, player: Player, others: AiCar[], dt: number): void {
    const { car } = entry;
    entry.travelled += Math.max(0, car.speed) * dt;
    if (entry.travelled >= entry.lane.road.length) {
      entry.travelled -= entry.lane.road.length;
      entry.lane = entry.next ?? entry.lane;
      entry.next = this.pickNext(entry.lane);
    }
    const target = this.laneTarget(entry);
    const speed = this.isBlocked(car, player, others) ? 0 : Math.min(entry.cruise, 5 + entry.lane.road.width * 0.7);
    entry.blocked = car.speed < 0.6 ? entry.blocked + dt : 0;
    car.drive(target.x, target.z, speed, 4, dt);
  }

  private laneTarget({ lane, next, travelled, side }: TrafficCar): { x: number; z: number } {
    let distance = travelled + LOOK_AHEAD;
    let use = lane;
    if (distance > lane.road.length && next) {
      distance -= lane.road.length;
      use = next;
    }
    return this.lanePoint(use, distance, side);
  }

  private lanePoint({ road, direction }: Lane, travelled: number, side: number) {
    const point = this.roads.pointAt(road, direction === 1 ? travelled : road.length - travelled);
    const heading = direction === 1 ? point.heading : point.heading + Math.PI;
    // Keep right on two-way streets; spread over the width on one-way streets.
    const offset = road.oneWay ? side * road.width * 0.24 : road.width * 0.23;
    return { x: point.x + Math.cos(heading) * offset, z: point.z - Math.sin(heading) * offset, heading };
  }

  /** Is somebody close in front? */
  private isBlocked(car: AiCar, player: Player, others: AiCar[]): boolean {
    const { x, z, heading } = car.pose;
    const reach = 6 + Math.max(0, car.speed) * 0.9;
    const inFront = (ox: number, oz: number) => {
      const dx = ox - x;
      const dz = oz - z;
      const along = -dx * Math.sin(heading) - dz * Math.cos(heading);
      const side = Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading));
      return along > 0 && along < reach && side < 1.7;
    };
    return (
      inFront(player.x, player.z) ||
      this.cars.some((other) => other.car !== car && inFront(other.car.pose.x, other.car.pose.z)) ||
      others.some((other) => inFront(other.pose.x, other.pose.z))
    );
  }

  private trySpawn(player: Player): void {
    const { roads } = this.roads;
    const road = roads[Math.floor(this.random() * roads.length)]!;
    if (road.length < 12 || road.width < 6.5 || !road.isClear) return;
    const lane: Lane = { road, direction: road.oneWay || this.random() < 0.5 ? 1 : -1 };
    const travelled = this.random() * road.length;
    const side = this.random() < 0.5 ? 1 : -1;
    const { x, z, heading } = this.lanePoint(lane, travelled, side);
    const away = Math.hypot(x - player.x, z - player.z);
    const isTooClose = this.cars.some(({ car }) => Math.hypot(car.pose.x - x, car.pose.z - z) < 14);
    if (away < SPAWN_MIN || away > SPAWN_MAX || isTooClose) return;
    const chance = this.random();
    const kind: AiKind = chance < 0.3 ? 'taxi' : chance < 0.58 ? 'hatch' : chance < 0.88 ? 'sedan' : 'van';
    const color = kind === 'taxi' ? TAXI_YELLOW : COLORS[Math.floor(this.random() * COLORS.length)]!;
    const car = new AiCar(this.world, kind, color, x, z, heading, kind === 'van' ? 1900 : 1200);
    this.cars.push({
      car, lane, next: this.pickNext(lane), travelled, side, blocked: 0, cruise: 8 + this.random() * 6,
    });
  }

  private pickNext(lane: Lane): Lane | null {
    const options = this.roads.next(lane).filter(({ road }) => road.isClear && road.width >= 6);
    return options[Math.floor(this.random() * options.length)] ?? null;
  }
}
