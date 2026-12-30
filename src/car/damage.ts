/** Impacts softer than this (change of speed in m/s) do nothing. */
const HARMLESS = 3;
const DAMAGE_PER_SPEED = 0.018;
/** A wrecked engine still has this much power, so that you can limp away. */
const MIN_POWER = 0.5;

/** How broken the car is: 0 = like new, 1 = wrecked. */
export class Damage {
  level = 0;

  /** Share of engine power that is left. */
  get power(): number {
    return 1 - this.level * (1 - MIN_POWER);
  }

  get isWrecked(): boolean {
    return this.level >= 1;
  }

  /** Returns true when the impact was hard enough to count as a crash. */
  hit(speedChange: number): boolean {
    if (speedChange <= HARMLESS) return false;
    this.level = Math.min(1, this.level + (speedChange - HARMLESS) * DAMAGE_PER_SPEED);
    return true;
  }

  repair(): void {
    this.level = 0;
  }
}
