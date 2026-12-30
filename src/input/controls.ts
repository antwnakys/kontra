/** What the driver wants. Keyboard, gamepad and touch all produce this same shape. */
export interface DriverControls {
  /** 0..1 */
  throttle: number;
  /** 0..1. Also reverses once the car has stopped. */
  brake: number;
  /** -1 = left, 1 = right */
  steer: number;
  handbrake: boolean;
}
