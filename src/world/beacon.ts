import * as THREE from 'three';

/** A column of light over the waypoint. */
export function createBeacon(radius: number): THREE.Mesh {
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 90, 24, 1, true).translate(0, 45, 0),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying float height;
        void main() {
          height = uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying float height;
        void main() {
          gl_FragColor = vec4(vec3(1.0, 0.62, 0.2) * pow(1.0 - height, 3.0) * 0.55, 1.0);
        }`,
    }),
  );
  beacon.visible = false;
  return beacon;
}
