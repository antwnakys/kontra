import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { defaultCarConfig } from '../src/car/config';
import { Vehicle } from '../src/car/vehicle';
import { NO_INPUT } from '../src/input/controls';
import { FIXED_STEP, Simulation } from '../src/physics/simulation';
import { Occupancy } from '../src/world/athens/buildings';
import { loadAthensMap } from '../src/world/athens/mapData';
import { RoadNetwork } from '../src/world/roadNetwork';
import { loadWorld } from '../src/world/world';

describe('Athens map', () => {
  it('has the real streets and keeps them free of buildings', async () => {
    const map = await loadAthensMap();
    const names = new Set(map.roads.map((road) => road.name));
    for (const name of ['Βασιλίσσης Αμαλίας', 'Σταδίου', 'Πανεπιστημίου', 'Βασιλίσσης Σοφίας']) {
      expect(names).toContain(name);
    }
    const occupied = new Occupancy(map.buildings);
    const network = new RoadNetwork(map.roads);
    let blocked = 0;
    for (const road of network.roads) {
      const { x, z } = network.pointAt(road, road.length / 2);
      if (!occupied.isFree(x, z)) blocked++;
    }
    expect(blocked).toBeLessThan(network.roads.length * 0.02);
  });

  it('lets you follow the streets from junction to junction', async () => {
    const map = await loadAthensMap();
    const network = new RoadNetwork(map.roads);
    const start = network.nearest(60, 118)!.road;
    expect(start.name).toBe('Βασιλίσσης Αμαλίας');
    let lane = { road: start, direction: 1 as 1 | -1 };
    for (let i = 0; i < 8; i++) {
      const [next] = network.next(lane);
      if (!next) break;
      const end = network.pointAt(lane.road, lane.direction === 1 ? lane.road.length : 0);
      const begin = network.pointAt(next.road, next.direction === 1 ? 0 : next.road.length);
      expect(Math.hypot(end.x - begin.x, end.z - begin.z)).toBeLessThan(1);
      lane = next;
    }
  });

  it('is solid: a car at full speed never ends up inside a building or outside the map', async () => {
    const world = await loadWorld('athens');
    const { buildings } = await loadAthensMap();
    const occupied = new Occupancy(buildings);
    for (const heading of [0.3, 1.4, 2.6, -1.2]) {
      const simulation = await Simulation.create();
      world.createColliders(simulation.world);
      const car = new Vehicle(simulation.world, defaultCarConfig, { ...world.spawn, heading });
      for (let i = 0; i < 9 / FIXED_STEP; i++) {
        car.applyForces({ ...NO_INPUT, throttle: 1, nitro: true }, FIXED_STEP);
        simulation.world.step();
      }
      const { x, y, z } = new Vector3().copy(car.body.translation());
      expect(occupied.isFree(x, z)).toBe(true);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(4);
      const [left, top, right, bottom] = world.bounds as [number, number, number, number];
      expect(x > left && x < right && z > top && z < bottom).toBe(true);
    }
  });
});
