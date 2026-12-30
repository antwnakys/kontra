import { describe, expect, it } from 'vitest';
import { Gearbox } from '../src/audio/gearbox';
import { defaultCarConfig } from '../src/car/config';
import { NO_INPUT } from '../src/input/controls';
import { DriverInput } from '../src/input/driverInput';
import { shapeStick } from '../src/input/gamepad';
import { Score } from '../src/score/score';
import { formatConfig } from '../src/ui/debugPanel';

describe('driver input', () => {
  it('builds keys up smoothly and returns to the centre faster', () => {
    const input = new DriverInput(defaultCarConfig);
    const keys = { ...NO_INPUT, steer: 1, throttle: 1 };
    const first = input.update(keys, NO_INPUT, 0.05);
    expect(first.steer).toBeGreaterThan(0);
    expect(first.steer).toBeLessThan(0.5);
    for (let i = 0; i < 20; i++) input.update(keys, NO_INPUT, 0.05);
    expect(input.update(keys, NO_INPUT, 0.05)).toMatchObject({ steer: 1, throttle: 1 });
    expect(1 - input.update(NO_INPUT, NO_INPUT, 0.05).steer).toBeGreaterThan(first.steer);
  });

  it('passes analog values straight through and ignores stick noise', () => {
    const input = new DriverInput(defaultCarConfig);
    expect(input.update(NO_INPUT, { ...NO_INPUT, steer: -0.4, throttle: 0.3 }, 0.016)).toMatchObject({
      steer: -0.4, throttle: 0.3,
    });
    expect(shapeStick(0.08)).toBeCloseTo(0);
    expect(shapeStick(-1)).toBe(-1);
  });
});

describe('drift score', () => {
  it('raises the multiplier and banks the combo after a pause', () => {
    const score = new Score();
    for (let i = 0; i < 40; i++) score.update(true, 0.6, 20, 0.1);
    expect(score.multiplier).toBe(3);
    const combo = Math.round(score.combo);
    score.update(false, 0, 20, 0.5);
    expect(score.total).toBe(0);
    score.update(false, 0, 20, 1.2);
    expect(score.total).toBe(combo);
    expect(score.combo).toBe(0);
  });
});

it('tricks join the combo, and a crash loses it', () => {
  const score = new Score();
  score.trick('nearMiss', 100);
  score.trick('air', 100);
  expect(score.combo).toBe(300);
  score.breakCombo();
  expect(score.combo).toBe(0);
  score.update(false, 0, 20, 5);
  expect(score.total).toBe(0);
  expect(score.events.map(({ kind }) => kind)).toEqual(['nearMiss', 'air', 'lost']);
});

it('gearbox shifts up and down with speed', () => {
  const gearbox = new Gearbox();
  const gears: number[] = [];
  for (let speed = 0; speed < 60; speed += 0.1) {
    gearbox.update(speed, 1, 0, 0.02);
    gears.push(gearbox.gear);
  }
  expect(gears).toEqual([...gears].sort());
  expect(gearbox.gear).toBe(5);
  for (let i = 0; i < 100; i++) gearbox.update(0, 0, 0, 0.02);
  expect(gearbox.gear).toBe(0);
  expect(gearbox.rpm).toBeCloseTo(950, -1);
});

it('copied config contains every value', () => {
  const text = formatConfig(defaultCarConfig);
  for (const key of Object.keys(defaultCarConfig)) expect(text).toContain(`  ${key}: `);
});
