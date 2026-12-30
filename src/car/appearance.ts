import { readStored, writeStored } from '../settings';

export type Finish = 'gloss' | 'metallic' | 'matte';
export type Exhaust = 'twin' | 'quad' | 'titanium';
export type Spoiler = 'none' | 'lip' | 'wing';

/** Everything you can change in the garage. */
export interface Appearance {
  paint: number;
  finish: Finish;
  rims: number;
  /** Metres added to the normal height; negative = lower. */
  rideHeight: number;
  exhaust: Exhaust;
  spoiler: Spoiler;
  /** null = no neon. */
  neon: number | null;
  /** 0 = plain radio, 3 = the whole street hears it. */
  soundSystem: number;
}

export const DEFAULT_APPEARANCE: Appearance = {
  paint: 0xbc2a10, finish: 'gloss', rims: 0xd8dade, rideHeight: 0, exhaust: 'twin', spoiler: 'wing', neon: 0x18d5ff, soundSystem: 1,
};

const KEY = 'kontra.car';

export function loadAppearance(): Appearance {
  return { ...DEFAULT_APPEARANCE, ...readStored<Partial<Appearance>>(KEY) };
}

export function saveAppearance(appearance: Appearance): void {
  writeStored(KEY, appearance);
}
