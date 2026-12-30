import type { SpawnPoint } from '../car/vehicle';
import type { MapRoad } from './athens/mapData';

const CELL = 40;

export interface RoadPoint {
  x: number;
  z: number;
  /** Direction of travel from the road's start to its end; 0 faces -Z. */
  heading: number;
}

export interface Road extends MapRoad {
  index: number;
  length: number;
  /** Distance from the start to each point. */
  distances: number[];
  /** False where the street is too tight or runs through a building; no traffic there. */
  isClear: boolean;
}

export interface Lane {
  road: Road;
  /** 1 = from start to end, -1 = the other way. */
  direction: 1 | -1;
}

/** Streets joined at junctions. Used by traffic, police, the map and respawning. */
export class RoadNetwork {
  readonly roads: Road[];
  private readonly lanesFrom = new Map<number, Lane[]>();
  /** Both directions of every road, whatever the signs say. */
  private readonly touching = new Map<number, Lane[]>();
  private readonly nodes = new Map<number, { x: number; z: number }>();
  private readonly cells = new Map<string, Set<Road>>();

  constructor(roads: MapRoad[]) {
    this.roads = roads.map((road, index) => {
      const distances = [0];
      for (let i = 2; i < road.points.length; i += 2) {
        const [x0, z0, x1, z1] = road.points.slice(i - 2, i + 2) as [number, number, number, number];
        distances.push(distances.at(-1)! + Math.hypot(x1 - x0, z1 - z0));
      }
      return { ...road, index, distances, length: distances.at(-1)!, isClear: true };
    });
    for (const road of this.roads) {
      this.addLane(road.from, { road, direction: 1 });
      if (!road.oneWay) this.addLane(road.to, { road, direction: -1 });
      for (const [node, direction, at] of [[road.from, 1, 0], [road.to, -1, road.length]] as const) {
        if (!this.touching.has(node)) this.touching.set(node, []);
        this.touching.get(node)!.push({ road, direction });
        const { x, z } = this.pointAt(road, at);
        this.nodes.set(node, { x, z });
      }
      for (let d = 0; d <= road.length + 10; d += 10) {
        const { x, z } = this.pointAt(road, Math.min(d, road.length));
        const key = cellKey(x, z);
        if (!this.cells.has(key)) this.cells.set(key, new Set());
        this.cells.get(key)!.add(road);
      }
    }
  }

  /** Checks both lanes of every road; `isFree` says whether a car fits at a point. */
  findClearRoads(isFree: (x: number, z: number) => boolean): void {
    for (const road of this.roads) {
      for (let distance = 0; distance <= road.length && road.isClear; distance += 3) {
        const { x, z, heading } = this.pointAt(road, distance);
        for (const side of [-1, 1]) {
          const offset = side * road.width * 0.24;
          if (!isFree(x + Math.cos(heading) * offset, z - Math.sin(heading) * offset)) road.isClear = false;
        }
      }
    }
  }

  /** Roads you may enter from the end of this lane. */
  next({ road, direction }: Lane): Lane[] {
    const node = direction === 1 ? road.to : road.from;
    const options = this.lanesFrom.get(node) ?? [];
    const onward = options.filter((lane) => lane.road !== road);
    return onward.length > 0 ? onward : options;
  }

  pointAt(road: Road, distance: number): RoadPoint {
    const { points, distances } = road;
    let i = 1;
    while (i < distances.length - 1 && distances[i]! < distance) i++;
    const start = distances[i - 1]!;
    const share = Math.min(Math.max((distance - start) / (distances[i]! - start || 1), 0), 1);
    const [x0, z0, x1, z1] = points.slice(i * 2 - 2, i * 2 + 2) as [number, number, number, number];
    return {
      x: x0 + (x1 - x0) * share,
      z: z0 + (z1 - z0) * share,
      heading: Math.atan2(x0 - x1, z0 - z1),
    };
  }

