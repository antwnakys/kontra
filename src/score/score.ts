/** Seconds you may drive without tricks before the combo ends. */
const GRACE_TIME = 1.6;
/** Every so many seconds of drifting add 1 to the multiplier. */
const SECONDS_PER_STEP = 1.5;
const MAX_MULTIPLIER = 8;

export type Trick = 'nearMiss' | 'air' | 'knock' | 'waypoint' | 'escape';

export interface ScoreEvent {
  kind: Trick | 'banked' | 'lost';
  points: number;
}

/** Drift points, single tricks, and the combo that joins them. */
export class Score {
  /** Points already safe. */
  total = 0;
  /** Points of the running combo; added to the total when it ends. */
  combo = 0;
  multiplier = 1;
  /** What just happened, for the HUD. The reader empties it. */
  readonly events: ScoreEvent[] = [];
  private driftTime = 0;
  private tricks = 0;
  private grace = 0;

  /** slipAngle in radians, speed in m/s. */
  update(drifting: boolean, slipAngle: number, speed: number, dt: number): void {
    if (drifting) {
      const degrees = (Math.abs(slipAngle) * 180) / Math.PI;
      this.driftTime += dt;
      this.updateMultiplier();
      this.combo += degrees * speed * 0.4 * this.multiplier * dt;
      this.grace = GRACE_TIME;
    } else if (this.combo > 0) {
      this.grace -= dt;
      if (this.grace <= 0) this.bank();
    }
  }

  /** A single trick: joins the combo and keeps it alive. */
  trick(kind: Trick, points: number): void {
    this.tricks++;
    this.updateMultiplier();
    const earned = Math.round(points * this.multiplier);
    this.combo += earned;
    this.grace = GRACE_TIME;
    this.events.push({ kind, points: earned });
  }

  /** A crash: the running combo is gone. */
  breakCombo(): void {
    if (this.combo >= 1) this.events.push({ kind: 'lost', points: Math.round(this.combo) });
    this.clearCombo();
  }

  /** The police take part of the points. Returns how many. */
  fine(share: number): number {
    const points = Math.round(this.total * share);
    this.total -= points;
    return points;
  }

  private bank(): void {
    const points = Math.round(this.combo);
    this.total += points;
    this.events.push({ kind: 'banked', points });
    this.clearCombo();
  }

  private updateMultiplier(): void {
    const steps = Math.floor(this.driftTime / SECONDS_PER_STEP) + Math.floor(this.tricks / 2);
    this.multiplier = Math.min(1 + steps, MAX_MULTIPLIER);
  }

  private clearCombo(): void {
    this.combo = 0;
    this.multiplier = 1;
    this.driftTime = this.tricks = this.grace = 0;
  }
}
