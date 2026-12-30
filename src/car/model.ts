import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Dashboard } from './dashboard';
import { Dents } from './dents';
import type { LightState } from './lights';
import { addSurfaceParts, type SurfaceParts } from './surfaceParts';
import { createTuningParts, type TuningParts } from './tuningParts';
import type { Vehicle } from './vehicle';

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

  /** Copies the physics state onto the meshes. */
  update(vehicle: Vehicle, alpha: number, lights: LightState): void {
    vehicle.interpolatePose(alpha, this.root.position, this.root.quaternion);
    let lowest = 0;
    vehicle.wheels.forEach((state, i) => {
      const { hub, rolling } = this.wheels[i]!;
      hub.position.copy(state.mount);
      hub.position.y -= state.suspensionLength;
      hub.rotation.y = state.isFront ? -vehicle.steerAngle : 0;
      rolling.rotation.x = -state.spin;
      lowest = Math.min(lowest, hub.position.y);
    });
    // The column points at the driver, so the wheel turns around its own axis.
    this.turn.setFromAxisAngle(STEERING_AXIS, vehicle.steerAngle * STEERING_RATIO);
    this.steeringWheel.quaternion.copy(this.steeringRest).premultiply(this.turn);

    this.taillight.emissiveIntensity = lights.braking ? 4 : 0.6;
    this.surface.rearLights.emissiveIntensity = lights.braking ? 4 : 0.35;
    this.surface.reverseLights.emissive.setScalar(lights.reversing ? 1.5 : 0);
    // Light on the road only makes sense while the car is close to the road.
    const { underglow, contactShadow } = this.tuning;
    underglow.visible = contactShadow.visible = vehicle.wheels.some((wheel) => wheel.grounded);
    underglow.position.y = lowest - vehicle.config.wheelRadius + 0.036;
    contactShadow.position.y = underglow.position.y - 0.006;
  }

  /** Bends the bodywork. The direction is in the car's own space. */
  dent(direction: THREE.Vector3, strength: number): void {
    this.dents.add(direction, strength);
  }

  repair(): void {
    this.dents.repair();
  }

  /** Shows the real speed on the screen behind the steering wheel. */
  setDashboard(speed: number): void {
    this.dashboard.show(Math.round(speed * 3.6));
  }

  private addHeadlightBeam(): void {
    const beam = new THREE.SpotLight(0xffeccc, 420, 75, 0.52, 0.75, 1.5);
    beam.position.set(0, 0.1, -2.2);
    beam.target.position.set(0, -1, -16);
    this.root.add(beam, beam.target);
  }
}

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
