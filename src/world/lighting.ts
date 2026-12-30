import * as THREE from 'three';

const NIGHT = 0x0b1020;
const MOON_OFFSET = new THREE.Vector3(-25, 45, 20);
const SHADOW_RANGE = 25;

export interface Lighting {
  /** Keeps the small, sharp shadow area centred on the car. */
  follow(target: THREE.Vector3): void;
}

export function createLighting(scene: THREE.Scene): Lighting {
  scene.background = new THREE.Color(NIGHT);
  scene.fog = new THREE.Fog(NIGHT, 90, 320);
  scene.add(new THREE.HemisphereLight(0x8fa3d9, 0x4a3d48, 2.4));

  const moon = new THREE.DirectionalLight(0xbfd0ff, 2.2);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.left = moon.shadow.camera.bottom = -SHADOW_RANGE;
  moon.shadow.camera.right = moon.shadow.camera.top = SHADOW_RANGE;
  moon.shadow.camera.far = 120;
  moon.shadow.normalBias = 0.05;
  scene.add(moon, moon.target);

  return {
    follow(target) {
      moon.target.position.copy(target);
      moon.position.copy(target).add(MOON_OFFSET);
    },
  };
}
