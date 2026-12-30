import * as THREE from 'three';
import type { Exhaust, Spoiler } from './appearance';

/** Everything the car model does not have itself: bolt-on parts made in code. */
export interface TuningParts {
  group: THREE.Group;
  /** Everything that can be bent in a crash. */
  bodyParts: THREE.Group;
  /** Coloured glow on the road below the car. */
  underglow: THREE.Mesh;
  setSpoiler(spoiler: Spoiler): void;
  setExhaust(exhaust: Exhaust): void;
  setNeon(color: number | null): void;
  setSoundSystem(size: number): void;
  /** Soft darkness where the car meets the road. */
  contactShadow: THREE.Mesh;
}

export function createTuningParts(): TuningParts {
  const group = new THREE.Group();
  const bodyParts = new THREE.Group();
  group.add(bodyParts);
  const carbon = new THREE.MeshPhysicalMaterial({
    color: 0x0c0d10, roughness: 0.55, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.15,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: 0xc4c8d0, roughness: 0.18, metalness: 1, side: THREE.DoubleSide,
  });
  /** Makes a function that adds meshes to one group, so that groups can be switched on and off. */
  const addTo = (target: THREE.Group): Add => (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = material === carbon;
    target.add(mesh);
    return mesh;
  };
  const createPart = (build: (add: Add) => void) => {
    const part = new THREE.Group();
    build(addTo(part));
    bodyParts.add(part);
    return part;
  };

  const add = addTo(bodyParts);
  addDiffuser(add, carbon);
  addSplitter(add, carbon);
  addPlate(add);
  const spoilers = {
    none: createPart(() => {}),
    lip: createPart((part) => addLip(part, carbon)),
    wing: createPart((part) => addWing(part, carbon)),
  };
  const burnt = steel.clone();
  burnt.color.set(0x7d8fd6);
  const exhausts = {
    twin: createPart((part) => addExhausts(part, steel, [-0.375, 0.375], 1)),
    quad: createPart((part) => addExhausts(part, steel, [-0.44, -0.31, 0.31, 0.44], 0.92)),
    titanium: createPart((part) => addExhausts(part, burnt, [-0.375, 0.375], 1.35)),
  };
  const speakers = [1, 2, 3].map((size) => {
    const part = createSpeakers(size, carbon);
    group.add(part);
    return part;
  });

  const underglow = createUnderglow();
  const contactShadow = createContactShadow();
  group.add(contactShadow, underglow);
  const neon = (underglow.material as THREE.ShaderMaterial).uniforms.color!.value as THREE.Color;
  const showOnly = <T extends string>(parts: Record<T, THREE.Group>, chosen: T) => {
    for (const name of Object.keys(parts) as T[]) parts[name].visible = name === chosen;
  };
  return {
    group, bodyParts, underglow, contactShadow,
    setSpoiler: (spoiler) => showOnly(spoilers, spoiler),
    setExhaust: (exhaust) => showOnly(exhausts, exhaust),
    setNeon: (color) => neon.set(color ?? 0x000000),
    setSoundSystem: (size) => speakers.forEach((part, i) => (part.visible = i + 1 === size)),
  };
}

type Add = (geometry: THREE.BufferGeometry, material: THREE.Material) => THREE.Mesh;

/** A real wing profile, bent along its width and held by two swan-neck struts. */
function addWing(add: Add, material: THREE.Material): void {
  const profile = new THREE.Shape();
  profile.moveTo(-0.16, 0);
  profile.bezierCurveTo(-0.17, 0.035, -0.08, 0.035, 0.16, 0.075);
  profile.bezierCurveTo(0.02, 0.0, -0.1, -0.02, -0.16, 0);
  const halfWidth = 0.78;
  const blade = new THREE.ExtrudeGeometry(profile, {
    depth: halfWidth * 2, steps: 24, bevelEnabled: false, curveSegments: 10,
  }).translate(0, 0, -halfWidth);
  // The profile is drawn along X; turn it so that the blade runs across the car.
  blade.rotateY(-Math.PI / 2);
  const positions = blade.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const t = positions.getX(i) / halfWidth;
    positions.setY(i, positions.getY(i) - 0.045 * t * t);
    positions.setZ(i, positions.getZ(i) + 0.05 * t * t);
  }
  blade.computeVertexNormals();
  add(blade, material).position.set(0, 0.5, 1.66);

  const plate = new THREE.Shape();
  plate.moveTo(-0.17, 0.08);
  plate.quadraticCurveTo(0.05, 0.12, 0.24, 0.13);
  plate.lineTo(0.22, -0.07);
  plate.quadraticCurveTo(-0.02, -0.11, -0.17, -0.02);
  const strut = new THREE.Shape();
  strut.moveTo(-0.24, -0.3);
  strut.quadraticCurveTo(-0.14, -0.04, 0, 0.03);
  strut.lineTo(0.09, 0.03);
  strut.quadraticCurveTo(-0.02, -0.08, -0.04, -0.3);
  const settings = { depth: 0.018, bevelEnabled: false, curveSegments: 10 };
  for (const side of [-1, 1]) {
    const plateGeometry = new THREE.ExtrudeGeometry(plate, settings).rotateY(-Math.PI / 2);
    add(plateGeometry, material).position.set(side * halfWidth, 0.46, 1.71);
    const strutGeometry = new THREE.ExtrudeGeometry(strut, settings).rotateY(-Math.PI / 2);
    add(strutGeometry, material).position.set(side * 0.4, 0.49, 1.66);
  }
}

