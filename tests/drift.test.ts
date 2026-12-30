import RAPIER from '@dimforge/rapier3d-compat';
import { MathUtils, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { defaultCarConfig, type CarConfig } from '../src/car/config';
import { Vehicle } from '../src/car/vehicle';
import { NO_INPUT, type DriverControls } from '../src/input/controls';
import { FIXED_STEP, Simulation } from '../src/physics/simulation';
import { createTrackColliders, TRACK_SPAWN } from '../src/world/testTrack';

const degrees = MathUtils.radToDeg;

/** A car already rolling at the given speed on endless flat ground. */
async function rolling(kmh: number, config: Partial<CarConfig> = {}) {
  const simulation = await Simulation.create();
  simulation.world.createCollider(
    RAPIER.ColliderDesc.cuboid(3000, 0.5, 3000).setTranslation(0, -0.5, 0),
  );
  const car = new Vehicle(simulation.world, { ...defaultCarConfig, ...config }, {
    position: { x: 0, y: 0.7, z: 0 }, heading: 0,
  });
  const drive = (seconds: number, controls: Partial<DriverControls> = {}, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds / FIXED_STEP); i++) {
      simulation.advance(
        FIXED_STEP,
        (dt) => car.applyForces({ ...NO_INPUT, ...controls }, dt),
        () => car.capturePose(),
      );
      each?.();
    }
  };
  drive(0.5);
  car.body.setLinvel({ x: 0, y: 0, z: -kmh / 3.6 }, true);
  drive(FIXED_STEP);
  return { car, drive, kmh: () => car.speed * 3.6 };
}

/** Starts a left-hand drift from 80 km/h. */
async function drifting() {
  const run = await rolling(80);
  run.drive(0.5, { throttle: 1, steer: -1, handbrake: true });
  run.drive(0.5, { throttle: 1, steer: -1 });
  return run;
}

describe('handbrake', () => {
  it('always loses speed, even with full throttle and nitro', async () => {
    const { drive, kmh } = await rolling(80);
    let last = kmh();
    for (let i = 0; i < 8; i++) {
      drive(0.25, { throttle: 1, nitro: true, handbrake: true });
      expect(kmh()).toBeLessThan(last - 2);
      last = kmh();
    }
  });

  it('makes the rear slide out in a turn', async () => {
    const { car, drive } = await rolling(80);
    drive(0.6, { throttle: 1, steer: -1, handbrake: true });
    expect(degrees(car.slipAngle)).toBeGreaterThan(12);
    expect(car.wheels[2]!.skid).toBeGreaterThan(0.4);
    expect(car.drift.rearGrip).toBeCloseTo(defaultCarConfig.handbrakeGrip, 2);
  });
});

