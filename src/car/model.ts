import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Dashboard } from './dashboard';
import { Dents } from './dents';
import { addSurfaceParts, type SurfaceParts } from './surfaceParts';
import { createTuningParts, type TuningParts } from './tuningParts';
import type { CarFrame } from '../play/carFrame';
import type { Appearance, Finish } from './appearance';
import type { CarConfig } from './config';

/** How far the steering wheel turns compared to the front wheels. */
const STEERING_RATIO = 4;
/** Rear tyres are this much wider than the front ones. Only for looks. */
const REAR_TYRE_WIDTH = 1.4;
const SHADOW_MATERIALS = new Set(['paint', 'trim', 'glass', 'tyre', 'tread']);

interface WheelObject {
  /** Moves with the suspension and turns with the steering. */
  hub: THREE.Group;
  /** Rim, tyre and brake disc: the parts that roll. */
  rolling: THREE.Object3D;
}

/**
 * The car's looks. The body comes from public/models/car.glb (see
 * scripts/build-car.mjs), the bolt-on parts from tuningParts.ts.
 */
export class CarModel {
  readonly root = new THREE.Group();
  private readonly wheels: WheelObject[];
  private readonly steeringWheel: THREE.Object3D;
  private readonly steeringRest: THREE.Quaternion;
  private readonly turn = new THREE.Quaternion();
  private readonly paint: THREE.MeshPhysicalMaterial;
  private readonly rim: THREE.MeshStandardMaterial;
  /** How far the wheels have rolled, in radians. */
  private spin = 0;
  private readonly taillight: THREE.MeshStandardMaterial;
  private readonly surface: SurfaceParts;
  private readonly tuning: TuningParts;
  private readonly dashboard: Dashboard;
  private readonly dents: Dents;

