import * as THREE from 'three';
import { CarAudio } from './audio/carAudio';
import { CameraRig } from './camera/cameraRig';
import { defaultCarConfig, type CarConfig } from './car/config';
import { lightState } from './car/lights';
import { CarModel } from './car/model';
import { Vehicle, type SpawnPoint } from './car/vehicle';
import { SkidMarks } from './effects/skidMarks';
import { TyreSmoke } from './effects/tyreSmoke';
import { DriverInput } from './input/driverInput';
import { GamepadInput } from './input/gamepad';
import { Keyboard } from './input/keyboard';
import { Simulation } from './physics/simulation';
import { QualityGuard } from './render/qualityGuard';
import { GameRenderer, type Quality } from './render/renderer';
import { DriftScore } from './score/driftScore';
import { saveSettings, type Settings } from './settings';
import { createCreditsDialog } from './ui/creditsDialog';
import { DebugPanel } from './ui/debugPanel';
import type { Hud } from './ui/hud';
import { createSettingsDialog } from './ui/settingsDialog';
import { createNightEnvironment } from './world/environment';
import type { Knockables } from './world/knockables';
import { Lighting } from './world/lighting';
import { createSky } from './world/sky';
import { loadWorld, type GameWorld } from './world/world';

/** Speed lost per unit of street furniture weight, as a share. */
const KNOCK_SLOWDOWN = 0.012;

/** Everything that exists while you drive, and the loop that moves it. */
export class Game {
  private readonly scene = new THREE.Scene();
  private readonly camera: CameraRig;
  private readonly renderer: GameRenderer;
  private readonly guard = new QualityGuard();
  private readonly lighting: Lighting;
  private readonly knockables: Knockables | null;
  private readonly smoke = new TyreSmoke();
  private readonly skidMarks = new SkidMarks();
  private readonly audio: CarAudio;
  private readonly score = new DriftScore();
  private readonly input: DriverInput;
  private readonly keyboard: Keyboard;
  private readonly gamepad: GamepadInput;
  private readonly vehicle: Vehicle;

  static async create(hud: Hud, ui: HTMLElement, settings: Settings): Promise<Game> {
    // All downloads run at the same time.
    const [simulation, model, world] = await Promise.all([
      Simulation.create(), CarModel.load(), loadWorld(settings.world),
    ]);
    return new Game(simulation, model, world, hud, ui, settings);
  }

  private constructor(
    private readonly simulation: Simulation,
    private readonly model: CarModel,
    private readonly world: GameWorld,
    private readonly hud: Hud,
    ui: HTMLElement,
    private readonly settings: Settings,
  ) {
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
    this.camera = new CameraRig(canvas);
    this.renderer = new GameRenderer(canvas, this.scene, this.camera.camera);

    // A copy, because the debug panel changes it.
    const config: CarConfig = { ...defaultCarConfig };
    world.createColliders(simulation.world);
    this.vehicle = new Vehicle(simulation.world, config, world.spawn);

    this.scene.environment = createNightEnvironment(this.renderer.webgl);
    this.lighting = new Lighting(this.scene, world.lamps);
    this.knockables = world.createVisuals(this.scene, settings.quality !== 'low');
    this.scene.add(createSky(), model.root, this.skidMarks.mesh, this.smoke.points);
    this.renderer.setQuality(settings.quality);
    window.addEventListener('resize', () => this.renderer.resize());

    this.audio = new CarAudio(window, settings.muted);
    this.input = new DriverInput(config);
    const debugPanel = new DebugPanel(ui, config, () => this.vehicle.applyConfig());
    const credits = createCreditsDialog(ui);
    const settingsDialog = createSettingsDialog(ui, settings, {
      changeQuality: (quality) => this.changeQuality(quality, true),
    });
    const toggleMute = () => {
      settings.muted = this.audio.toggleMute();
      saveSettings(settings);
      hud.showMuted(settings.muted);
    };
    this.keyboard = new Keyboard(window, {
      KeyR: () => this.respawn(),
      KeyM: toggleMute,
      KeyC: () => this.camera.next(this.cameraTarget()),
      F1: () => debugPanel.toggle(),
    });
    this.gamepad = new GamepadInput(() => this.respawn());

    hud.showGame(settings.muted, {
      toggleMute,
      openCredits: () => credits.showModal(),
      openSettings: () => settingsDialog.showModal(),
    });
  }

