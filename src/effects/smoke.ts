import * as THREE from 'three';

const POOL_SIZE = 140;
const LIFETIME = 1.1;
/** Puffs per second from one tyre at full slide. */
const RATE = 42;

/** A fixed pool of soft puffs, drawn in a single call. Old ones are reused. */
export class Smoke {
  readonly points: THREE.Points;
  private readonly positions = new Float32Array(POOL_SIZE * 3);
  private readonly velocities = new Float32Array(POOL_SIZE * 3);
  /** x = age from 0 to 1 (1 = invisible), y = strength. */
  private readonly states = new Float32Array(POOL_SIZE * 2);
  private readonly debt = new Map<number, number>();
  private next = 0;

  constructor(color = new THREE.Color(0.62, 0.66, 0.76), opacity = 0.4) {
    for (let i = 0; i < POOL_SIZE; i++) this.states[i * 2] = 1;
    const geometry = new THREE.BufferGeometry();
    const attribute = (array: Float32Array, size: number) =>
      new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', attribute(this.positions, 3));
    geometry.setAttribute('state', attribute(this.states, 2));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { pixelsPerMetre: { value: 1 }, color: { value: color }, strength: { value: opacity } },
      vertexShader: `
        attribute vec2 state;
        uniform float pixelsPerMetre;
        varying float opacity;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * view;
          float size = mix(0.5, 2.6, sqrt(state.x));
          gl_PointSize = state.x >= 1.0 ? 0.0 : size * pixelsPerMetre / max(0.5, -view.z);
          opacity = state.y * (1.0 - state.x) * (1.0 - state.x) * smoothstep(0.0, 0.08, state.x);
        }`,
      fragmentShader: `
        uniform vec3 color;
        uniform float strength;
        varying float opacity;
        void main() {
          float edge = 1.0 - smoothstep(0.05, 0.5, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(color, edge * opacity * strength);
        }`,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    const size = new THREE.Vector2();
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getDrawingBufferSize(size);
      material.uniforms.pixelsPerMetre!.value = (size.y / 2) * camera.projectionMatrix.elements[5]!;
    };
  }

  /** `source` only tells the emitters apart; amount is 0..1. */
  emit(source: number, at: THREE.Vector3, carVelocity: THREE.Vector3Like, amount: number, dt: number): void {
    let due = (this.debt.get(source) ?? 0) + amount * RATE * dt;
    while (due >= 1) {
      due -= 1;
      this.spawn(at, carVelocity, amount);
    }
    this.debt.set(source, due);
  }

  update(dt: number): void {
    for (let i = 0; i < POOL_SIZE; i++) {
      const age = this.states[i * 2]!;
      if (age >= 1) continue;
      this.states[i * 2] = Math.min(1, age + dt / LIFETIME);
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        this.positions[j]! += this.velocities[j]! * dt;
        this.velocities[j]! *= Math.exp(-1.5 * dt);
      }
    }
    this.points.geometry.getAttribute('position').needsUpdate = true;
    this.points.geometry.getAttribute('state').needsUpdate = true;
  }

  private spawn(at: THREE.Vector3, carVelocity: THREE.Vector3Like, amount: number): void {
    const i = this.next;
    this.next = (i + 1) % POOL_SIZE;
    const jitter = (size: number) => (Math.random() - 0.5) * size;
    this.positions.set([at.x + jitter(0.3), at.y + 0.15, at.z + jitter(0.3)], i * 3);
    this.velocities.set(
      [carVelocity.x * 0.25 + jitter(1.2), 0.7 + Math.random() * 0.6, carVelocity.z * 0.25 + jitter(1.2)],
      i * 3,
    );
    this.states.set([0, amount], i * 2);
  }
}
