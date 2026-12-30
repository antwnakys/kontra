import { expect, it } from 'vitest';
import { defaultCarConfig } from '../src/car/config';
import { NO_INPUT } from '../src/input/controls';
import { Simulation } from '../src/physics/simulation';
import { Driving } from '../src/play/driving';
import { createCarFrame } from '../src/play/carFrame';
import { loadWorld } from '../src/world/world';

const start = async () => {
  const world = await loadWorld('athens');
  const simulation = await Simulation.create();
  world.createColliders(simulation.world);
  return new Driving(simulation, world, { ...defaultCarConfig }, 12);
};

it('leaves you alone while you stand still: police wait at the kerb', async () => {
  const driving = await start();
  for (let i = 0; i < 30 * 30; i++) driving.update({ ...NO_INPUT, handbrake: true }, 1 / 30);
  expect(driving.police!.units.length).toBeGreaterThan(0);
  for (const { car } of driving.police!.units) expect(Math.abs(car.speed)).toBeLessThan(0.5);
  expect(driving.frame.heat).toBe(0);
  expect(driving.frame.damage).toBe(0);
});

it('continues at the same place and speed when a friend takes the wheel', async () => {
  const driving = await start();
  const frame = createCarFrame();
  frame.position.set(85, 0.7, -30);
  frame.velocity.set(0, 0, -18);
  Object.assign(frame, { damage: 0.4, total: 900, nitroLevel: 0.3 });
  driving.takeOver(frame);
  driving.update({ ...NO_INPUT, throttle: 1 }, 1 / 60);
  expect(driving.frame.position.distanceTo(frame.position)).toBeLessThan(1);
  expect(driving.frame.speed).toBeGreaterThan(17);
  expect(driving.frame).toMatchObject({ total: 900, nitroLevel: 0.3 });
  expect(driving.frame.damage).toBeCloseTo(0.4);
});

it('repairs a wreck and puts it back on the street', async () => {
  const driving = await start();
  driving.damage.level = 0.99;
  driving.vehicle.placeAt({ position: { x: 105, y: 0.7, z: -150 }, heading: 0 });
  driving.vehicle.body.setLinvel({ x: 0, y: 0, z: -45 }, true);
  const seen = new Set<string>();
  for (let i = 0; i < 60 * 6; i++) {
    driving.update({ ...NO_INPUT, throttle: 1 }, 1 / 60);
    for (const { type } of driving.events.splice(0)) seen.add(type);
  }
  expect([...seen]).toEqual(expect.arrayContaining(['crash', 'wrecked', 'repair']));
  expect(driving.frame.damage).toBeLessThan(0.9);
});
