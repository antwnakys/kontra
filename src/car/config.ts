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
  wheelXFront: number;
  wheelXRear: number;
  /** Distance from the car's centre to each axle. */
  axleZ: number;
  /** Where the suspension starts, relative to the box centre. */
  suspensionTopY: number;
  suspensionRest: number;
  suspensionStiffness: number;
  suspensionDamping: number;

  engineForce: number;
  /** Share of the engine force that goes to the front wheels. 0 = rear-wheel drive. */
  driveFrontShare: number;
  topSpeed: number;
  reverseTopSpeed: number;
  brakeForce: number;
  /** Slows the car when no pedal is pressed. */
  coastForce: number;
  /** Pulls the car back to its top speed after nitro, in newtons per m/s too fast. */
  overspeedDrag: number;

  nitroForce: number;
  nitroTopSpeed: number;
  /** Seconds that a full nitro tank lasts. */
  nitroDuration: number;
  /** Seconds of good drifting that fill an empty tank. */
  nitroRefillTime: number;

  /** Maximum tyre force as a multiple of the weight on that wheel. */
  gripFront: number;
  gripRear: number;
  /** How quickly tyres cancel sideways sliding, in 1/s. */
  gripResponse: number;

  /** Sideways rear grip while the handbrake is held, as a share of normal grip. */
  handbrakeGrip: number;
  handbrakeForce: number;
  /** Sideways rear grip while a drift is kept alive with the throttle. */
  driftGrip: number;
  /** Slip angle where the car starts to count as drifting. */
  driftEntryAngle: number;
  /** Seconds until grip is back: small slide without throttle / big slide on throttle. */
  gripRecoveryFast: number;
  gripRecoverySlow: number;
  /** How much rear grip a sudden throttle change takes away in a turn, 0..1. */
  throttleKick: number;
  /** 0 = you do all the counter-steering, 1 = the front wheels follow the slide. */
  counterSteerAssist: number;
  /** The car resists sliding further sideways than this. */
  maxSlipAngle: number;
  spinProtection: number;
  /** How strongly steering sets the drift angle, and how calmly it gets there. */
  driftControl: number;
  driftDamping: number;
  /** 0 = tyre forces act at the car's centre height (no body roll), 1 = at the ground. */
  rollInfluence: number;

  steerAngleLow: number;
  steerAngleHigh: number;
  /** Speed at which steering has narrowed to steerAngleHigh. */
  steerHighSpeed: number;
  /** Steering range during a drift. */
  steerAngleDrift: number;
  /** How fast the front wheels turn towards the target angle, in 1/s. */
  steerResponse: number;

  /** Keyboard only: how fast a held key builds up, in full travels per second. */
  steerRampIn: number;
  steerRampOut: number;
  pedalRampIn: number;
  pedalRampOut: number;
}

export const defaultCarConfig: CarConfig = {
  mass: 1200,
  halfExtents: { x: 0.88, y: 0.38, z: 2.05 },
  centerOfMassY: -0.2,
  angularDamping: 0.6,

  wheelRadius: 0.34,
  wheelXFront: 0.8,
  wheelXRear: 0.85,
  axleZ: 1.28,
  suspensionTopY: 0,
  suspensionRest: 0.42,
  suspensionStiffness: 47000,
  suspensionDamping: 4000,

  engineForce: 9500,
  driveFrontShare: 0,
  topSpeed: 52,
  reverseTopSpeed: 11,
  brakeForce: 13000,
  coastForce: 900,
  overspeedDrag: 400,

  nitroForce: 6500,
  nitroTopSpeed: 66,
  nitroDuration: 2.5,
  nitroRefillTime: 5,

  gripFront: 1.35,
  gripRear: 1.45,
  gripResponse: 14,

  handbrakeGrip: 0.3,
  handbrakeForce: 5500,
  driftGrip: 0.5,
  driftEntryAngle: 0.14,
  gripRecoveryFast: 0.4,
  gripRecoverySlow: 0.8,
  throttleKick: 0.7,
  counterSteerAssist: 0.7,
  maxSlipAngle: 0.76,
  spinProtection: 25,
  driftControl: 14,
  driftDamping: 5,
  rollInfluence: 0.35,

  steerAngleLow: 0.58,
  steerAngleHigh: 0.12,
  steerHighSpeed: 42,
  steerAngleDrift: 0.4,
  steerResponse: 14,

  steerRampIn: 4.5,
  steerRampOut: 8,
  pedalRampIn: 7,
  pedalRampOut: 10,
};
