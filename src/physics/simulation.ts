import RAPIER from '@dimforge/rapier3d-compat';

/** Physics always advances in steps of this size, whatever the screen's frame rate. */
export const FIXED_STEP = 1 / 120;

/** After a long pause (e.g. a hidden tab) we skip time instead of trying to catch up. */
const MAX_FRAME_TIME = 0.1;

export class Simulation {
  readonly world: RAPIER.World;
  private accumulator = 0;

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_STEP;
  }

  /** Rapier is WebAssembly and has to load before anything else can use it. */
  static async create(): Promise<Simulation> {
    await RAPIER.init();
    return new Simulation();
  }

  /** How much of the straight line between two points is free of walls, 0..1. */
  clearShare(from: RAPIER.Vector, to: RAPIER.Vector): number {
    const direction = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const hit = this.world.castRay(new RAPIER.Ray(from, direction), 1, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
    return hit?.timeOfImpact ?? 1;
  }

  /**
   * Runs as many fixed steps as fit in the elapsed time.
   * Returns how far we are into the next step (0..1), used to smooth rendering.
   */
  advance(frameTime: number, beforeStep: (dt: number) => void, afterStep: () => void): number {
    this.accumulator += Math.min(frameTime, MAX_FRAME_TIME);
    while (this.accumulator >= FIXED_STEP) {
      beforeStep(FIXED_STEP);
      this.world.step();
      afterStep();
      this.accumulator -= FIXED_STEP;
    }
    return this.accumulator / FIXED_STEP;
  }
}
