import * as THREE from 'three';
import { CarAudio } from './audio/carAudio';
import { CameraRig } from './camera/cameraRig';
import { defaultCarConfig, type CarConfig } from './car/config';
import { lightState } from './car/lights';
import { Damage } from './car/damage';
import { CarModel } from './car/model';
import { Vehicle, type SpawnPoint } from './car/vehicle';
import { SkidMarks } from './effects/skidMarks';
import { Smoke } from './effects/smoke';
import { DriverInput } from './input/driverInput';
import { GamepadInput } from './input/gamepad';
import { NO_INPUT } from './input/controls';
import { Keyboard } from './input/keyboard';
import { Simulation } from './physics/simulation';
import { QualityGuard } from './render/qualityGuard';
import { GameRenderer, type Quality } from './render/renderer';
import type { Offence } from './police/heat';
import { Police } from './police/police';
import { NearMisses } from './score/nearMiss';
import { Score } from './score/score';
import { saveSettings, type Settings } from './settings';
import type { AiPose } from './traffic/aiCar';
import { FleetView } from './traffic/fleetView';
import { Traffic, type Player } from './traffic/traffic';
import { createCreditsDialog } from './ui/creditsDialog';
import { DebugPanel } from './ui/debugPanel';
import type { Hud } from './ui/hud';
import { MapView } from './ui/mapView';
import { strings } from './ui/strings';
import { createSettingsDialog } from './ui/settingsDialog';
import { createNightEnvironment } from './world/environment';
import type { Knockables } from './world/knockables';
import { Lighting } from './world/lighting';
import { createSky } from './world/sky';
import { loadWorld, type GameWorld } from './world/world';

/** Speed lost per unit of street furniture weight, as a share. */
const KNOCK_SLOWDOWN = 0.012;
const TRAFFIC_CARS = { low: 12, medium: 20, high: 26 } as const;
/** Impacts above this (m/s) break the combo. */
const COMBO_BREAK = 5;
const FINE_SHARE = 0.3;
const SPEEDING = 28;
const WAYPOINT_RADIUS = 12;

/** Everything that exists while you drive, and the loop that moves it. */
export class Game {
  private readonly scene = new THREE.Scene();
  private readonly camera: CameraRig;
  private readonly renderer: GameRenderer;
  private readonly guard = new QualityGuard();
  private readonly lighting: Lighting;
  private readonly knockables: Knockables | null;
  private readonly smoke = new Smoke();
  private readonly engineSmoke = new Smoke(new THREE.Color(0.05, 0.05, 0.06), 0.75);
  private readonly skidMarks = new SkidMarks();
  private readonly audio: CarAudio;
  private readonly score = new Score();
  private readonly input: DriverInput;
  private readonly keyboard: Keyboard;
  private readonly gamepad: GamepadInput;
  private readonly vehicle: Vehicle;
  private readonly damage = new Damage();
  private readonly nearMisses = new NearMisses();
  private readonly fleet = new FleetView();
  private readonly traffic: Traffic | null = null;
  private readonly police: Police | null = null;
  private readonly map: MapView | null = null;
  private readonly beacon = createBeacon();
  private waypoint: { x: number; z: number } | null = null;
  private airTime = 0;
  private speedingWait = 0;
  /** Seconds left while the wreck is replaced or the arrest is shown. */
  private frozen = 0;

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
    this.camera = new CameraRig(canvas, (from, to) => simulation.clearShare(from, to));
    this.renderer = new GameRenderer(canvas, this.scene, this.camera.camera);

    // A copy, because the debug panel changes it.
    const config: CarConfig = { ...defaultCarConfig };
    world.createColliders(simulation.world);
    this.vehicle = new Vehicle(simulation.world, config, world.spawn);

