import type { DriverControls } from '../input/controls';
import { REVERSE_THRESHOLD } from './vehicle';

export interface LightState {
  braking: boolean;
  reversing: boolean;
}

/** Which lights are on. Mirrors how the pedals work in vehicle.ts. */
export function lightState(controls: DriverControls, forwardSpeed: number): LightState {
  const { throttle, brake, handbrake } = controls;
  const pedalReverses = brake > 0 && throttle === 0 && forwardSpeed <= REVERSE_THRESHOLD;
  const throttleBrakes = throttle > 0 && brake === 0 && forwardSpeed < -REVERSE_THRESHOLD;
  return {
    braking: handbrake || throttleBrakes || (brake > 0 && !pedalReverses),
    reversing: pedalReverses || forwardSpeed < -REVERSE_THRESHOLD,
  };
}