/** A small raised edge on the boot. */
function addLip(add: Add, material: THREE.Material): void {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.66, 0.2, 1.6), new THREE.Vector3(0, 0.25, 1.82), new THREE.Vector3(0.66, 0.2, 1.6),
  );
  add(new THREE.TubeGeometry(curve, 24, 0.045, 8).scale(1, 1.1, 1), material);
}

/** Woofers behind the rear seats; more with every size. */
function createSpeakers(size: number, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const cone = new THREE.MeshStandardMaterial({ color: 0x2a2c33, roughness: 0.5 });
  const ring = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.2, 1.8) });
  const width = size * 0.34;
  const box = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.36, 0.2), material);
  box.position.set(0, -0.02, 1.27);
  group.add(box);
  for (let i = 0; i < size; i++) {
    const x = (i - (size - 1) / 2) * 0.34;
    const woofer = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.08, 20, 1, true).rotateX(Math.PI / 2), cone);
    woofer.position.set(x, -0.02, 1.17);
    const light = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.01, 6, 28), ring);
    light.position.set(x, -0.02, 1.165);
    group.add(woofer, light);
  }
  return group;
}

/** Upright fins under the rear bumper. */
function addDiffuser(add: Add, material: THREE.Material): void {
  add(new THREE.BoxGeometry(1.1, 0.025, 0.4).rotateX(-0.22), material).position.set(0, -0.555, 1.68);
  const fin = new THREE.Shape();
  fin.moveTo(0, 0);
  fin.lineTo(0.42, 0.09);
  fin.lineTo(0.42, -0.05);
  fin.quadraticCurveTo(0.2, -0.05, 0, 0);
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) {
    const geometry = new THREE.ExtrudeGeometry(fin, { depth: 0.014, bevelEnabled: false });
    add(geometry.rotateY(-Math.PI / 2), material).position.set(x, -0.59, 1.5);
  }
}

/** Hollow pipes with a rolled lip. */
function addExhausts(add: Add, material: THREE.Material, places: number[], size: number): void {
  const outline = [
    [0.045, 0], [0.058, 0.01], [0.062, 0.22], [0.06, 0.232], [0.052, 0.226], [0.048, 0.02],
  ].map(([radius, length]) => new THREE.Vector2(radius, length));
  const inside = new THREE.MeshBasicMaterial({ color: 0x020202 });
  for (const x of places) {
    add(new THREE.LatheGeometry(outline, 24).scale(size, 1, size).rotateX(Math.PI / 2), material).position.set(x, -0.43, 1.7);
    add(new THREE.CircleGeometry(0.05 * size, 20), inside).position.set(x, -0.43, 1.8);
  }
}

/** A curved lip under the front bumper. */
function addSplitter(add: Add, material: THREE.Material): void {
  const splitter = new THREE.Shape();
  splitter.moveTo(-0.8, 0);
  splitter.quadraticCurveTo(0, 0.42, 0.8, 0);
  splitter.lineTo(0.76, -0.25);
  splitter.lineTo(-0.76, -0.25);
  const geometry = new THREE.ExtrudeGeometry(splitter, {
    depth: 0.018, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 24,
  }).rotateX(-Math.PI / 2);
  add(geometry, material).position.set(0, -0.61, -1.95);
}

/** An invented number plate. */
function addPlate(add: Add): void {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  context.fillStyle = '#e9e7de';
  context.fillRect(0, 0, 256, 64);
  context.strokeStyle = context.fillStyle = '#14161c';
  context.lineWidth = 5;
  context.strokeRect(4, 4, 248, 56);
  context.font = 'bold 42px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('ΚΟΝΤΡΑ', 128, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  add(
    new THREE.PlaneGeometry(0.36, 0.09),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6 }),
  ).position.set(0, -0.4, 1.87);
}

function createContactShadow(): THREE.Mesh {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 5.4).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 place;
        void main() {
          place = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 place;
        void main() {
          vec2 d = abs(place) - vec2(0.7, 1.75);
          float distance = length(max(d, 0.0));
          gl_FragColor = vec4(0.0, 0.0, 0.0, 0.75 * (1.0 - smoothstep(0.0, 0.7, distance)));
        }`,
    }),
  );
  // The shadow first, then the neon on top of it.
  shadow.renderOrder = 1;
  return shadow;
}

/** Painted light instead of real lights: four real ones would halve the frame rate. */
function createUnderglow(): THREE.Mesh {
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 5.8).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color() } },
      vertexShader: `
        varying vec2 place;
        void main() {
          place = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 color;
        varying vec2 place;
        void main() {
          // Distance to a rounded rectangle the size of the car's floor.
          vec2 d = abs(place) - vec2(0.55, 1.65);
          float distance = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
          float strength = exp(-max(distance, 0.0) * 3.2) * smoothstep(1.2, 0.5, distance);
          gl_FragColor = vec4(color * strength * 0.85, 1.0);
        }`,
    }),
  );
  glow.renderOrder = 2;
  return glow;
}
