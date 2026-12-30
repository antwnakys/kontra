import { QUALITIES, type Quality } from './renderer';

const SECONDS = 6;
const TOO_SLOW_FPS = 42;

/** Lowers the quality by itself on slow computers, until the player picks one. */
export class QualityGuard {
  private time = 0;
  private frames = 0;
  private wait = 3;

  /** Returns a lower quality when the last seconds were too slow. */
  update(dt: number, current: Quality): Quality | null {
    // Loading and hidden tabs cause long frames that say nothing about speed.
    if (dt > 0.25) return null;
    if (this.wait > 0) {
      this.wait -= dt;
      return null;
    }
    this.time += dt;
    this.frames++;
    if (this.time < SECONDS) return null;
    const fps = this.frames / this.time;
    this.time = this.frames = 0;
    return fps < TOO_SLOW_FPS ? (QUALITIES[QUALITIES.indexOf(current) - 1] ?? null) : null;
  }
}
