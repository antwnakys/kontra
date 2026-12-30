import * as THREE from 'three';
import { createRandom } from './random';

export const HAZE_COLOR = 0x15151f;

/** Night sky: dark blue above, the orange glow of the city at the horizon, stars and a moon. */
export function createSky(): THREE.Group {
  const group = new THREE.Group();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1400, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 direction;
        void main() {
          direction = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 direction;
        void main() {
          vec3 d = normalize(direction);
          float height = max(d.y, 0.0);
          vec3 color = mix(vec3(0.010, 0.014, 0.040), vec3(0.002, 0.004, 0.014), smoothstep(0.0, 0.55, height));
          float around = 0.75 + 0.25 * sin(atan(d.z, d.x) * 2.0 + 0.8);
          color += vec3(0.105, 0.050, 0.026) * exp(-height * 9.0) * around;
          color += vec3(0.016, 0.010, 0.018) * exp(-height * 3.0);
          vec3 moon = normalize(vec3(-0.45, 0.62, 0.35));
          float close = dot(d, moon);
          color += vec3(0.9, 0.92, 1.0) * smoothstep(0.99955, 0.9997, close) * 1.6;
          color += vec3(0.10, 0.12, 0.2) * pow(max(close, 0.0), 260.0);
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  const random = createRandom(77);
  const positions: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < 650; i++) {
    const height = 0.1 + random() * 0.9;
    const angle = random() * Math.PI * 2;
    const flat = Math.sqrt(1 - height * height);
    positions.push(Math.cos(angle) * flat * 1300, height * 1300, Math.sin(angle) * flat * 1300);
    // The city light swallows stars near the horizon.
    const light = random() ** 3 * 0.9 * Math.min(1, height * 2);
    colors.push(light, light, light * 1.1);
  }
  const stars = new THREE.BufferGeometry();
  stars.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  stars.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  group.add(
    dome,
    new THREE.Points(stars, new THREE.PointsMaterial({
      size: 2, sizeAttenuation: false, vertexColors: true, fog: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    })),
  );
  group.traverse((object) => {
    object.renderOrder = -1;
    object.frustumCulled = false;
  });
  return group;
}
