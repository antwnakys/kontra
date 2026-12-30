import * as THREE from 'three';
import { paintTexture } from '../world/textures';
import { AI_KINDS, type AiKind, type AiPose } from './aiCar';
import { createCarShape } from './carShapes';

const MAX_PER_KIND = 32;

interface KindMeshes {
  body: THREE.InstancedMesh;
  lights: THREE.InstancedMesh;
}

/** Draws all traffic and police cars from their poses, a few draw calls in total. */
export class FleetView {
  readonly group = new THREE.Group();
  private readonly kinds = new Map<AiKind, KindMeshes>();
  private readonly beams: THREE.InstancedMesh;
  private readonly brakes: THREE.InstancedMesh;
  private readonly sirens: THREE.InstancedMesh;
  private readonly shadows: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  private time = 0;

  constructor() {
    const paint = new THREE.MeshLambertMaterial({ vertexColors: true });
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.4, 2.4, 2.4) });
    for (const kind of AI_KINDS) {
      const shape = createCarShape(kind);
      const meshes = { body: this.createMesh(shape.body, paint), lights: this.createMesh(shape.lights, glow) };
      meshes.body.castShadow = true;
      this.kinds.set(kind, meshes);
    }
    const additive = (map: THREE.Texture | null, color: number, opacity: number) =>
      new THREE.MeshBasicMaterial({ map, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.beams = this.createMesh(
      new THREE.PlaneGeometry(4.6, 11).rotateX(-Math.PI / 2).translate(0, 0.05, -7.6),
      additive(createBeamTexture(), 0xffe9c0, 0.4),
    );
    this.brakes = this.createMesh(
      new THREE.BoxGeometry(1.5, 0.13, 0.05).translate(0, 0.74, 2.26), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.12, 0.05) }),
    );
    this.sirens = this.createMesh(
      new THREE.BoxGeometry(0.48, 0.15, 0.24).translate(0, 1.6, 0.3), new THREE.MeshBasicMaterial(),
    );
    this.shadows = this.createMesh(
      new THREE.PlaneGeometry(2.7, 5).rotateX(-Math.PI / 2).translate(0, 0.035, 0),
      new THREE.MeshBasicMaterial({ color: 0x000000, map: null, alphaMap: createBlobTexture(), transparent: true, opacity: 0.75, depthWrite: false }),
    );
  }

  update(poses: AiPose[], dt: number): void {
    this.time += dt;
    const counts = new Map<AiKind, number>();
    let brakes = 0;
    let sirens = 0;
    poses.forEach((pose, i) => {
      const { kind, x, z, heading } = pose;
      const index = counts.get(kind) ?? 0;
      if (index >= MAX_PER_KIND) return;
      counts.set(kind, index + 1);
      const { body, lights } = this.kinds.get(kind)!;
      this.matrix.makeRotationY(heading).setPosition(x, 0, z);
      body.setMatrixAt(index, this.matrix);
      body.setColorAt(index, this.color.set(pose.color));
      lights.setMatrixAt(index, this.matrix);
      if (i < MAX_PER_KIND) {
        this.beams.setMatrixAt(i, this.matrix);
        this.shadows.setMatrixAt(i, this.matrix);
      }
      if (pose.braking && brakes < MAX_PER_KIND) this.brakes.setMatrixAt(brakes++, this.matrix);
      if (kind === 'police' && sirens + 1 < MAX_PER_KIND) {
        for (const side of [-1, 1]) {
          const flash = pose.siren && Math.sin(this.time * 17 + pose.id * 2 + (side > 0 ? Math.PI : 0)) > 0;
          const [r, g, b] = side > 0 ? [5, 0.15, 0.1] : [0.15, 0.5, 6];
          const level = flash ? 1 : 0.05;
          this.matrix.makeRotationY(heading).setPosition(x + Math.cos(heading) * side * 0.28, 0, z - Math.sin(heading) * side * 0.28);
          this.sirens.setMatrixAt(sirens, this.matrix);
          this.sirens.setColorAt(sirens++, this.color.setRGB(r! * level, g! * level, b! * level));
        }
      }
    });
    for (const [kind, { body, lights }] of this.kinds) {
      finish(body, counts.get(kind) ?? 0);
      finish(lights, counts.get(kind) ?? 0);
    }
    finish(this.beams, Math.min(poses.length, MAX_PER_KIND));
    finish(this.shadows, Math.min(poses.length, MAX_PER_KIND));
    finish(this.brakes, brakes);
    finish(this.sirens, sirens);
  }

  private createMesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, MAX_PER_KIND);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    // The cars move all the time, so a fixed bounding volume would be wrong.
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }
}

function finish(mesh: THREE.InstancedMesh, count: number): void {
  mesh.count = count;
  mesh.visible = count > 0;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function createBeamTexture(): THREE.CanvasTexture {
  return paintTexture(64, 128, (context) => {
    context.fillStyle = '#000';
    context.fillRect(0, 0, 64, 128);
    const gradient = context.createRadialGradient(32, 118, 0, 32, 96, 84);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(0.35, '#666');
    gradient.addColorStop(1, '#000');
    context.fillStyle = gradient;
    context.beginPath();
    context.ellipse(32, 66, 31, 62, 0, 0, Math.PI * 2);
    context.filter = 'blur(5px)';
    context.fill();
  });
}

function createBlobTexture(): THREE.CanvasTexture {
  return paintTexture(64, 128, (context) => {
    context.fillStyle = '#000';
    context.fillRect(0, 0, 64, 128);
    context.filter = 'blur(7px)';
    context.fillStyle = '#fff';
    context.fillRect(13, 14, 38, 100);
  });
}
