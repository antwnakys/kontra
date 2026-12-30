/**
 * Every number that decides how the car feels, in one place.
 * Units: metres, kilograms, seconds, newtons, radians.
 */
export interface CarConfig {
  mass: number;
  /** Half size of the collision box: x = width, y = height, z = length. */
  halfExtents: { x: number; y: number; z: number };
  /** Height of the centre of mass relative to the box centre. Lower = harder to flip. */
  centerOfMassY: number;
  angularDamping: number;

  wheelRadius: number;
  /** Sideways distance from the car's centre line to each wheel. */
  wheelX: number;
  /** Distance from the car's centre to each axle. */
  axleZ: number;
  /** Where the suspension starts, relative to the box centre. */
  suspensionTopY: number;
  suspensionRest: number;
  suspensionStiffness: number;
  suspensionDamping: number;

  engineForce: number;
  topSpeed: number;
  reverseTopSpeed: number;
  brakeForce: number;
  /** Slows the car when no pedal is pressed. */
  coastForce: number;

  /** Maximum tyre force as a multiple of the weight on that wheel. */
  gripFront: number;
  gripRear: number;
  /** How quickly tyres cancel sideways sliding, in 1/s. */
  gripResponse: number;
  /** Rear grip is multiplied by this while the handbrake is pulled. */
  handbrakeGrip: number;
  handbrakeForce: number;
  /** 0 = tyre forces act at the car's centre height (no body roll), 1 = at the ground. */
  rollInfluence: number;

  steerAngleLow: number;
  steerAngleHigh: number;
  /** Speed at which steering has narrowed to steerAngleHigh. */
  steerHighSpeed: number;
  /** How fast the front wheels turn towards the target angle, in 1/s. */
  steerResponse: number;
}

export const defaultCarConfig: CarConfig = {
  mass: 1200,
  halfExtents: { x: 0.88, y: 0.38, z: 2.05 },
  centerOfMassY: -0.2,
  angularDamping: 0.6,

  wheelRadius: 0.34,
  wheelX: 0.8,
  axleZ: 1.28,
  suspensionTopY: 0,
  suspensionRest: 0.42,
  suspensionStiffness: 47000,
  suspensionDamping: 4000,

  engineForce: 9500,
  topSpeed: 52,
  reverseTopSpeed: 11,
  brakeForce: 13000,
  coastForce: 900,

  gripFront: 1.35,
  gripRear: 1.45,
  gripResponse: 14,
  handbrakeGrip: 0.45,
  handbrakeForce: 5000,
  rollInfluence: 0.35,

  steerAngleLow: 0.58,
  steerAngleHigh: 0.12,
  steerHighSpeed: 42,
  steerResponse: 9,
};
