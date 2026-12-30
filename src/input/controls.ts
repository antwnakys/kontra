/** What the driver wants. Keyboard and gamepad (later touch) produce this same shape. */
export interface DriverControls {
  /** 0..1 */
  throttle: number;
  /** 0..1. Also reverses once the car has stopped. */
  brake: number;
  /** -1 = left, 1 = right */
  steer: number;
  handbrake: boolean;
  nitro: boolean;
}

export const NO_INPUT: DriverControls = {
  throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false,
};
