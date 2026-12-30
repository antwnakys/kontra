import * as THREE from 'three';
import type { CarConfig } from './config';
import type { Vehicle } from './vehicle';

/** Side profile of the body as [z, y] points; the nose is at negative z. */
const BODY_PROFILE: [number, number][] = [
  [-2.1, -0.24], [-2.12, 0.02], [-1.95, 0.16], [-0.85, 0.27],
  [2.0, 0.32], [2.1, 0.22], [2.08, -0.16],
];
const CABIN_PROFILE: [number, number][] = [
  [-0.85, 0.26], [-0.2, 0.74], [0.95, 0.76], [1.65, 0.31],
];

/** The car's looks. An original low-poly coupé made only from code. */
export class CarModel {
  readonly root = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];

  constructor(config: CarConfig) {
    const paint = new THREE.MeshStandardMaterial({
      color: 0xe2572b, roughness: 0.35, metalness: 0.2, flatShading: true,
    });
    const glass = new THREE.MeshStandardMaterial({
      color: 0x10151f, roughness: 0.15, metalness: 0.4, flatShading: true,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.8 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x33363f, roughness: 0.9 });

    this.add(extrudeProfile(BODY_PROFILE, 1.72), paint);
    this.add(extrudeProfile(CABIN_PROFILE, 1.36), glass);
    this.addBox(1.3, 0.05, 1.05, 0, 0.78, 0.38, paint); // roof
    this.addBox(1.6, 0.06, 0.3, 0, 0.62, 1.98, dark); // rear wing
    this.addBox(0.06, 0.3, 0.16, -0.6, 0.46, 1.95, dark);
    this.addBox(0.06, 0.3, 0.16, 0.6, 0.46, 1.95, dark);

    const headlight = new THREE.MeshBasicMaterial({ color: 0xfff3d0 });
    const taillight = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    for (const side of [-1, 1]) {
      this.addBox(0.4, 0.1, 0.06, side * 0.55, 0, -2.16, headlight);
      this.addBox(0.45, 0.09, 0.06, side * 0.53, 0.08, 2.15, taillight);
    }
    this.addHeadlightBeam();

    for (let i = 0; i < 4; i++) {
      const wheel = createWheel(config.wheelRadius, rubber);
      this.wheels.push(wheel);
      this.root.add(wheel);
    }
  }

  /** Copies the physics state onto the meshes. */
  update(vehicle: Vehicle, alpha: number): void {
    vehicle.interpolatePose(alpha, this.root.position, this.root.quaternion);
    vehicle.wheels.forEach((state, i) => {
      const wheel = this.wheels[i]!;
      wheel.position.copy(state.mount);
      wheel.position.y -= state.suspensionLength;
      // Turn first, then roll around the turned axle.
      wheel.rotation.set(-state.spin, state.isFront ? -vehicle.steerAngle : 0, 0, 'YXZ');
    });
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  private addBox(
    w: number, h: number, d: number,
    x: number, y: number, z: number,
    material: THREE.Material,
  ): void {
    this.add(new THREE.BoxGeometry(w, h, d), material).position.set(x, y, z);
  }

  private addHeadlightBeam(): void {
    const beam = new THREE.SpotLight(0xffeccc, 220, 60, 0.5, 0.7, 1.5);
    beam.position.set(0, 0.2, -2);
    beam.target.position.set(0, -1, -16);
    this.root.add(beam, beam.target);
  }
}

/** Turns a side profile into a solid body of the given width. */
function extrudeProfile(profile: [number, number][], width: number): THREE.BufferGeometry {
  // Shapes live in the XY plane; draw with x = -z, then turn it to face -Z.
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
  return new THREE.ExtrudeGeometry(shape, {
    depth: width - 0.12,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.06,
    bevelSegments: 1,
  })
    .translate(0, 0, -(width - 0.12) / 2)
    .rotateY(Math.PI / 2);
}

function createWheel(radius: number, tyreMaterial: THREE.Material): THREE.Group {
  const wheel = new THREE.Group();
  const tyre = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.26, 18).rotateZ(Math.PI / 2),
    tyreMaterial,
  );
  tyre.castShadow = true;
  const rimMaterial = new THREE.MeshStandardMaterial({ color: 0xc9ced8, roughness: 0.4 });
  wheel.add(tyre);
  // Flat spokes so you can see the wheel turning.
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, radius * 1.5, 0.07), rimMaterial);
    spoke.rotation.x = (i * Math.PI) / 3;
    wheel.add(spoke);
  }
  return wheel;
}
