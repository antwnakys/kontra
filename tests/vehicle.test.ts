import { Quaternion, Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultCarConfig } from '../src/car/config';
import { Vehicle } from '../src/car/vehicle';
import type { DriverControls } from '../src/input/controls';
import { FIXED_STEP, Simulation } from '../src/physics/simulation';
import { createTrackColliders, TRACK_SPAWN } from '../src/world/testTrack';

const IDLE: DriverControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };

let simulation: Simulation;
let car: Vehicle;

function drive(seconds: number, controls: Partial<DriverControls> = {}): void {
  for (let i = 0; i < Math.round(seconds / FIXED_STEP); i++) {
    simulation.advance(
      FIXED_STEP,
      (dt) => car.applyForces({ ...IDLE, ...controls }, dt),
      () => car.capturePose(),
    );
  }
}

const position = () => new Vector3().copy(car.body.translation());
const rotation = () => new Quaternion().copy(car.body.rotation());
const upright = () => new Vector3(0, 1, 0).applyQuaternion(rotation()).y;

beforeEach(async () => {
  simulation = await Simulation.create();
  createTrackColliders(simulation.world);
  car = new Vehicle(simulation.world, defaultCarConfig, TRACK_SPAWN);
  drive(1.5);
});

describe('vehicle', () => {
  it('rests still on all four wheels', () => {
    const before = position();
    drive(3);
    expect(car.wheels.every((wheel) => wheel.grounded)).toBe(true);
    expect(position().distanceTo(before)).toBeLessThan(0.02);
    expect(upright()).toBeGreaterThan(0.999);
  });

  it('accelerates straight ahead and brakes to a stop', () => {
    drive(4, { throttle: 1 });
    expect(car.forwardSpeed * 3.6).toBeGreaterThan(80);
    expect(Math.abs(position().x - TRACK_SPAWN.position.x)).toBeLessThan(0.2);
    drive(1, { brake: 1 });
    const slowed = car.forwardSpeed;
    expect(slowed).toBeLessThan(18);
  });

  it('reverses when braking from a standstill', () => {
    drive(2, { brake: 1 });
    expect(car.forwardSpeed).toBeLessThan(-4);
    expect(position().z).toBeGreaterThan(TRACK_SPAWN.position.z);
  });

  it.each([
    ['right', 1],
    ['left', -1],
  ])('steers %s without flipping', (_name, steer) => {
    drive(1.5, { throttle: 1 });
    drive(0.6, { throttle: 1, steer });
    expect(Math.sign(position().x - TRACK_SPAWN.position.x)).toBe(steer);
    expect(upright()).toBeGreaterThan(0.95);
  });

  it('stays upright through hard turns with the handbrake', () => {
    drive(3, { throttle: 1 });
    let lowest = 1;
    for (let i = 0; i < 40; i++) {
      drive(0.1, { throttle: 1, steer: -1, handbrake: i < 10 });
      lowest = Math.min(lowest, upright());
    }
    expect(lowest).toBeGreaterThan(0.85);
  });

  it('is kept inside by the barriers at full speed', () => {
    drive(14, { throttle: 1 });
    expect(position().y).toBeGreaterThan(0);
    expect(position().y).toBeLessThan(3);
    expect(position().z).toBeGreaterThan(-180);
  });

  it('returns to the start on reset', () => {
    drive(2, { throttle: 1, steer: 1 });
    car.reset();
    expect(position().distanceTo(new Vector3().copy(TRACK_SPAWN.position))).toBeLessThan(0.001);
    expect(new Vector3().copy(car.body.linvel()).length()).toBe(0);
  });
});