describe('drift', () => {
  it('lives on after the handbrake while on throttle, and keeps most of its speed', async () => {
    const { car, drive, kmh } = await drifting();
    const before = kmh();
    drive(2, { throttle: 1, steer: -1 }, () => {
      expect(degrees(car.slipAngle)).toBeGreaterThan(20);
      expect(degrees(car.slipAngle)).toBeLessThan(60);
    });
    expect(kmh()).toBeGreaterThan(before * 0.75);
  });

  it('straightens by itself after release with no input', async () => {
    const { car, drive } = await drifting();
    drive(2);
    expect(Math.abs(degrees(car.slipAngle))).toBeLessThan(2);
    expect(Math.abs(car.body.angvel().y)).toBeLessThan(0.1);
  });

  it('gives grip back gradually', async () => {
    const { car, drive } = await rolling(80);
    drive(0.4, { steer: -1, handbrake: true });
    drive(0.15);
    expect(car.drift.rearGrip).toBeLessThan(0.75);
    drive(0.65);
    expect(car.drift.rearGrip).toBe(1);
  });

  it('never gains speed from the slide itself', async () => {
    const coasting = await drifting();
    let last = coasting.car.speed;
    coasting.drive(2, { steer: 1 }, () => {
      expect(coasting.car.speed).toBeLessThan(last + 0.02);
      last = coasting.car.speed;
    });

    const sliding = await drifting();
    const straight = await rolling(sliding.kmh());
    sliding.drive(2, { throttle: 1, steer: -0.5 });
    straight.drive(2, { throttle: 1 });
    expect(sliding.kmh()).toBeLessThan(straight.kmh());
  });

  it.each([
    ['a throttle kick', 50, [[0.5, { steer: -1 }], [1.5, { throttle: 1, steer: -1 }]]],
    ['lifting off', 90, [[1.5, { throttle: 1, steer: -1 }], [0.4, { steer: -1 }], [0.6, { throttle: 1, steer: -1 }]]],
  ] as [string, number, [number, Partial<DriverControls>][]][])(
    'can start with %s', async (_name, speed, steps) => {
      const { car, drive } = await rolling(speed);
      for (const [seconds, controls] of steps) drive(seconds, controls);
      expect(degrees(car.slipAngle)).toBeGreaterThan(20);
    },
  );

  it.each([40, 80, 120, 180])('does not spin from one handbrake tap at %i km/h', async (speed) => {
    const { car, drive } = await rolling(speed);
    const start = new Vector3(0, 0, -1);
    drive(0.25, { steer: -1, handbrake: true });
    let largest = 0;
    drive(2, {}, () => (largest = Math.max(largest, Math.abs(degrees(car.slipAngle)))));
    expect(largest).toBeLessThan(50);
    const facing = new Vector3(0, 0, -1).applyQuaternion(new Quaternion().copy(car.body.rotation()));
    expect(facing.angleTo(start)).toBeLessThan(Math.PI / 2);
  });
});

describe('nitro', () => {
  it('pushes harder, runs out, and refills only while drifting', async () => {
    const boosted = await rolling(80);
    const normal = await rolling(80);
    boosted.drive(1.5, { throttle: 1, nitro: true });
    normal.drive(1.5, { throttle: 1 });
    expect(boosted.kmh()).toBeGreaterThan(normal.kmh() + 10);
    boosted.drive(2, { throttle: 1, nitro: true });
    expect(boosted.car.nitro.level).toBeLessThan(0.1);
    const empty = boosted.car.nitro.level;
    boosted.drive(1, { throttle: 1 });
    expect(boosted.car.nitro.level).toBe(empty);

    const { car, drive } = await drifting();
    car.nitro.level = 0;
    drive(1, { throttle: 1, steer: -1 });
    expect(car.nitro.level).toBeGreaterThan(0.1);
  });
});

it.each([1, 2, 3, 4])('survives two minutes of random driving (seed %i)', async (seed) => {
  const random = createRandom(seed);
  const simulation = await Simulation.create();
  createTrackColliders(simulation.world);
  const car = new Vehicle(simulation.world, defaultCarConfig, TRACK_SPAWN);
  const up = new Vector3();
  const rotation = new Quaternion();
  let lowest = 1;
  for (let time = 0; time < 120; ) {
    const controls: DriverControls = {
      throttle: random() < 0.75 ? random() ** 0.3 : 0,
      brake: random() < 0.12 ? 1 : 0,
      steer: random() < 0.3 ? 0 : random() * 2 - 1,
      handbrake: random() < 0.25,
      nitro: random() < 0.3,
    };
    const seconds = 0.05 + random() * 1.2;
    for (let i = 0; i < seconds / FIXED_STEP; i++) {
      car.applyForces(controls, FIXED_STEP);
      simulation.world.step();
      car.capturePose();
    }
    time += seconds;
    const { x, y, z } = car.body.translation();
    expect([x, y, z, car.speed, car.slipAngle, car.steerAngle, car.drift.rearGrip, car.nitro.level]
      .every(Number.isFinite)).toBe(true);
    expect(Math.abs(y - 0.7)).toBeLessThan(1);
    lowest = Math.min(lowest, up.set(0, 1, 0).applyQuaternion(rotation.copy(car.body.rotation())).y);
  }
  expect(lowest).toBeGreaterThan(0.7);
});

/** Repeatable random numbers, so that a failure can be reproduced. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}
