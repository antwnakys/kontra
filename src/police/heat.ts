export type Offence = 'furniture' | 'nearMiss' | 'hitCar' | 'hitPolice' | 'speeding';

const COST: Record<Offence, number> = {
  furniture: 6, nearMiss: 7, hitCar: 28, hitPolice: 40, speeding: 9,
};
/** Points needed for levels 1 to 5. */
const LEVELS = [40, 110, 210, 340, 500];
/** Offences count this much more when the police see them. */
const SEEN_FACTOR = 2;
/** Seconds out of sight before the police start to lose interest. */
const HIDE_TIME = 7;
const COOL_PER_SECOND = 17;

/** How badly the police want you. */
export class Heat {
  points = 0;
  private hidden = 0;

  get level(): number {
    return LEVELS.filter((needed) => this.points >= needed).length;
  }

  /** 0..1 while hiding: how close you are to being left alone for good. */
  get escaping(): number {
    return this.level > 0 ? Math.min(this.hidden / HIDE_TIME, 1) : 0;
  }

  report(offence: Offence, seen: boolean): void {
    this.points = Math.min(this.points + COST[offence] * (seen ? SEEN_FACTOR : 1), LEVELS.at(-1)! + 120);
  }

  /** Returns true at the moment you have shaken off the police completely. */
  update(seen: boolean, dt: number): boolean {
    const before = this.level;
    this.hidden = seen ? 0 : this.hidden + dt;
    if (this.hidden > HIDE_TIME || before === 0) {
      this.points = Math.max(0, this.points - COOL_PER_SECOND * dt * (before === 0 ? 0.15 : 1));
    }
    return before > 0 && this.level === 0;
  }

  clear(): void {
    this.points = this.hidden = 0;
  }
}
