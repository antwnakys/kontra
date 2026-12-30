import * as THREE from 'three';
import { createInstances } from '../meshBuilder';
import { createRandom } from '../random';
import { merge } from './propModels';

/** West front of the Parliament, facing the square (from the map outline). */
const PARLIAMENT = { x: 149.5, z: 37, heading: Math.PI / 2 - 0.15 };

/** Hand-made landmarks. The two hills stand where they really are, seen from Syntagma. */
export function createLandmarks(): THREE.Group {
  const group = new THREE.Group();
  group.add(createParliamentFront(), createAcropolis(), createLycabettus());
  return group;
}

function createParliamentFront(): THREE.Mesh {
  const parts: [THREE.BufferGeometry, number][] = [
    [new THREE.BoxGeometry(25, 0.6, 5).translate(0, 0.3, 2), 0xd9c59a],
    [new THREE.BoxGeometry(25, 1.5, 4.4).translate(0, 11.4, 2), 0xf4dcab],
    [new THREE.CylinderGeometry(0.01, 13.5, 3.6, 3, 1).rotateY(Math.PI / 6).scale(1, 1, 0.12).translate(0, 14, 2.4), 0xf4dcab],
  ];
  for (let i = 0; i < 10; i++) {
    parts.push([new THREE.CylinderGeometry(0.5, 0.6, 10.2, 12).translate(-11.2 + i * 2.49, 5.6, 3.6), 0xffe6b8]);
  }
  const mesh = new THREE.Mesh(
    merge(parts),
    new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x6b4a22, emissiveIntensity: 0.9 }),
  );
  mesh.position.set(PARLIAMENT.x, 0, PARLIAMENT.z);
  mesh.rotation.y = -PARLIAMENT.heading;
  return mesh;
}

/** Far things ignore the fog; the haze is already mixed into their colours. */
const far = (color: number) => new THREE.MeshBasicMaterial({ color, fog: false });

function createAcropolis(): THREE.Group {
  const group = new THREE.Group();
  group.position.set(-760, 0, 470);
  group.rotation.y = 0.35;
  group.add(new THREE.Mesh(createRock(150, 70, 62, 3), createHillMaterial(0x7d5f45, 0x22232f)));

  const marble = far(0xffc67a);
  const shade = far(0xa8713a);
  const columns: THREE.Matrix4[] = [];
  const [length, width, base] = [62, 27, 64];
  for (let i = 0; i < 17; i++) {
    for (const side of [-1, 1]) {
      columns.push(new THREE.Matrix4().makeTranslation((i / 16 - 0.5) * length, base + 7, (side * width) / 2));
    }
  }
  for (let i = 1; i < 7; i++) {
    for (const side of [-1, 1]) {
      columns.push(new THREE.Matrix4().makeTranslation((side * length) / 2, base + 7, (i / 7 - 0.5) * width));
    }
  }
  group.add(createInstances(new THREE.CylinderGeometry(0.85, 1, 11, 8), marble, columns));
  const block = (w: number, h: number, d: number, y: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.y = y;
    group.add(mesh);
  };
  block(length + 5, 2, width + 5, base + 0.5, shade);
  block(length + 2, 2.6, width + 2, base + 13.8, marble);
  block(length * 0.62, 9, width * 0.5, base + 6, shade);
  return group;
}

function createLycabettus(): THREE.Group {
  const group = new THREE.Group();
  group.position.set(690, 0, -760);
  group.add(new THREE.Mesh(createRock(210, 190, 175, 8), createHillMaterial(0x33443c, 0x1b2230)));
  const chapel = new THREE.Mesh(new THREE.BoxGeometry(14, 9, 10), far(0xffe0a8));
  chapel.position.y = 178;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(4, 16, 4), far(0xffe9c4));
  tower.position.set(-9, 182, 0);
  group.add(chapel, tower);
  return group;
}

/** A hill with a flat top and rough sides. */
function createRock(radiusX: number, radiusZ: number, height: number, seed: number): THREE.BufferGeometry {
  const random = createRandom(seed);
  const geometry = new THREE.CylinderGeometry(0.42, 1, 1, 26, 5).translate(0, 0.5, 0);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    const rough = y > 0.02 && y < 0.98 ? 0.9 + random() * 0.22 : 1;
    positions.setXYZ(i, positions.getX(i) * radiusX * rough, y * height, positions.getZ(i) * radiusZ * rough);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Lit from below by the city, dark towards the top edge or the other way round. */
function createHillMaterial(top: number, bottom: number): THREE.Material {
  return new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: `
      varying float height;
      varying vec3 facing;
      void main() {
        height = uv.y;
        facing = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 bottom;
      varying float height;
      varying vec3 facing;
      void main() {
        float light = 0.75 + 0.35 * dot(normalize(facing), normalize(vec3(0.6, 0.2, -0.5)));
        gl_FragColor = vec4(mix(bottom, top, height * height) * light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
