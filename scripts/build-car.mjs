/**
 * Turns the original "Car Concept" model into public/models/car.glb.
 *
 *   npm run build:car
 *
 * You only need this to change the car file itself; the result is committed.
 * It removes all logos, rearranges the seats, fits the car to the physics,
 * merges parts that never move and shrinks everything for the web.
 */
import { writeFile } from 'node:fs/promises';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMaterialsClearcoat } from '@gltf-transform/extensions';
import { dedup, dequantize, meshopt, prune, simplifyPrimitive, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Euler, Matrix3, Matrix4, Vector3 } from 'three';

// Pinned to one commit so that the result never changes by surprise.
const SOURCE =
  'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/CarConcept/glTF-Binary/CarConcept.glb';
const OUTPUT = new URL('../public/models/car.glb', import.meta.url);

/** The source faces +Z with the ground at y = 0. The game car faces -Z. */
const SCALE = { x: 0.83, y: 0.94, z: 0.914 };
const GROUND_Y = -0.7;
const WHEEL_SCALE = 0.34 / 0.38;
const FIT = new Matrix4()
  .makeTranslation(0, GROUND_Y, 0.09 * SCALE.z)
  .multiply(new Matrix4().makeRotationY(Math.PI))
  .multiply(new Matrix4().makeScale(SCALE.x, SCALE.y, SCALE.z));

/** Seat positions in source space (+X is the car's left). */
const SEAT_X = 0.36;
/** Where the driver's seat is in the source. */
const DRIVER_SEAT_Z = 0.55;
const SEATS = [
  { x: SEAT_X, z: 0.25 },
  { x: -SEAT_X, z: 0.25 },
  { x: SEAT_X, z: -0.62 },
  { x: -SEAT_X, z: -0.62 },
];

/** Logos, unseen parts, and a pillar that would stand between the passengers. */
const REMOVED = /^(License Plate|InteriorSteeringEmblem|InteriorPillar|Engine|Axles|BodyWindshieldWipersBase)$/;

/** Source material name -> material in our file. */
const MATERIALS = {
  'Paint 1 Carmine': 'paint',
  'Paint 2 Carmine': 'trim',
  Glass: 'glass',
  Mechanical: 'black',
  '': 'black',
  'Interior 1': 'cabin',
  'Interior 2': 'cabin',
  'Panel Sides': 'cabin',
  Floormat: 'cabin',
  'Interior 3 Carmine': 'accent',
  Dashboard: 'dashboard',
  Hardware: 'metal',
  Mirror: 'mirror',
  Headlight: 'headlight',
  Brakelight: 'taillight',
  Signallight: 'signal',
  Brake: 'caliper',
  Disc: 'disc',
  Tireside: 'tyre',
  Tiretread: 'tread',
  Rim1: 'rimDark',
  Rim2: 'rim',
};

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const source = await readSource();
await source.transform(dequantize());
const output = new Document();
output.getRoot().getAsset().copyright =
  'Based on "Car Concept" by Eric Chadwick, (c) 2024 Darmstadt Graphics Group GmbH, CC BY 4.0. Modified.';
const buffer = output.createBuffer();
const scene = output.createScene('car');
const materials = createMaterials();

const parts = collectParts();
buildBody();
buildSteeringWheel();
for (const side of ['L', 'R']) buildWheel(side);

