import type { DriverControls } from './controls';

// We use event.code (the physical key), not event.key (the letter), so WASD
// keeps working when the keyboard layout is set to Greek.
const DRIVING_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight',
  'KeyG', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

export class Keyboard {
  private readonly held = new Set<string>();

  /** `actions` run once per key press, e.g. { KeyR: () => reset() }. */
  constructor(target: Window, actions: Record<string, () => void>, private readonly isPlaying: () => boolean) {
    target.addEventListener('keydown', (event) => {
      // Leave browser shortcuts such as Ctrl+R alone.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // In menus and forms the keyboard belongs to the page.
      if (!this.isPlaying() || document.querySelector('dialog[open]')) return;
      const action = actions[event.code];
      if (!action && !DRIVING_KEYS.has(event.code)) return;
      event.preventDefault();
      if (action && !event.repeat) action();
      this.held.add(event.code);
    });
    target.addEventListener('keyup', (event) => this.held.delete(event.code));
    // Keys released while another window has focus never send keyup.
    target.addEventListener('blur', () => this.held.clear());
  }

  /** Keys are on or off; DriverInput makes them smooth. */
  read(): DriverControls {
    const left = this.isHeld('KeyA', 'ArrowLeft');
    const right = this.isHeld('KeyD', 'ArrowRight');
    return {
      throttle: this.isHeld('KeyW', 'ArrowUp') ? 1 : 0,
      brake: this.isHeld('KeyS', 'ArrowDown') ? 1 : 0,
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      handbrake: this.held.has('Space'),
      nitro: this.isHeld('ShiftLeft', 'ShiftRight'),
    };
  }

  isHeld(...codes: string[]): boolean {
    return codes.some((code) => this.held.has(code));
  }
}
