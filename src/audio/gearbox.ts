import { MathUtils } from 'three';

/** Highest speed of each gear in m/s. Only for the sound; it does not affect driving. */
const GEAR_TOP_SPEEDS = [13, 22, 32, 43, 56, 72];
const IDLE_RPM = 950;
const MAX_RPM = 7400;

export class Gearbox {
  gear = 0;
  rpm = IDLE_RPM;

  update(speed: number, throttle: number, wheelspin: number, dt: number): void {
    const top = GEAR_TOP_SPEEDS[this.gear]!;
    const lowerTop = GEAR_TOP_SPEEDS[this.gear - 1] ?? 0;
    if (speed > top * 0.96 && this.gear < GEAR_TOP_SPEEDS.length - 1) this.gear++;
    // Well below the shift-up point, so it does not hunt between two gears.
    else if (speed < lowerTop * 0.78) this.gear--;

    const share = Math.min(speed / GEAR_TOP_SPEEDS[this.gear]!, 1);
    const rolling = IDLE_RPM + share * (MAX_RPM - IDLE_RPM);
    const revving = IDLE_RPM + throttle * 2200;
    const target = Math.max(rolling, revving) + wheelspin * throttle * 900;
    this.rpm = MathUtils.damp(this.rpm, Math.min(target, MAX_RPM), 14, dt);
  }

  /** 0 = idle, 1 = red line. */
  get revs(): number {
    return (this.rpm - IDLE_RPM) / (MAX_RPM - IDLE_RPM);
  }
}
