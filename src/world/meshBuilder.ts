import * as THREE from 'three';

/** Collects many small faces into one mesh, so they need a single draw call. */
export class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  get isEmpty(): boolean {
    return this.indices.length === 0;
  }

  /** Corners in order around the face, counter-clockwise when seen from outside. */
  quad(corners: number[][], normal: number[], uvs: number[], colors: number[][]): void {
    const first = this.positions.length / 3;
    corners.forEach((corner, i) => {
      this.positions.push(...corner);
      this.normals.push(...normal);
      this.colors.push(...(colors[i] ?? colors[0]!));
    });
    this.uvs.push(...uvs);
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  /** A flat, upward-facing area. Rings are x, z, x, z, …; the first is the outline, the rest holes. */
  area(rings: number[][], y: number, metresPerTexture: number, color: number[]): void {
    const [outline, ...holes] = rings.map((ring) => {
      const points: THREE.Vector2[] = [];
      for (let i = 0; i < ring.length; i += 2) points.push(new THREE.Vector2(ring[i]!, ring[i + 1]!));
      return points;
    });
    const first = this.positions.length / 3;
    for (const { x, y: z } of [outline!, ...holes].flat()) {
      this.positions.push(x, y, z);
      this.normals.push(0, 1, 0);
      this.uvs.push(x / metresPerTexture, z / metresPerTexture);
      this.colors.push(...color);
    }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outline!, holes) as number[][]) {
      // Pick the winding that faces up.
      const at = (i: number) => [this.positions[(first + i) * 3]!, this.positions[(first + i) * 3 + 2]!];
      const [ax, az] = at(a!) as [number, number];
      const [bx, bz] = at(b!) as [number, number];
      const [cx, cz] = at(c!) as [number, number];
      const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 0;
      this.indices.push(first + a!, first + (up ? b! : c!), first + (up ? c! : b!));
    }
  }

  build(material: THREE.Material): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    return new THREE.Mesh(geometry, material);
  }
}

/** One object drawn at many places. */
export function createInstances(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  matrices: THREE.Matrix4[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  mesh.computeBoundingSphere();
  return mesh;
}

/** The same, split into squares so that whatever is out of view is skipped. */
export function createChunkedInstances(
  geometry: THREE.BufferGeometry, material: THREE.Material, matrices: THREE.Matrix4[], chunk = 160,
): THREE.Group {
  const chunks = new Map<string, THREE.Matrix4[]>();
  for (const matrix of matrices) {
    const key = `${Math.floor(matrix.elements[12]! / chunk)},${Math.floor(matrix.elements[14]! / chunk)}`;
    if (!chunks.has(key)) chunks.set(key, []);
    chunks.get(key)!.push(matrix);
  }
  const group = new THREE.Group();
  for (const members of chunks.values()) group.add(createInstances(geometry, material, members));
  return group;
}
