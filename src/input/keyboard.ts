import type { DriverControls } from './controls';

// We use event.code (the physical key), not event.key (the letter), so WASD
// keeps working when the keyboard layout is set to Greek.
const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'Space',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

export class Keyboard {
  private readonly held = new Set<string>();
  private resetRequested = false;

  constructor(target: Window) {
    target.addEventListener('keydown', (event) => {
      // Leave browser shortcuts such as Ctrl+R alone.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!GAME_KEYS.has(event.code)) return;
      event.preventDefault();
      if (event.code === 'KeyR' && !event.repeat) this.resetRequested = true;
      this.held.add(event.code);
    });
    target.addEventListener('keyup', (event) => this.held.delete(event.code));
    // Keys released while another window has focus never send keyup.
    target.addEventListener('blur', () => this.held.clear());
  }

  read(): DriverControls {
    const left = this.isHeld('KeyA', 'ArrowLeft');
    const right = this.isHeld('KeyD', 'ArrowRight');
    return {
      throttle: this.isHeld('KeyW', 'ArrowUp') ? 1 : 0,
      brake: this.isHeld('KeyS', 'ArrowDown') ? 1 : 0,
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      handbrake: this.held.has('Space'),
    };
  }

  /** True once per press of R. */
  takeReset(): boolean {
    const requested = this.resetRequested;
    this.resetRequested = false;
    return requested;
  }

  private isHeld(...codes: string[]): boolean {
    return codes.some((code) => this.held.has(code));
  }
}
