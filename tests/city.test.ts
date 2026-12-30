import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { defaultCarConfig } from '../src/car/config';
import { Damage } from '../src/car/damage';
import { Vehicle } from '../src/car/vehicle';
import { NO_INPUT } from '../src/input/controls';
import { FIXED_STEP, Simulation } from '../src/physics/simulation';
import { Heat } from '../src/police/heat';
import { Police } from '../src/police/police';
import { NearMisses } from '../src/score/nearMiss';
import type { AiPose } from '../src/traffic/aiCar';
import { Traffic, type Player } from '../src/traffic/traffic';
import { Occupancy } from '../src/world/athens/buildings';
import { loadAthensMap } from '../src/world/athens/mapData';
import { Knockables } from '../src/world/knockables';
import { createRandom } from '../src/world/random';
import { loadWorld } from '../src/world/world';

const parked = (x: number, z: number): Player => ({ x, z, vx: 0, vz: 0, speed: 0, heading: 0 });

describe('traffic', () => {
  it.each([1, 2, 3])('drives around on the streets, never inside buildings (seed %i)', async (seed) => {
    const simulation = await Simulation.create();
    const world = await loadWorld('athens');
    world.createColliders(simulation.world);
    const occupied = new Occupancy((await loadAthensMap()).buildings);
    const traffic = new Traffic(simulation.world, world.roads!, 16, createRandom(seed));
    const player = parked(60, 118);
    let moving = 0;
    let samples = 0;
    for (let i = 0; i < 40 / FIXED_STEP; i++) {
      traffic.update(player, [], FIXED_STEP);
      simulation.world.step();
      if (i % 240 !== 0 || i < 1200) continue;
      for (const { car } of traffic.cars) {
        samples++;
        if (car.speed > 1) moving++;
        expect(occupied.isFree(car.pose.x, car.pose.z)).toBe(true);
      }
    }
    expect(traffic.cars.length).toBeGreaterThan(8);
    expect(world.roads!.roads.filter((road) => road.isClear).length).toBeGreaterThan(250);
    expect(moving / samples).toBeGreaterThan(0.6);
  });
});

describe('police', () => {
  it('finds a route along the streets', async () => {
    const { roads } = await loadWorld('athens');
    const route = roads!.route(60, 118, -200, -250);
    expect(route.length).toBeGreaterThan(5);
    expect(route.at(-1)).toEqual({ x: -200, z: -250 });
    for (const { x, z } of route.slice(0, -1)) expect(roads!.nearest(x, z)!.away).toBeLessThan(1);
  });

  it('comes for you and arrests you when you stand still', async () => {
    const simulation = await Simulation.create();
    const world = await loadWorld('athens');
    world.createColliders(simulation.world);
    const car = new Vehicle(simulation.world, defaultCarConfig, world.spawn);
    const police = new Police(simulation.world, world.roads!);
    police.heat.points = 250;
    let arrestedAfter = Infinity;
    for (let i = 0; i < 60 / FIXED_STEP; i++) {
      car.applyForces({ ...NO_INPUT, handbrake: true }, FIXED_STEP);
      const { x, z } = car.body.translation();
      police.heat.points = Math.max(police.heat.points, 215);
      const { arrested } = police.update({ ...parked(x, z), speed: car.speed }, FIXED_STEP);
      simulation.world.step();
      car.capturePose();
      if (arrested) {
        arrestedAfter = i * FIXED_STEP;
        break;
      }
    }
    expect(arrestedAfter).toBeLessThan(45);
    police.standDown();
    expect(police.units).toHaveLength(0);
    expect(police.heat.level).toBe(0);
  });

  it('wants you more for every offence and forgets you when you hide', () => {
    const heat = new Heat();
    heat.report('hitCar', false);
    expect(heat.level).toBe(0);
    heat.report('hitCar', true);
    expect(heat.level).toBe(1);
    for (let i = 0; i < 10; i++) heat.report('hitPolice', true);
    expect(heat.level).toBe(5);
    let escaped = false;
    for (let time = 0; time < 60 && !escaped; time += 0.1) escaped = heat.update(false, 0.1);
    expect(escaped).toBe(true);
  });
});

it('damage grows with the impact, weakens the engine, and can be repaired', () => {
  const damage = new Damage();
  expect(damage.hit(2)).toBe(false);
  expect(damage.hit(20)).toBe(true);
  expect(damage.level).toBeCloseTo(0.306);
  expect(damage.power).toBeLessThan(0.9);
  for (let i = 0; i < 5; i++) damage.hit(20);
  expect(damage.isWrecked).toBe(true);
  damage.repair();
  expect(damage.power).toBe(1);
});

it('reports a real collision with its direction', async () => {
  const simulation = await Simulation.create();
  const world = await loadWorld('track');
  world.createColliders(simulation.world);
  const car = new Vehicle(simulation.world, defaultCarConfig, world.spawn);
  let impact = null as ReturnType<Vehicle['takeImpact']>;
  for (let i = 0; i < 12 / FIXED_STEP && !((impact?.strength ?? 0) > 5); i++) {
    car.applyForces({ ...NO_INPUT, throttle: 1 }, FIXED_STEP);
    simulation.world.step();
    car.capturePose();
    impact = car.takeImpact() ?? impact;
  }
  expect(impact!.strength).toBeGreaterThan(5);
  // Hit from the front, so the push goes towards the rear (+Z).
  expect(impact!.direction.z).toBeGreaterThan(0.3);
});

it('counts a close pass once, and not after touching', () => {
  const other: AiPose = { id: 1, kind: 'taxi', color: 0, x: 2, z: 0, heading: 0, braking: false, siren: false };
  const pass = (touch: boolean) => {
    const misses = new NearMisses();
    const results: number[] = [];
    for (let z = 10; z > -10; z -= 0.4) {
      results.push(...misses.update({ x: 0, z, vx: 0, vz: -25, speed: 25, heading: 0 }, [other], touch, 0.016));
    }
    return results;
  };
  expect(pass(false)).toHaveLength(1);
  expect(pass(true)).toHaveLength(0);
});

it('street furniture flies off when hit and can be put back', () => {
  const kind = { geometry: new THREE.BoxGeometry(), material: new THREE.Material(), radius: 0.4, weight: 2 };
  const things = new Knockables([kind]);
  things.place(0, [new THREE.Matrix4().makeTranslation(0, 0, -10), new THREE.Matrix4().makeTranslation(8, 0, -10)]);
  const level = new THREE.Quaternion();
  const velocity = { x: 0, y: 0, z: -20 };
  expect(things.hit(new THREE.Vector3(0, 0, 0), level, velocity, 20)).toBe(0);
  expect(things.hit(new THREE.Vector3(0, 0, -8), level, velocity, 20)).toBe(2);
  expect(things.hit(new THREE.Vector3(0, 0, -8), level, velocity, 20)).toBe(0);
  const mesh = things.group.children[0]!.children[0] as THREE.InstancedMesh;
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 60; i++) things.update(1 / 60);
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[14]).toBeLessThan(-15);
  things.restore();
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[14]).toBe(-10);
});
