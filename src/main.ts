import * as THREE from 'three';
import { ChaseCamera } from './camera/chaseCamera';
import { defaultCarConfig } from './car/config';
import { CarModel } from './car/model';
import { Vehicle } from './car/vehicle';
import { Keyboard } from './input/keyboard';
import { Simulation } from './physics/simulation';
import { Hud } from './ui/hud';
import { createLighting } from './world/lighting';
import { createTrackColliders, createTrackVisuals, TRACK_SPAWN } from './world/testTrack';

async function start(hud: Hud): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  // Very sharp screens would cost a lot of GPU time for little visible gain.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;

  const simulation = await Simulation.create();
  createTrackColliders(simulation.world);
  const vehicle = new Vehicle(simulation.world, defaultCarConfig, TRACK_SPAWN);

  const scene = new THREE.Scene();
  const lighting = createLighting(scene);
  createTrackVisuals(scene);
  const carModel = new CarModel(defaultCarConfig);
  scene.add(carModel.root);

  const keyboard = new Keyboard(window);
  const chase = new ChaseCamera();

  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    chase.setAspect(window.innerWidth / window.innerHeight);
  };
  window.addEventListener('resize', resize);
  resize();

  let lastTime: number | null = null;
  renderer.setAnimationLoop((time) => {
    const frameTime = lastTime === null ? 0 : (time - lastTime) / 1000;
    lastTime = time;

    if (keyboard.takeReset()) {
      vehicle.reset();
      chase.snap();
    }
    const controls = keyboard.read();
    const alpha = simulation.advance(
      frameTime,
      (dt) => vehicle.applyForces(controls, dt),
      () => vehicle.capturePose(),
    );

    carModel.update(vehicle, alpha);
    lighting.follow(carModel.root.position);
    chase.update(carModel.root.position, carModel.root.quaternion, frameTime);
    hud.setSpeed(vehicle.forwardSpeed);
    renderer.render(scene, chase.camera);
  });

  hud.showGame();
}

const hud = new Hud(document.querySelector<HTMLElement>('#ui')!);
start(hud).catch((error: unknown) => {
  console.error(error);
  hud.showError();
});