  static async load(): Promise<CarModel> {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/car.glb`);
    return new CarModel(gltf.scene);
  }

  private constructor(scene: THREE.Group) {
    const materials = prepareMaterials(scene);
    this.taillight = requireMaterial(materials, 'taillight');
    this.paint = requireMaterial(materials, 'paint') as THREE.MeshPhysicalMaterial;
    this.rim = requireMaterial(materials, 'rimDark');
    requireMaterial(materials, 'headlight').emissiveIntensity = 3;

    this.steeringWheel = requireObject(scene, 'steeringWheel');
    this.steeringRest = this.steeringWheel.quaternion.clone();
    const body = requireObject(scene, 'body');
    this.root.add(body, this.steeringWheel);
    this.root.updateMatrixWorld(true);
    this.surface = addSurfaceParts(this.root, findPaintedMesh(body));

    // Same order as Vehicle.wheels: front left, front right, rear left, rear right.
    this.wheels = ['L', 'R', 'L', 'R'].map((side, i) => {
      const hub = new THREE.Group();
      const rolling = requireObject(scene, `wheel${side}`).clone();
      hub.add(rolling, requireObject(scene, `caliper${side}`).clone());
      if (i >= 2) hub.scale.x = REAR_TYRE_WIDTH;
      this.root.add(hub);
      return { hub, rolling };
    });

    this.dashboard = new Dashboard(requireMaterial(materials, 'dashboard'));
    this.tuning = createTuningParts();
    this.root.add(this.tuning.group);
    this.dents = new Dents(this.root, [body, this.surface.group, this.tuning.bodyParts]);
    this.addHeadlightBeam();
  }

  /** Moves the car and all its parts to where the frame says. */
  update(frame: CarFrame, config: CarConfig, dt: number): void {
    this.root.position.copy(frame.position);
    this.root.quaternion.copy(frame.rotation);
    this.spin += (frame.forwardSpeed / config.wheelRadius) * dt;
    let lowest = 0;
    this.wheels.forEach(({ hub, rolling }, i) => {
      const isFront = i < 2;
      const side = i % 2 === 0 ? -1 : 1;
      hub.position.set(
        side * (isFront ? config.wheelXFront : config.wheelXRear),
        config.suspensionTopY - frame.suspension[i]!,
        isFront ? -config.axleZ : config.axleZ,
      );
      hub.rotation.y = isFront ? -frame.steerAngle : 0;
      rolling.rotation.x = -this.spin;
      lowest = Math.min(lowest, hub.position.y);
    });
    // The column points at the driver, so the wheel turns around its own axis.
    this.turn.setFromAxisAngle(STEERING_AXIS, frame.steerAngle * STEERING_RATIO);
    this.steeringWheel.quaternion.copy(this.steeringRest).premultiply(this.turn);

    this.taillight.emissiveIntensity = frame.braking ? 2 : 0.5;
    this.surface.rearLights.emissiveIntensity = frame.braking ? 2 : 0.3;
    this.surface.reverseLights.emissive.setScalar(frame.reversing ? 1.5 : 0);
    // Light on the road only makes sense while the car is close to the road.
    const { underglow, contactShadow } = this.tuning;
    underglow.visible = contactShadow.visible = frame.grounded;
    underglow.position.y = lowest - config.wheelRadius + 0.036;
    contactShadow.position.y = underglow.position.y - 0.006;
    this.dashboard.show(Math.round(frame.speed * 3.6));
  }

  setAppearance({ paint, finish, rims, exhaust, spoiler, neon, soundSystem }: Appearance): void {
    this.paint.color.set(paint);
    Object.assign(this.paint, FINISHES[finish]);
    this.rim.color.set(rims);
    this.tuning.setExhaust(exhaust);
    this.tuning.setSpoiler(spoiler);
    this.tuning.setNeon(neon);
    this.tuning.setSoundSystem(soundSystem);
  }

  /** Bends the bodywork. The direction is in the car's own space. */
  dent(direction: THREE.Vector3, strength: number): void {
    this.dents.add(direction, strength);
  }

  repair(): void {
    this.dents.repair();
  }

  private addHeadlightBeam(): void {
    const beam = new THREE.SpotLight(0xffeccc, 420, 75, 0.52, 0.75, 1.5);
    beam.position.set(0, 0.1, -2.2);
    beam.target.position.set(0, -1, -16);
    this.root.add(beam, beam.target);
  }
}

const FINISHES: Record<Finish, Partial<THREE.MeshPhysicalMaterial>> = {
  gloss: { metalness: 0.35, roughness: 0.34, clearcoat: 1 },
  metallic: { metalness: 0.85, roughness: 0.28, clearcoat: 1 },
  matte: { metalness: 0.1, roughness: 0.75, clearcoat: 0 },
};

/** From the steering wheel towards the driver. */
const STEERING_AXIS = new THREE.Vector3(0, 0.36, 0.93).normalize();

function prepareMaterials(scene: THREE.Group): Map<string, THREE.MeshStandardMaterial> {
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const material = object.material as THREE.MeshStandardMaterial;
    materials.set(material.name, material);
    object.castShadow = SHADOW_MATERIALS.has(material.name);
    if (material.name === 'glass') material.depthWrite = false;
    if (material.name === 'cabin' || material.name === 'accent') {
      // The roof keeps light out, so give the cabin a little glow of its own.
      material.envMapIntensity = 2;
      material.aoMapIntensity = 0.7;
      material.emissive.copy(material.color);
      material.emissiveIntensity = 0.35;
    }
  });
  return materials;
}

function findPaintedMesh(body: THREE.Object3D): THREE.Mesh {
  let found: THREE.Mesh | undefined;
  body.traverse((object) => {
    if (object instanceof THREE.Mesh && object.material.name === 'paint') found = object;
  });
  if (!found) throw new Error('car.glb has no painted bodywork');
  return found;
}

function requireMaterial(materials: Map<string, THREE.MeshStandardMaterial>, name: string) {
  const material = materials.get(name);
  if (!material) throw new Error(`car.glb has no material called "${name}"`);
  return material;
}

function requireObject(scene: THREE.Group, name: string): THREE.Object3D {
  const object = scene.getObjectByName(name);
  if (!object) throw new Error(`car.glb has no object called "${name}"`);
  return object;
}