const clearcoat = output.createExtension(KHRMaterialsClearcoat);
materials.paint.setExtension(
  'KHR_materials_clearcoat',
  clearcoat.createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(0.04),
);
await output.transform(
  weld(),
  simplifyMeshes,
  dedup(),
  prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
output.createExtension(EXTMeshoptCompression).setRequired(true);
const bytes = await io.writeBinary(output);
await writeFile(OUTPUT, bytes);
report(bytes.length);

/** Removes triangles that nobody would miss. Tyres must stay round. */
function simplifyMeshes(document) {
  for (const primitive of document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
    const material = primitive.getMaterial().getName();
    // Simplifying the bodywork makes the gaps between its panels look ragged.
    if (/^(tyre|tread|paint|trim)$/.test(material)) continue;
    simplifyPrimitive(primitive, { simplifier: MeshoptSimplifier, ratio: 0.45, error: 0.0003 });
  }
}

async function readSource() {
  const response = await fetch(process.env.CAR_SOURCE_URL ?? SOURCE);
  if (!response.ok) throw new Error(`Could not download the source model: ${response.status}`);
  return io.readBinary(new Uint8Array(await response.arrayBuffer()));
}

/** Lists every piece of geometry with its place in source space. */
function collectParts() {
  const list = [];
  for (const node of source.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || REMOVED.test(node.getName())) continue;
    const matrix = new Matrix4().fromArray(node.getWorldMatrix());
    const wheel = ancestors(node).map((name) => /^Wheel(Front|Rear)([LR])/.exec(name)).find(Boolean);
    for (const primitive of mesh.listPrimitives()) {
      list.push({
        name: node.getName(),
        wheel: wheel?.[0],
        material: MATERIALS[primitive.getMaterial()?.getName() ?? ''],
        ...readGeometry(primitive),
        matrix,
      });
    }
  }
  return list;
}

function ancestors(node) {
  const names = [];
  for (let current = node; current; current = current.getParentNode()) names.push(current.getName());
  return names;
}

function readGeometry(primitive) {
  const read = (name) => primitive.getAttribute(name)?.getArray() ?? null;
  return {
    position: read('POSITION'),
    normal: read('NORMAL'),
    uv0: read('TEXCOORD_0'),
    uv1: read('TEXCOORD_1'),
    index: primitive.getIndices().getArray(),
  };
}

function buildBody() {
  const pieces = [];
  for (const part of parts) {
    if (part.wheel || isSteeringWheel(part)) continue;
    if (part.name.startsWith('InteriorSeats')) {
      // All four seats share one mesh. Cut out the driver's and place it 4 times.
      const seat = cutDriverSeat(part);
      for (const { x, z } of SEATS) {
        const matrix = FIT.clone().multiply(new Matrix4().makeTranslation(x, 0, z - DRIVER_SEAT_Z));
        pieces.push({ ...seat, matrix: matrix.multiply(part.matrix) });
      }
    } else if (/^Interior(Steering|Pedal)/.test(part.name)) {
      const matrix = FIT.clone().multiply(new Matrix4().makeTranslation(SEAT_X, 0, 0));
      pieces.push({ ...part, matrix: matrix.multiply(part.matrix) });
    } else {
      pieces.push({ ...part, matrix: FIT.clone().multiply(part.matrix) });
    }
  }
  scene.addChild(createNode('body', pieces));
}

function isSteeringWheel(part) {
  return /^InteriorSteering(Wheel|Cylinder)/.test(part.name);
}

/** The wheel you hold turns, so it is its own object, centred on its axle. */
function buildSteeringWheel() {
  const steering = parts.filter(isSteeringWheel);
  const place = FIT.clone()
    .multiply(new Matrix4().makeTranslation(SEAT_X, 0, 0))
    .multiply(steering.find((part) => part.name === 'InteriorSteeringCylinder').matrix);
  const origin = new Vector3().setFromMatrixPosition(place);
  const undo = new Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z);
  const pieces = steering.map((part) => ({
    ...part,
    matrix: undo
      .clone()
      .multiply(FIT)
      .multiply(new Matrix4().makeTranslation(SEAT_X, 0, 0))
      .multiply(part.matrix),
  }));
  scene.addChild(createNode('steeringWheel', pieces).setTranslation(origin.toArray()));
}

/** One wheel per side, reused front and rear. Calipers do not spin, so they are separate. */
function buildWheel(side) {
  const group = parts.filter((part) => part.wheel === `WheelRear${side}`);
  const hub = new Vector3().setFromMatrixPosition(
    group.find((part) => part.name.endsWith('Rim')).matrix,
  );
  const toCar = new Matrix4()
    .makeRotationFromEuler(new Euler(0, Math.PI, 0))
    .scale(new Vector3(WHEEL_SCALE, WHEEL_SCALE, WHEEL_SCALE))
    .multiply(new Matrix4().makeTranslation(-hub.x, -hub.y, -hub.z));
  const place = (part) => ({ ...part, matrix: toCar.clone().multiply(part.matrix) });
  scene.addChild(
    createNode(`wheel${side}`, group.filter((part) => part.material !== 'caliper').map(place)),
  );
  scene.addChild(
    createNode(`caliper${side}`, group.filter((part) => part.material === 'caliper').map(place)),
  );
}

