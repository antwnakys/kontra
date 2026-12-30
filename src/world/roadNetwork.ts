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
  private readonly cells = new Map<string, Set<Road>>();

  constructor(roads: MapRoad[]) {
    this.roads = roads.map((road, index) => {
      const distances = [0];
      for (let i = 2; i < road.points.length; i += 2) {
        const [x0, z0, x1, z1] = road.points.slice(i - 2, i + 2) as [number, number, number, number];
        distances.push(distances.at(-1)! + Math.hypot(x1 - x0, z1 - z0));
      }
      return { ...road, index, distances, length: distances.at(-1)! };
    });
    for (const road of this.roads) {
      this.addLane(road.from, { road, direction: 1 });
      if (!road.oneWay) this.addLane(road.to, { road, direction: -1 });
      for (let d = 0; d <= road.length + 10; d += 10) {
        const { x, z } = this.pointAt(road, Math.min(d, road.length));
        const key = cellKey(x, z);
        if (!this.cells.has(key)) this.cells.set(key, new Set());
        this.cells.get(key)!.add(road);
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

  private addLane(node: number, lane: Lane): void {
    if (!this.lanesFrom.has(node)) this.lanesFrom.set(node, []);
    this.lanesFrom.get(node)!.push(lane);
  }
}

function cellKey(x: number, z: number): string {
  return `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
}
