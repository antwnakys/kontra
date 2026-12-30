import { describe, expect, it } from 'vitest';
import { lightState } from '../src/car/lights';
import type { DriverControls } from '../src/input/controls';

const IDLE: DriverControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };

describe('car lights', () => {
  it.each([
    ['rolling', {}, 20, false, false],
    ['braking', { brake: 1 }, 20, true, false],
    ['pressing both pedals', { brake: 1, throttle: 1 }, 0, true, false],
    ['handbrake', { handbrake: true }, 20, true, false],
    ['reversing', { brake: 1 }, -5, false, true],
    ['throttle while rolling backwards', { throttle: 1 }, -5, true, true],
  ])('%s', (_name, controls, speed, braking, reversing) => {
    expect(lightState({ ...IDLE, ...controls }, speed)).toEqual({ braking, reversing });
  });
});