/** Keeps only the triangles that belong to the seat in the middle front. */
function cutDriverSeat(part) {
  const { index, matrix } = part;
  const kept = [];
  for (const island of findIslands(part)) {
    const centre = new Vector3();
    for (const vertex of island.vertices) {
      centre.add(new Vector3().fromArray(part.position, vertex * 3).applyMatrix4(matrix));
    }
    centre.divideScalar(island.vertices.size);
    if (Math.abs(centre.x) < 0.3 && centre.z > 0.05) {
      for (const triangle of island.triangles) kept.push(...index.slice(triangle, triangle + 3));
    }
  }
  return { ...part, index: new Uint32Array(kept) };
}

/** Groups triangles that touch each other. */
function findIslands({ position, index }) {
  const byPlace = new Map();
  const parent = Array.from({ length: position.length / 3 }, (_, i) => {
    const key = [0, 1, 2].map((k) => position[i * 3 + k].toFixed(4)).join();
    if (!byPlace.has(key)) byPlace.set(key, i);
    return byPlace.get(key);
  });
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let t = 0; t < index.length; t += 3) {
    parent[find(index[t + 1])] = find(index[t]);
    parent[find(index[t + 2])] = find(index[t]);
  }
  const islands = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const root = find(index[t]);
    if (!islands.has(root)) islands.set(root, { triangles: [], vertices: new Set() });
    const island = islands.get(root);
    island.triangles.push(t);
    for (let k = 0; k < 3; k++) island.vertices.add(index[t + k]);
  }
  return [...islands.values()];
}

/** Merges pieces that share a material, so each needs a single draw call. */
function createNode(name, pieces) {
  const mesh = output.createMesh(name);
  for (const material of new Set(pieces.map((piece) => piece.material))) {
    const position = [];
    const normal = [];
    const uv0 = [];
    const uv1 = [];
    const index = [];
    for (const piece of pieces.filter((candidate) => candidate.material === material)) {
      const offset = position.length / 3;
      const count = piece.position.length / 3;
      const normalMatrix = new Matrix3().getNormalMatrix(piece.matrix);
      const v = new Vector3();
      for (let i = 0; i < count; i++) {
        position.push(...v.fromArray(piece.position, i * 3).applyMatrix4(piece.matrix));
        normal.push(...v.fromArray(piece.normal, i * 3).applyMatrix3(normalMatrix).normalize());
        uv0.push(piece.uv0?.[i * 2] ?? 0, piece.uv0?.[i * 2 + 1] ?? 0);
        uv1.push(piece.uv1?.[i * 2] ?? 0, piece.uv1?.[i * 2 + 1] ?? 0);
      }
      for (const i of piece.index) index.push(i + offset);
    }
    if (index.length === 0) continue;
    const accessor = (type, values) =>
      output.createAccessor().setType(type).setArray(values).setBuffer(buffer);
    mesh.addPrimitive(
      output
        .createPrimitive()
        .setAttribute('POSITION', accessor('VEC3', new Float32Array(position)))
        .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normal)))
        .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(uv0)))
        .setAttribute('TEXCOORD_1', accessor('VEC2', new Float32Array(uv1)))
        .setIndices(accessor('SCALAR', new Uint32Array(index)))
        .setMaterial(materials[material]),
    );
  }
  // Compression changes the transform of the node that holds the mesh, so an
  // empty parent keeps the pivot (the point that wheels turn around) intact.
  return output.createNode(name).addChild(output.createNode(`${name}Mesh`).setMesh(mesh));
}

/**
 * New materials instead of the originals: several of those contain logos.
 * Only textures without any logo are copied over.
 */
