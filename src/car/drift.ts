import { MathUtils } from 'three';
import type { DriverControls } from '../input/controls';
import type { CarConfig } from './config';

/** Seconds for the rear to let go after the handbrake or a kick. */
const RELEASE_TIME = 0.1;
/** Seconds over which a throttle change still counts as "sudden". */
const KICK_MEMORY = 0.45;

/**
 * Remembers whether the rear tyres are gripping or sliding.
 *
 * rearGrip drops quickly when something breaks traction, and comes back slowly.
 * That delay is what lets a drift live on after the handbrake is released.
 */
export class DriftModel {
  /** Sideways grip of the rear tyres: 1 = normal, lower = sliding. */
  rearGrip = 1;
  isDrifting = false;
  private usualThrottle = 0;

  constructor(private readonly config: CarConfig) {}

  /** 0 = normal driving, 1 = full drift. */
  get amount(): number {
    return MathUtils.clamp((1 - this.rearGrip) / Math.max(0.05, 1 - this.config.driftGrip), 0, 1);
  }

  reset(): void {
    this.rearGrip = 1;
    this.isDrifting = false;
    this.usualThrottle = 0;
  }

  update(controls: DriverControls, slipAngle: number, speed: number, dt: number): void {
    const { config } = this;
    const { throttle, handbrake, steer } = controls;
    const slip = Math.abs(slipAngle);
    const bigSlide = MathUtils.smoothstep(slip, config.driftEntryAngle, config.driftEntryAngle * 2.5);

    // Throttle keeps a slide alive, but only once there is a slide.
    let target = MathUtils.lerp(1, config.driftGrip, bigSlide * throttle);

    // Stamping on the throttle or lifting off in a turn unsettles the rear.
    const change = Math.abs(throttle - this.usualThrottle);
    this.usualThrottle = MathUtils.damp(this.usualThrottle, throttle, 1 / KICK_MEMORY, dt);
    const kick = change * Math.abs(steer) * MathUtils.smoothstep(speed, 7, 13) * config.throttleKick;
    target = Math.min(target, 1 - kick * (1 - config.handbrakeGrip));

    if (handbrake) target = config.handbrakeGrip;

    if (target < this.rearGrip) {
      this.rearGrip = Math.max(target, this.rearGrip - dt / RELEASE_TIME);
    } else {
      const time = MathUtils.lerp(
        config.gripRecoveryFast, config.gripRecoverySlow, (bigSlide + throttle) / 2,
      );
      const step = ((1 - config.handbrakeGrip) * dt) / Math.max(time, 0.01);
      this.rearGrip = Math.min(target, this.rearGrip + step);
    }
    this.isDrifting = speed > 6 && slip > config.driftEntryAngle && slip < 2;
  }
}

