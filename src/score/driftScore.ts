/** Seconds you may drive straight before the combo ends. */
const GRACE_TIME = 1.3;
/** Every so many seconds of drifting add 1 to the multiplier. */
const SECONDS_PER_STEP = 1.5;
const MAX_MULTIPLIER = 8;

export class DriftScore {
  /** Points already safe. */
  total = 0;
  /** Points of the running combo; added to the total when it ends. */
  combo = 0;
  multiplier = 1;
  private driftTime = 0;
  private grace = 0;

  /** slipAngle in radians, speed in m/s. */
  update(drifting: boolean, slipAngle: number, speed: number, dt: number): void {
    if (drifting) {
      const degrees = (Math.abs(slipAngle) * 180) / Math.PI;
      this.driftTime += dt;
      this.multiplier = Math.min(1 + Math.floor(this.driftTime / SECONDS_PER_STEP), MAX_MULTIPLIER);
      this.combo += degrees * speed * 0.4 * this.multiplier * dt;
      this.grace = GRACE_TIME;
    } else if (this.combo > 0) {
      this.grace -= dt;
      if (this.grace <= 0) {
        this.total += Math.round(this.combo);
        this.cancelCombo();
      }
    }
  }

  /** Drops the running combo without scoring it. */
  cancelCombo(): void {
    this.combo = 0;
    this.multiplier = 1;
    this.driftTime = 0;
    this.grace = 0;
  }
}
