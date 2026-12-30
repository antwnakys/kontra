import * as THREE from 'three';
import { CarAudio } from './audio/carAudio';
import { ChaseCamera } from './camera/chaseCamera';
import { defaultCarConfig, type CarConfig } from './car/config';
import { lightState } from './car/lights';
import { CarModel } from './car/model';
import { Vehicle } from './car/vehicle';
import { SkidMarks } from './effects/skidMarks';
import { TyreSmoke } from './effects/tyreSmoke';
import { DriverInput } from './input/driverInput';
import { GamepadInput } from './input/gamepad';
import { Keyboard } from './input/keyboard';
import { Simulation } from './physics/simulation';
import { DriftScore } from './score/driftScore';
import { createCreditsDialog } from './ui/creditsDialog';
import { DebugPanel } from './ui/debugPanel';
import { Hud } from './ui/hud';
import { createNightEnvironment } from './world/environment';
import { createLighting } from './world/lighting';
import { createTrackColliders, createTrackVisuals, TRACK_SPAWN } from './world/testTrack';

async function start(hud: Hud): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  // Very sharp screens would cost a lot of GPU time for little visible gain.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;

  // A copy, because the debug panel changes it.
  const config: CarConfig = { ...defaultCarConfig };
  // Both downloads run at the same time.
  const [simulation, carModel] = await Promise.all([Simulation.create(), CarModel.load()]);
  createTrackColliders(simulation.world);
  const vehicle = new Vehicle(simulation.world, config, TRACK_SPAWN);

  const scene = new THREE.Scene();
  scene.environment = createNightEnvironment(renderer);
  const lighting = createLighting(scene);
  createTrackVisuals(scene);
  scene.add(carModel.root);

  const smoke = new TyreSmoke();
  const skidMarks = new SkidMarks();
  scene.add(skidMarks.mesh, smoke.points);

  const chase = new ChaseCamera();
  const audio = new CarAudio(window);
  const score = new DriftScore();
  const ui = document.querySelector<HTMLElement>('#ui')!;
  const debugPanel = new DebugPanel(ui, config, () => vehicle.applyConfig());
  const credits = createCreditsDialog(ui);

  const input = new DriverInput(config);
  const reset = () => {
    vehicle.reset();
    input.reset();
    score.cancelCombo();
    chase.snap();
  };
  const keyboard = new Keyboard(window, {
    KeyR: reset,
    KeyM: () => hud.showMuted(audio.toggleMute()),
    F1: () => debugPanel.toggle(),
  });
  const gamepad = new GamepadInput(reset);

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

    const controls = input.update(keyboard.read(), gamepad.read(), frameTime);
    const alpha = simulation.advance(
      frameTime,
      (dt) => vehicle.applyForces(controls, dt),
      () => vehicle.capturePose(),
    );
    const { slipAngle, speed } = vehicle;
    const nitro = vehicle.nitro.active;

    carModel.update(vehicle, alpha, lightState(controls, vehicle.forwardSpeed));
    lighting.follow(carModel.root.position);
    const { position, quaternion: rotation } = carModel.root;
    chase.update({ position, rotation, slipAngle, speed, nitro }, frameTime);

    let skid = 0;
    vehicle.wheels.forEach((wheel, i) => {
      if (wheel.isFront) return;
      skid = Math.max(skid, wheel.skid);
      skidMarks.draw(i, wheel.contact, wheel.skid);
      if (speed > 3) smoke.emit(i, wheel.contact, vehicle.body.linvel(), wheel.skid, frameTime);
    });
    smoke.update(frameTime);

    score.update(vehicle.drift.isDrifting, slipAngle, speed, frameTime);
    audio.update({ speed, throttle: controls.throttle, skid, nitro }, frameTime);
    hud.update({ speed, nitro: vehicle.nitro.level, drifting: vehicle.drift.isDrifting, slipAngle, score });
    renderer.render(scene, chase.camera);
  });

  hud.showGame(audio.muted, {
    toggleMute: () => audio.toggleMute(),
    openCredits: () => credits.showModal(),
  });
}

const hud = new Hud(document.querySelector<HTMLElement>('#ui')!);
start(hud).catch((error: unknown) => {
  console.error(error);
  hud.showError();
});
