import * as THREE from 'three';
import { HAZE_COLOR } from './sky';

const MOON_OFFSET = new THREE.Vector3(-26, 38, 20);
const SHADOW_RANGE = 22;
/** Real lights that jump between the lamps nearest to the car. */
const LAMP_LIGHTS = 2;
const LAMP_REACH = 17;

/** Moon, soft sky light, and a few real lamp lights that travel with the car. */
export class Lighting {
  private readonly moon = new THREE.DirectionalLight(0xa9c0ff, 0.9);
  private readonly lampLights: THREE.PointLight[] = [];

  constructor(scene: THREE.Scene, private readonly lamps: { x: number; z: number }[]) {
    scene.background = new THREE.Color(HAZE_COLOR);
    scene.fog = new THREE.Fog(HAZE_COLOR, 70, 620);
    scene.add(new THREE.HemisphereLight(0x8c9bd0, 0x5a4636, 1.5));

    const { moon } = this;
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.left = moon.shadow.camera.bottom = -SHADOW_RANGE;
    moon.shadow.camera.right = moon.shadow.camera.top = SHADOW_RANGE;
    moon.shadow.camera.far = 110;
    moon.shadow.normalBias = 0.05;
    scene.add(moon, moon.target);
    for (let i = 0; i < LAMP_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffa55c, 0, 24, 1.6);
      this.lampLights.push(light);
      scene.add(light);
    }
  }

  follow(target: THREE.Vector3): void {
    this.moon.target.position.copy(target);
    this.moon.position.copy(target).add(MOON_OFFSET);

    const nearest = this.lamps
      .map((lamp) => ({ lamp, away: Math.hypot(lamp.x - target.x, lamp.z - target.z) }))
      .filter(({ away }) => away < LAMP_REACH)
      .sort((a, b) => a.away - b.away);
    this.lampLights.forEach((light, i) => {
      const found = nearest[i];
      // Fades with distance, so a light is dark when it jumps to another lamp.
      light.intensity = found ? 95 * (1 - found.away / LAMP_REACH) ** 1.2 : 0;
      if (found) light.position.set(found.lamp.x, 6, found.lamp.z);
    });
  }
}
