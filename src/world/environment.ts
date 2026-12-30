import * as THREE from 'three';

/**
 * What shiny surfaces reflect: a dark sky, a warm city horizon and rows of
 * street lamps. It is rendered once at start-up, so it costs nothing per frame.
 */
export function createNightEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `
        varying vec3 direction;
        void main() {
          direction = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 direction;
        void main() {
          float height = normalize(direction).y;
          vec3 sky = mix(vec3(0.09, 0.11, 0.2), vec3(0.015, 0.025, 0.06), smoothstep(0.0, 0.7, height));
          vec3 glow = vec3(1.0, 0.45, 0.18) * exp(-abs(height) * 9.0) * 0.7;
          vec3 ground = vec3(0.025, 0.027, 0.035);
          gl_FragColor = vec4(mix(ground, sky, smoothstep(-0.03, 0.03, height)) + glow, 1.0);
        }`,
    }),
  );
  scene.add(sky);

  const addLight = (color: number, power: number, size: [number, number, number], at: [number, number, number]) => {
    const light = new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }),
    );
    light.position.set(...at);
    scene.add(light);
  };
  for (const side of [-1, 1]) {
    for (const z of [-21, -7, 7, 21]) addLight(0xffc98a, 14, [2.5, 0.4, 3], [side * 13, 9, z]);
  }
  // A big, soft, cool light overhead draws the shape of the bodywork.
  addLight(0xa9c1ff, 0.7, [10, 0.5, 26], [0, 22, 0]);

  const generator = new THREE.PMREMGenerator(renderer);
  const texture = generator.fromScene(scene, 0.01).texture;
  generator.dispose();
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    object.material.dispose();
  });
  return texture;
}