function createMaterials() {
  const original = (name) => source.getRoot().listMaterials().find((m) => m.getName() === name);
  const copy = (texture, name) =>
    output.createTexture(name).setImage(texture.getImage()).setMimeType(texture.getMimeType());
  const occlusion = copy(original('Interior 1').getOcclusionTexture(), 'occlusion');
  const occlusionUv = original('Interior 1').getOcclusionTextureInfo().getTexCoord();

  const make = (name, color, metallic, roughness, setUp) => {
    const material = output
      .createMaterial(name)
      .setBaseColorFactor([...color, 1])
      .setMetallicFactor(metallic)
      .setRoughnessFactor(roughness)
      .setDoubleSided(true)
      .setOcclusionTexture(occlusion);
    material.getOcclusionTextureInfo().setTexCoord(occlusionUv);
    setUp?.(material);
    return material;
  };
  const result = {
    paint: make('paint', [0.5, 0.022, 0.004], 0.35, 0.34),
    trim: make('trim', [0.018, 0.02, 0.024], 0.3, 0.35),
    glass: make('glass', [0.02, 0.03, 0.04], 0, 0.03, (m) => m.setAlphaMode('BLEND').setAlpha(0.45)),
    black: make('black', [0.012, 0.012, 0.014], 0, 0.8),
    cabin: make('cabin', [0.03, 0.031, 0.036], 0, 0.6),
    accent: make('accent', [0.35, 0.03, 0.01], 0, 0.5),
    metal: make('metal', [0.35, 0.35, 0.37], 1, 0.4),
    mirror: make('mirror', [0.9, 0.9, 0.9], 1, 0.03),
    dashboard: make('dashboard', [0, 0, 0], 0, 0.5, (m) =>
      m
        .setEmissiveTexture(copy(original('Dashboard').getEmissiveTexture(), 'dashboard'))
        .setEmissiveFactor([1, 0.6, 0.25]),
    ),
    headlight: make('headlight', [0.1, 0.1, 0.1], 0, 0.2, (m) => m.setEmissiveFactor([1, 0.95, 0.85])),
    taillight: make('taillight', [0.2, 0, 0], 0, 0.2, (m) => m.setEmissiveFactor([1, 0.01, 0])),
    signal: make('signal', [0.3, 0.1, 0], 0, 0.2),
    caliper: make('caliper', [0.8, 0.35, 0.02], 0.2, 0.35),
    disc: make('disc', [0.45, 0.45, 0.47], 1, 0.45, (m) =>
      m.setBaseColorTexture(copy(original('Disc').getBaseColorTexture(), 'disc')),
    ),
    tyre: make('tyre', [0.014, 0.014, 0.015], 0, 0.75),
    tread: make('tread', [0.012, 0.012, 0.013], 0, 0.85, (m) =>
      m.setNormalTexture(copy(original('Tiretread').getNormalTexture(), 'tread')),
    ),
    rimDark: make('rimDark', [0.02, 0.02, 0.022], 0.6, 0.35),
    rim: make('rim', [0.75, 0.76, 0.78], 1, 0.2),
  };
  copyTransform(original('Tiretread').getNormalTextureInfo(), result.tread.getNormalTextureInfo());
  copyTransform(original('Disc').getBaseColorTextureInfo(), result.disc.getBaseColorTextureInfo());
  copyTransform(original('Dashboard').getEmissiveTextureInfo(), result.dashboard.getEmissiveTextureInfo());
  return result;
}

/** Keeps how often a texture repeats and how it is placed. */
function copyTransform(from, to) {
  to.setTexCoord(from.getTexCoord()).setWrapS(from.getWrapS()).setWrapT(from.getWrapT());
  const transform = from.getExtension('KHR_texture_transform');
  if (!transform) return;
  const extension = output
    .createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'KHR_texture_transform'));
  to.setExtension(
    'KHR_texture_transform',
    extension
      .createTransform()
      .setOffset(transform.getOffset())
      .setScale(transform.getScale())
      .setRotation(transform.getRotation()),
  );
}

function report(size) {
  let total = 0;
  for (const node of output.getRoot().listNodes()) {
    const primitives = node.getMesh()?.listPrimitives() ?? [];
    if (primitives.length === 0) continue;
    const triangles = primitives.reduce((sum, p) => sum + p.getIndices().getCount() / 3, 0);
    total += triangles * (/^(wheel|caliper)/.test(node.getName()) ? 2 : 1);
    console.log(`${node.getName()}: ${triangles} triangles, ${primitives.length} materials`);
  }
  console.log(`Car as drawn: ${total} triangles. File: ${(size / 1e6).toFixed(2)} MB`);
}
