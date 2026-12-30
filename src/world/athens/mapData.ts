/** Shape of map.json, which scripts/fetch-map.py creates. Metres; x = east, z = south. */
export interface AthensMap {
  license: string;
  /** left, top, right, bottom */
  bounds: number[];
  roads: MapRoad[];
  buildings: MapBuilding[];
  crossings: { points: number[] }[];
  trees: number[][];
  tiles: Record<GroundKind, number[][][]>[];
}

export type GroundKind = 'road' | 'stone' | 'green' | 'pavement';
export type BuildingStyle = 'flats' | 'office' | 'neoclassical' | 'church' | 'landmark';

export interface MapRoad {
  from: number;
  to: number;
  name: string;
  width: number;
  oneWay: boolean;
  /** x, z, x, z, … */
  points: number[];
}

export interface MapBuilding {
  style: BuildingStyle;
  height: number;
  /** Outline, x, z, x, z, … */
  points: number[];
}

/** Loaded on demand, so the page itself opens quickly. */
export async function loadAthensMap(): Promise<AthensMap> {
  const file = await import('./map.json');
  return file.default as unknown as AthensMap;
}