    this.scene.environment = createNightEnvironment(this.renderer.webgl);
    this.lighting = new Lighting(this.scene, world.lamps);
    this.knockables = world.createVisuals(this.scene, settings.quality !== 'low');
    this.scene.add(createSky(), model.root, this.skidMarks.mesh, this.smoke.points, this.engineSmoke.points);
    this.scene.add(this.fleet.group, this.beacon);
    if (world.roads) {
      this.traffic = new Traffic(simulation.world, world.roads, TRAFFIC_CARS[settings.quality]);
      this.police = new Police(simulation.world, world.roads);
      this.map = new MapView(ui, world.bounds, world.roads, (place) => (this.waypoint = place));
    }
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
      KeyN: () => this.map?.toggle(),
      KeyH: () => hud.toggleHelp(),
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
    const { vehicle, model, police } = this;
    const wanted = this.input.update(this.keyboard.read(), this.gamepad.read(), dt);
    const controls = this.frozen > 0 ? { ...NO_INPUT, handbrake: true } : wanted;
    let outcome = { escaped: false, arrested: false };
    const alpha = this.simulation.advance(
      dt,
      (step) => {
        vehicle.applyForces(controls, step);
        const player = this.player();
        const patrols = police?.units.map(({ car }) => car) ?? [];
        this.traffic?.update(player, patrols, step);
        if (police) {
          const { escaped, arrested } = police.update(player, step);
          outcome = { escaped: outcome.escaped || escaped, arrested: outcome.arrested || arrested };
        }
      },
      () => vehicle.capturePose(),
    );
    const { speed, slipAngle } = vehicle;
    const drifting = vehicle.drift.isDrifting;
    const crashed = this.handleImpact();
    this.updateTricks(crashed, dt);
    if (outcome.escaped) this.score.trick('escape', 1000);
    if (outcome.arrested) this.arrest();
    this.updateFrozen(dt);

    model.update(vehicle, alpha, lightState(controls, vehicle.forwardSpeed));
    model.setDashboard(speed);
    const poses = this.aiPoses();
    this.fleet.update(poses, dt);
    this.lighting.follow(model.root.position);
    this.camera.update(this.cameraTarget(), dt);
    this.knockThingsOver(dt);
    const skid = this.updateTyreEffects(dt);
    this.updateEngineSmoke(dt);
    this.updateWaypoint();

    this.score.update(drifting, slipAngle, speed, dt);
    this.audio.update(
      { speed, throttle: controls.throttle, skid, nitro: vehicle.nitro.active, siren: this.sirenDistance(poses) }, dt,
    );
    const { x, z, heading } = this.player();
    this.map?.update({ x, z, heading, police: poses.filter(({ kind }) => kind === 'police'), waypoint: this.waypoint }, dt);
    this.hud.update({
      speed, nitro: vehicle.nitro.level, drifting, slipAngle, score: this.score,
      damage: this.damage.level,
      heat: police?.heat.level ?? 0,
      escaping: police?.heat.escaping ?? 0,
      arrest: police?.arrest ?? 0,
      waypoint: this.waypointHint(),
    });
    this.renderer.render();

