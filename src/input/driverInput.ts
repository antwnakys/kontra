import type { CarConfig } from '../car/config';
import { NO_INPUT, type DriverControls } from './controls';

/** Joins keyboard and gamepad, and turns on/off keys into smooth movement. */
export class DriverInput {
  private smooth: DriverControls = NO_INPUT;

  constructor(private readonly config: CarConfig) {}

  update(keys: DriverControls, pad: DriverControls, dt: number): DriverControls {
    const { steerRampIn, steerRampOut, pedalRampIn, pedalRampOut } = this.config;
    this.smooth = {
      throttle: ramp(this.smooth.throttle, keys.throttle, pedalRampIn, pedalRampOut, dt),
      brake: ramp(this.smooth.brake, keys.brake, pedalRampIn, pedalRampOut, dt),
      steer: ramp(this.smooth.steer, keys.steer, steerRampIn, steerRampOut, dt),
      handbrake: keys.handbrake,
      nitro: keys.nitro,
    };
    // Sticks and triggers are already smooth, so they pass straight through.
    const stronger = (a: number, b: number) => (Math.abs(b) > Math.abs(a) ? b : a);
    return {
      throttle: stronger(this.smooth.throttle, pad.throttle),
      brake: stronger(this.smooth.brake, pad.brake),
      steer: stronger(this.smooth.steer, pad.steer),
      handbrake: keys.handbrake || pad.handbrake,
      nitro: keys.nitro || pad.nitro,
    };
  }

  reset(): void {
    this.smooth = NO_INPUT;
  }
}

/** Moves towards the target: at rateIn away from zero, at rateOut back to zero. */
export function ramp(
  current: number, target: number, rateIn: number, rateOut: number, dt: number,
): number {
  const returning = current !== 0 && (target === 0 || Math.sign(target) !== Math.sign(current));
  const goal = returning ? 0 : target;
  const step = (returning || Math.abs(target) < Math.abs(current) ? rateOut : rateIn) * dt;
  return Math.abs(goal - current) <= step ? goal : current + Math.sign(goal - current) * step;
}