  /** The closest place on any road, or null when there is none within about 100 m. */
  nearest(x: number, z: number): { road: Road; distance: number; away: number } | null {
    for (let reach = 1; reach <= 3; reach++) {
      const candidates = new Set<Road>();
      for (let i = -reach; i <= reach; i++) {
        for (let j = -reach; j <= reach; j++) {
          this.cells.get(cellKey(x + i * CELL, z + j * CELL))?.forEach((road) => candidates.add(road));
        }
      }
      let best: { road: Road; distance: number; away: number } | null = null;
      for (const road of candidates) {
        for (let i = 2; i < road.points.length; i += 2) {
          const [x0, z0, x1, z1] = road.points.slice(i - 2, i + 2) as [number, number, number, number];
          const dx = x1 - x0;
          const dz = z1 - z0;
          const share = Math.min(Math.max(((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1), 0), 1);
          const away = Math.hypot(x - x0 - dx * share, z - z0 - dz * share);
          if (!best || away < best.away) {
            best = { road, away, distance: road.distances[i / 2 - 1]! + Math.hypot(dx, dz) * share };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** Where to put a stuck car: on the nearest road, facing along it. */
  respawnPoint(x: number, z: number, height: number): SpawnPoint | null {
    const nearest = this.nearest(x, z);
    if (!nearest) return null;
    const { road, distance } = nearest;
    const margin = Math.min(4, road.length / 2);
    const place = this.pointAt(road, Math.min(Math.max(distance, margin), road.length - margin));
    return { position: { x: place.x, y: height, z: place.z }, heading: place.heading };
  }

  /**
   * Shortest way by road, ignoring one-way signs (police do not care).
   * Returns points to drive through, x, z pairs.
   */
  route(fromX: number, fromZ: number, toX: number, toZ: number): { x: number; z: number }[] {
    const start = this.nearest(fromX, fromZ);
    const goal = this.nearest(toX, toZ);
    if (!start || !goal) return [];
    if (start.road === goal.road) return [{ x: toX, z: toZ }];

    const best = new Map<number, { cost: number; via: Lane | null; done: boolean }>();
    best.set(start.road.from, { cost: start.distance, via: null, done: false });
    best.set(start.road.to, { cost: start.road.length - start.distance, via: null, done: false });
    const goals = new Map([
      [goal.road.from, goal.distance], [goal.road.to, goal.road.length - goal.distance],
    ]);
    let end: number | null = null;
    let endCost = Infinity;
    for (;;) {
      let node: number | null = null;
      let cost = endCost;
      for (const [candidate, entry] of best) {
        if (!entry.done && entry.cost < cost) [node, cost] = [candidate, entry.cost];
      }
      if (node === null) break;
      best.get(node)!.done = true;
      const rest = goals.get(node);
      if (rest !== undefined && cost + rest < endCost) [end, endCost] = [node, cost + rest];
      for (const lane of this.touching.get(node) ?? []) {
        const next = lane.direction === 1 ? lane.road.to : lane.road.from;
        const total = cost + lane.road.length;
        if (total < (best.get(next)?.cost ?? Infinity)) best.set(next, { cost: total, via: lane, done: false });
      }
    }
    const points = [{ x: toX, z: toZ }];
    for (let node = end; node !== null; ) {
      const via: Lane | null | undefined = best.get(node)?.via;
      const pairs: { x: number; z: number }[] = [];
      if (via) {
        for (let i = 0; i < via.road.points.length; i += 2) {
          pairs.push({ x: via.road.points[i]!, z: via.road.points[i + 1]! });
        }
        if (via.direction === -1) pairs.reverse();
        points.unshift(...pairs.slice(1));
      } else {
        const place = this.nodes.get(node)!;
        points.unshift(place);
      }
      node = via ? (via.direction === 1 ? via.road.from : via.road.to) : null;
    }
    return points;
  }

  private addLane(node: number, lane: Lane): void {
    if (!this.lanesFrom.has(node)) this.lanesFrom.set(node, []);
    this.lanesFrom.get(node)!.push(lane);
  }
}

function cellKey(x: number, z: number): string {
  return `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
}
