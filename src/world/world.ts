import type RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import type { SpawnPoint } from '../car/vehicle';
import type { Knockables } from './knockables';
import type { RoadNetwork } from './roadNetwork';

export type WorldName = 'athens' | 'track';

/** What every place to drive in offers to the game. */
export interface GameWorld {
  name: WorldName;
  spawn: SpawnPoint;
  /** left, top, right, bottom in metres */
  bounds: number[];
  /** Null on the test track. */
  roads: RoadNetwork | null;
  lamps: { x: number; z: number }[];
  createColliders(world: RAPIER.World): void;
  createVisuals(scene: THREE.Scene, detailed: boolean): Knockables | null;
}

export async function loadWorld(name: WorldName): Promise<GameWorld> {
  if (name === 'track') return (await import('./testTrack')).createTrackWorld();
  return (await import('./athens/athensWorld')).createAthensWorld();
}
