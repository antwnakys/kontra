import type { AiPose } from '../traffic/aiCar';
import type { Player } from '../traffic/traffic';

const MIN_SPEED = 14;
/** Distance between the car centres, measured sideways and lengthwise. */
const SIDE = 2.75;
const ALONG = 3.4;
const COOLDOWN = 3;

interface Pass {
  closest: number;
  touched: boolean;
}

/** Notices when you pass another car closely without touching it. */
export class NearMisses {
  private readonly passes = new Map<number, Pass>();
  private readonly resting = new Map<number, number>();

  /** Returns how close each finished pass was: 0 = just inside the limit, 1 = paint to paint. */
  update(player: Player, cars: AiPose[], crashed: boolean, dt: number): number[] {
    for (const [id, time] of this.resting) {
      if (time <= dt) this.resting.delete(id);
      else this.resting.set(id, time - dt);
    }
    const result: number[] = [];
    const seen = new Set<number>();
    for (const { id, x, z } of cars) {
      const dx = x - player.x;
      const dz = z - player.z;
      const side = Math.abs(dx * Math.cos(player.heading) - dz * Math.sin(player.heading));
      const along = Math.abs(dx * Math.sin(player.heading) + dz * Math.cos(player.heading));
      if (side > SIDE || along > ALONG) continue;
      seen.add(id);
      const pass = this.passes.get(id) ?? { closest: side, touched: false };
      pass.closest = Math.min(pass.closest, side);
      pass.touched ||= crashed;
      this.passes.set(id, pass);
    }
    for (const [id, { closest, touched }] of this.passes) {
      if (seen.has(id)) continue;
      this.passes.delete(id);
      if (touched || player.speed < MIN_SPEED || this.resting.has(id)) continue;
      this.resting.set(id, COOLDOWN);
      result.push(Math.min(1, (SIDE - closest) / (SIDE - 1.75)));
    }
    return result;
  }
}