    if (!this.settings.qualityChosen) {
      const slower = this.guard.update(dt, this.settings.quality);
      if (slower) this.changeQuality(slower, false);
    }
  }

  private player(): Player {
    const { body, speed } = this.vehicle;
    const { x, z } = body.translation();
    const velocity = body.linvel();
    const { x: qx, y: qy, z: qz, w: qw } = body.rotation();
    const heading = Math.atan2(2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy));
    return { x, z, vx: velocity.x, vz: velocity.z, speed, heading };
  }

  private aiPoses(): AiPose[] {
    return [...(this.police?.units ?? []), ...(this.traffic?.cars ?? [])].map(({ car }) => car.pose);
  }

  /** Dents, damage, noise and trouble after a collision. Returns true for a real crash. */
  private handleImpact(): boolean {
    const impact = this.vehicle.takeImpact();
    if (!impact || this.frozen > 0 || !this.damage.hit(impact.strength)) return false;
    const { strength, direction } = impact;
    this.vehicle.power = this.damage.power;
    this.model.dent(direction, strength);
    this.audio.crash(Math.min(strength / 16, 1));
    if (strength > COMBO_BREAK) this.score.breakCombo();

    const { x, z } = this.player();
    const close = (pose: AiPose) => Math.hypot(pose.x - x, pose.z - z) < 5.5;
    const hitPolice = this.police?.units.some(({ car }) => close(car.pose)) ?? false;
    if (hitPolice) this.police!.heat.report('hitPolice', true);
    else if (this.traffic?.cars.some(({ car }) => close(car.pose))) this.report('hitCar');

    if (this.damage.isWrecked) {
      this.hud.showBanner(strings.messages.wrecked, strings.messages.repaired);
      this.frozen = 2.6;
    }
    return true;
  }

  private report(offence: Offence): void {
    this.police?.heat.report(offence, this.police.seesPlayer);
  }

  private updateTricks(crashed: boolean, dt: number): void {
    const player = this.player();
    for (const closeness of this.nearMisses.update(player, this.aiPoses(), crashed, dt)) {
      this.score.trick('nearMiss', 80 + closeness * 120 + player.speed * 2);
      this.report('nearMiss');
    }
    if (this.vehicle.isAirborne) {
      this.airTime += dt;
    } else {
      if (this.airTime > 0.45 && !crashed) this.score.trick('air', this.airTime * 400);
      this.airTime = 0;
    }
    this.speedingWait -= dt;
    if (player.speed > SPEEDING && this.speedingWait <= 0 && this.police?.seesPlayer) {
      this.speedingWait = 1.5;
      this.report('speeding');
    }
  }

  private arrest(): void {
    const fine = this.score.fine(FINE_SHARE);
    this.score.breakCombo();
    this.police!.standDown();
    this.hud.showBanner(strings.messages.arrested, strings.messages.fine(fine.toLocaleString('el-GR')));
    this.frozen = 2.6;
  }

  private updateFrozen(dt: number): void {
    if (this.frozen <= 0) return;
    this.frozen -= dt;
    if (this.frozen <= 0) this.respawn();
  }

  private sirenDistance(poses: AiPose[]): number | null {
    const { x, z } = this.player();
    const distances = poses.filter(({ siren }) => siren).map((pose) => Math.hypot(pose.x - x, pose.z - z));
    return distances.length > 0 ? Math.min(...distances) : null;
  }

  private updateEngineSmoke(dt: number): void {
    const { position, quaternion } = this.model.root;
    const amount = Math.max(0, this.damage.level - 0.45) * 0.9;
    const hood = new THREE.Vector3(0, 0.15, -1.5).applyQuaternion(quaternion).add(position);
    this.engineSmoke.emit(0, hood, this.vehicle.body.linvel(), amount, dt);
    this.engineSmoke.update(dt);
  }

  private updateWaypoint(): void {
    this.beacon.visible = this.waypoint !== null;
    if (!this.waypoint) return;
    const { x, z } = this.waypoint;
    this.beacon.position.set(x, 0, z);
    const player = this.player();
    if (Math.hypot(player.x - x, player.z - z) < WAYPOINT_RADIUS) {
      this.waypoint = null;
      this.score.trick('waypoint', 500);
    }
  }

  private waypointHint(): { distance: number; angle: number } | null {
    if (!this.waypoint) return null;
    const { x, z } = this.player();
    const dx = this.waypoint.x - x;
    const dz = this.waypoint.z - z;
    const view = this.camera.camera.getWorldDirection(new THREE.Vector3());
    return { distance: Math.hypot(dx, dz), angle: Math.atan2(dx, -dz) - Math.atan2(view.x, -view.z) };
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
      this.score.trick('knock', weight * 15);
      this.report('furniture');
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

  /** Repaired and upright, on the nearest street; on the test track back at the start. */
  private respawn(): void {
    const { x, z } = this.vehicle.body.translation();
    const spot: SpawnPoint = this.world.roads?.respawnPoint(x, z, 0.75) ?? this.world.spawn;
    this.vehicle.placeAt(spot);
    this.input.reset();
    this.score.breakCombo();
    this.damage.repair();
    this.vehicle.power = 1;
    this.model.repair();
    this.camera.snap();
  }

  private changeQuality(quality: Quality, chosen: boolean): void {
    this.settings.quality = quality;
    this.settings.qualityChosen ||= chosen;
    saveSettings(this.settings);
    this.renderer.setQuality(quality);
  }
}

/** A column of light over the waypoint. */
function createBeacon(): THREE.Mesh {
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(WAYPOINT_RADIUS * 0.4, WAYPOINT_RADIUS * 0.4, 90, 24, 1, true).translate(0, 45, 0),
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