  start(): void {
    let lastTime: number | null = null;
    this.renderer.webgl.setAnimationLoop((time) => {
      this.update(lastTime === null ? 0 : (time - lastTime) / 1000);
      lastTime = time;
    });
  }

  private update(dt: number): void {
    const { vehicle, model } = this;
    const controls = this.input.update(this.keyboard.read(), this.gamepad.read(), dt);
    const alpha = this.simulation.advance(
      dt,
      (step) => vehicle.applyForces(controls, step),
      () => vehicle.capturePose(),
    );
    const { speed, slipAngle } = vehicle;
    const drifting = vehicle.drift.isDrifting;

    model.update(vehicle, alpha, lightState(controls, vehicle.forwardSpeed));
    model.setDashboard(speed);
    this.lighting.follow(model.root.position);
    this.camera.update(this.cameraTarget(), dt);
    this.knockThingsOver(dt);
    const skid = this.updateTyreEffects(dt);

    this.score.update(drifting, slipAngle, speed, dt);
    this.audio.update({ speed, throttle: controls.throttle, skid, nitro: vehicle.nitro.active }, dt);
    this.hud.update({ speed, nitro: vehicle.nitro.level, drifting, slipAngle, score: this.score });
    this.renderer.render();

    if (!this.settings.qualityChosen) {
      const slower = this.guard.update(dt, this.settings.quality);
      if (slower) this.changeQuality(slower, false);
    }
  }

  private cameraTarget() {
    const { position, quaternion: rotation } = this.model.root;
    const { slipAngle, speed, nitro } = this.vehicle;
    return { position, rotation, slipAngle, speed, nitro: nitro.active };
  }

  private knockThingsOver(dt: number): void {
    const { knockables, vehicle } = this;
    if (!knockables) return;
    const velocity = vehicle.body.linvel();
    const { position, quaternion } = this.model.root;
    const weight = knockables.hit(position, quaternion, velocity, vehicle.speed);
    if (weight > 0) {
      const keep = Math.max(0.8, 1 - weight * KNOCK_SLOWDOWN);
      vehicle.body.setLinvel({ x: velocity.x * keep, y: velocity.y, z: velocity.z * keep }, true);
      this.audio.crash(Math.min(weight / 8, 0.6));
    }
    knockables.update(dt);
    knockables.cull(this.camera.camera.position, this.settings.quality === 'high' ? 420 : 260);
  }

  /** Smoke and marks from the rear tyres. Returns how hard they slide. */
  private updateTyreEffects(dt: number): number {
    const { wheels, speed, body } = this.vehicle;
    let skid = 0;
    wheels.forEach((wheel, i) => {
      if (wheel.isFront) return;
      skid = Math.max(skid, wheel.skid);
      this.skidMarks.draw(i, wheel.contact, wheel.skid);
      if (speed > 3) this.smoke.emit(i, wheel.contact, body.linvel(), wheel.skid, dt);
    });
    this.smoke.update(dt);
    return skid;
  }

  /** On the nearest street, upright; on the test track back at the start. */
  private respawn(): void {
    const { x, z } = this.vehicle.body.translation();
    const spot: SpawnPoint = this.world.roads?.respawnPoint(x, z, 0.75) ?? this.world.spawn;
    this.vehicle.placeAt(spot);
    this.input.reset();
    this.score.cancelCombo();
    this.camera.snap();
  }

  private changeQuality(quality: Quality, chosen: boolean): void {
    this.settings.quality = quality;
    this.settings.qualityChosen ||= chosen;
    saveSettings(this.settings);
    this.renderer.setQuality(quality);
  }
}
