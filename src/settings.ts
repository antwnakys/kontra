import type { Quality } from './render/renderer';
import type { WorldName } from './world/world';

export interface Settings {
  quality: Quality;
  /** True once the player picked a quality; then the game never changes it by itself. */
  qualityChosen: boolean;
  world: WorldName;
  muted: boolean;
  /** Nickname for playing with friends. */
  name: string;
}

const KEY = 'kontra.settings';
const DEFAULTS: Settings = { quality: 'medium', qualityChosen: false, world: 'athens', muted: false, name: '' };

/** Remembered on this device only. */
export function loadSettings(): Settings {
  return { ...DEFAULTS, ...readStored<Partial<Settings>>(KEY) };
}

export function saveSettings(settings: Settings): void {
  writeStored(KEY, settings);
}

export function readStored<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing may forbid storage; the game still works for this visit.
  }
}
