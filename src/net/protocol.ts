import { Quaternion, Vector3 } from 'three';
import type { Appearance } from '../car/appearance';
import { createCarFrame, type CarFrame } from '../play/carFrame';
import type { DriveEvent } from '../play/driving';
import { AI_KINDS, type AiPose } from '../traffic/aiCar';

/** Everything players send each other. */
export interface Messages {
  /** Driver, 20 times per second. */
  state: { time: number; car: number[]; ai: number[][] };
  /** Driver, when something happens. */
  event: DriveEvent;
  /** Driver, when somebody joins or changes something: what they missed. */
  sync: SharedState;
  waypoint: Waypoint | null;
  radio: number;
  nitro: boolean;
  horn: boolean;
  emote: number;
  look: [yaw: number, pitch: number];
  swapAsk: { to: string };
  swapYes: { to: string; seat: number };
}

export interface Waypoint {
  x: number;
  z: number;
}

export interface SharedState {
  appearance: Appearance;
  radio: number;
  waypoint: Waypoint | null;
  /** Crashes since the last repair, so that late joiners see the same dents. */
  dents: { direction: [number, number, number]; strength: number }[];
}

/** More cars than any real game sends. */
const MAX_AI = 60;

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Packs a frame into plain numbers: small messages arrive faster. */
export function encodeCar(frame: CarFrame): number[] {
  const { position: p, rotation: q, velocity: v } = frame;
  const flags = [frame.grounded, frame.drifting, frame.braking, frame.reversing, frame.nitroActive]
    .reduce((sum, on, i) => sum + (on ? 1 << i : 0), 0);
  return [
    ...[p.x, p.y, p.z].map((value) => round(value, 3)),
    ...[q.x, q.y, q.z, q.w].map((value) => round(value, 4)),
    ...[v.x, v.y, v.z, frame.speed, frame.forwardSpeed].map((value) => round(value, 2)),
    ...[frame.slipAngle, frame.steerAngle, frame.throttle, ...frame.suspension, frame.skid].map((value) => round(value, 3)),
    flags,
    ...[frame.nitroLevel, frame.damage, frame.heat, frame.escaping, frame.arrest].map((value) => round(value, 2)),
    frame.total, Math.round(frame.combo), frame.multiplier,
  ];
}

export function decodeCar(data: number[]): CarFrame {
  const read = data[Symbol.iterator]();
  const next = () => {
    const { value } = read.next();
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Broken car state');
    return value;
  };
  const frame = createCarFrame();
  frame.position = new Vector3(next(), next(), next());
  frame.rotation = new Quaternion(next(), next(), next(), next()).normalize();
  frame.velocity = new Vector3(next(), next(), next());
  frame.speed = next();
  frame.forwardSpeed = next();
  frame.slipAngle = next();
  frame.steerAngle = next();
  frame.throttle = next();
  frame.suspension = [next(), next(), next(), next()];
  frame.skid = next();
  const flags = next();
  const flag = (i: number) => (flags & (1 << i)) !== 0;
  frame.grounded = flag(0);
  frame.drifting = flag(1);
  frame.braking = flag(2);
  frame.reversing = flag(3);
  frame.nitroActive = flag(4);
  frame.nitroLevel = next();
  frame.damage = next();
  frame.heat = next();
  frame.escaping = next();
  frame.arrest = next();
  frame.total = next();
  frame.combo = next();
  frame.multiplier = next();
  return frame;
}

export function encodeAi(poses: AiPose[]): number[][] {
  return poses.map(({ id, kind, color, x, z, heading, braking, siren }) => [
    id, AI_KINDS.indexOf(kind), color, round(x, 2), round(z, 2), round(heading, 3), (braking ? 1 : 0) + (siren ? 2 : 0),
  ]);
}

export function decodeAi(data: number[][]): AiPose[] {
  return data.slice(0, MAX_AI).map(([id, kind, color, x, z, heading, flags]) => ({
    id: id!, kind: AI_KINDS[kind!] ?? 'sedan', color: color!, x: x!, z: z!, heading: heading!,
    braking: (flags! & 1) !== 0, siren: (flags! & 2) !== 0,
  }));
}
