import type { DriverControls } from '../input/controls';
import type { CarConfig } from './config';

/** Slip angle that refills the tank at full speed, in radians. */
const BEST_REFILL_ANGLE = 0.5;
/** An empty tank needs this much before it fires again, so it does not stutter. */
const RESTART_LEVEL = 0.08;

export class NitroTank {
  /** 0 = empty, 1 = full. */
  level = 1;
  active = false;

  constructor(private readonly config: CarConfig) {}

  reset(): void {
    this.level = 1;
    this.active = false;
  }

  update(controls: DriverControls, slipAngle: number, speed: number, drifting: boolean, dt: number): void {
    const { nitro, handbrake, brake } = controls;
    const enough = this.active ? this.level > 0 : this.level > RESTART_LEVEL;
    this.active = nitro && enough && !handbrake && brake === 0;
    if (this.active) {
      this.level = Math.max(0, this.level - dt / this.config.nitroDuration);
    } else if (drifting && speed > 6) {
      const quality = Math.min(Math.abs(slipAngle) / BEST_REFILL_ANGLE, 1);
      this.level = Math.min(1, this.level + (quality * dt) / this.config.nitroRefillTime);
    }
  }

  /** Extra push in newtons; fades out towards the nitro top speed. */
  force(speed: number): number {
    if (!this.active) return 0;
    const { nitroForce, nitroTopSpeed } = this.config;
    return nitroForce * Math.max(0, 1 - (speed / nitroTopSpeed) ** 2);
  }
}
