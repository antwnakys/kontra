import { NO_INPUT, type DriverControls } from './controls';

/** Sticks never rest at exactly zero, so ignore tiny values. */
const DEAD_ZONE = 0.12;

/** Button numbers of the browser's "standard" gamepad layout. */
const BUTTON = { south: 0, east: 1, rightBumper: 5, leftTrigger: 6, rightTrigger: 7, start: 9 };

export class GamepadInput {
  private startHeld = false;

  constructor(private readonly onReset: () => void) {}

  /** Call once per frame: browsers do not send events for gamepads. */
  read(): DriverControls {
    const pad = navigator.getGamepads?.().find((candidate) => candidate?.connected);
    if (!pad) return NO_INPUT;
    const value = (index: number) => pad.buttons[index]?.value ?? 0;
    const pressed = (index: number) => pad.buttons[index]?.pressed ?? false;

    const start = pressed(BUTTON.start);
    if (start && !this.startHeld) this.onReset();
    this.startHeld = start;

    return {
      throttle: value(BUTTON.rightTrigger),
      brake: value(BUTTON.leftTrigger),
      steer: shapeStick(pad.axes[0] ?? 0),
      handbrake: pressed(BUTTON.south),
      nitro: pressed(BUTTON.east) || pressed(BUTTON.rightBumper),
    };
  }
}

/** Removes the dead zone and makes small movements finer. */
export function shapeStick(raw: number): number {
  const size = Math.max(0, Math.abs(raw) - DEAD_ZONE) / (1 - DEAD_ZONE);
  return Math.sign(raw) * Math.min(size, 1) ** 1.5;
}
