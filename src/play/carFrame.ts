import { Quaternion, Vector3 } from 'three';

/**
 * Everything the screen, the sound and the HUD need to know about the car at
 * one moment. The driver makes it from the physics; passengers receive it.
 */
export interface CarFrame {
  position: Vector3;
  rotation: Quaternion;
  velocity: Vector3;
  speed: number;
  forwardSpeed: number;
  slipAngle: number;
  steerAngle: number;
  throttle: number;
  /** Suspension length per wheel: front left, front right, rear left, rear right. */
  suspension: number[];
  grounded: boolean;
  /** Rear tyre sliding, 0..1. */
  skid: number;
  drifting: boolean;
  braking: boolean;
  reversing: boolean;
  nitroActive: boolean;
  nitroLevel: number;
  damage: number;
  heat: number;
  escaping: number;
  arrest: number;
  total: number;
  combo: number;
  multiplier: number;
}

export function createCarFrame(): CarFrame {
  return {
    position: new Vector3(), rotation: new Quaternion(), velocity: new Vector3(),
    speed: 0, forwardSpeed: 0, slipAngle: 0, steerAngle: 0, throttle: 0,
    suspension: [0.36, 0.36, 0.36, 0.36], grounded: true, skid: 0,
    drifting: false, braking: false, reversing: false, nitroActive: false, nitroLevel: 1,
    damage: 0, heat: 0, escaping: 0, arrest: 0, total: 0, combo: 0, multiplier: 1,
  };
}

/** Direction the car points; 0 faces -Z. */
export function headingOf({ x, y, z, w }: { x: number; y: number; z: number; w: number }): number {
  return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
}
