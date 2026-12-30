import * as THREE from 'three';
import { STATIONS } from './audio/radio';
import { CarAudio } from './audio/carAudio';
import { CameraRig, type CameraMode } from './camera/cameraRig';
import { loadAppearance, type Appearance } from './car/appearance';
import { defaultCarConfig, type CarConfig } from './car/config';
import { CarModel } from './car/model';
import { SkidMarks } from './effects/skidMarks';
import { Smoke } from './effects/smoke';
import { DriverInput } from './input/driverInput';
import { GamepadInput } from './input/gamepad';
import { Keyboard } from './input/keyboard';
import { hasTouch, TouchControls } from './input/touch';
import { encodeAi, encodeCar, type SharedState, type Waypoint } from './net/protocol';
import { RemoteCar } from './net/remoteCar';
import { createRoomCode, Room } from './net/room';
import { abilitiesOf, CO_DRIVER, DRIVER, type Abilities } from './net/seats';
import { createTransport, isOnlineAvailable } from './net/transport';
import { Simulation } from './physics/simulation';
import { headingOf, type CarFrame } from './play/carFrame';
import { Driving, rearContact, type DriveEvent } from './play/driving';
import { EMOTES, Passengers } from './play/passengers';
import { QualityGuard } from './render/qualityGuard';
import { GameRenderer, type Quality } from './render/renderer';
import { saveSettings, type Settings } from './settings';
import type { AiPose } from './traffic/aiCar';
import { FleetView } from './traffic/fleetView';
import { ActionBar } from './ui/actionBar';
import { createCreditsDialog } from './ui/creditsDialog';
import { DebugPanel } from './ui/debugPanel';
import { GaragePanel } from './ui/garagePanel';
import type { Hud, WaypointHint } from './ui/hud';
import { MapView } from './ui/mapView';
import { Menu } from './ui/menu';
import { RoomPanel } from './ui/roomPanel';
import { createSettingsDialog } from './ui/settingsDialog';
import { strings } from './ui/strings';
import { createBeacon } from './world/beacon';
import { createNightEnvironment } from './world/environment';
import type { Knockables } from './world/knockables';
import { Lighting } from './world/lighting';
import { createSky } from './world/sky';
import { loadWorld, type GameWorld } from './world/world';

const TRAFFIC_CARS: Record<Quality, number> = { low: 12, medium: 20, high: 26 };
const WAYPOINT_RADIUS = 12;
const SEND_EVERY = 1 / 20;
const LOOK_EVERY = 0.2;
const MAX_DENTS = 14;

type Screen = 'menu' | 'garage' | 'play';

/**
 * Joins everything. When you drive, the frame comes from `Driving` (physics);
 * when a friend drives, it comes from `RemoteCar` (network). From there on,
 * picture, sound and HUD do not know the difference.
 */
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
  private readonly fleet = new FleetView();
  private readonly passengers = new Passengers();
  private readonly beacon = createBeacon(WAYPOINT_RADIUS * 0.4);
  private readonly audio: CarAudio;

  private readonly config: CarConfig = { ...defaultCarConfig };
  private readonly driving: Driving;
  private readonly remote = new RemoteCar();
  private readonly input: DriverInput;
  private readonly keyboard: Keyboard;
  private readonly gamepad: GamepadInput;
  private readonly touch: TouchControls | null = null;

  private readonly map: MapView | null = null;
  private readonly menu: Menu;
  private readonly garage: GaragePanel;
  private readonly roomPanel: RoomPanel;
  private readonly actionBar: ActionBar;

  private readonly appearance = loadAppearance();
  private screen: Screen = 'menu';
  private started = false;
  private room: Room | null = null;
  private abilities: Abilities = abilitiesOf(DRIVER, []);
  private driverId: string | null = null;
  private names = new Map<string, string>();
  private waypoint: Waypoint | null = null;
  private station = 0;
  private dents: SharedState['dents'] = [];
  /** Friends who hold the nitro button right now. */
  private readonly nitroHelpers = new Set<string>();
  private ownNitro = false;
  private ownHorn = false;
  private friendHorn = false;
  private sendWait = 0;
  private lookWait = 0;
  private readonly contact = new THREE.Vector3();

  static async create(hud: Hud, ui: HTMLElement, settings: Settings): Promise<Game> {
    // All downloads run at the same time.
    const [simulation, model, world] = await Promise.all([
      Simulation.create(), CarModel.load(), loadWorld(settings.world),
    ]);
    return new Game(simulation, model, world, hud, ui, settings);
  }

  private constructor(
    simulation: Simulation,
    private readonly model: CarModel,
    world: GameWorld,
    private readonly hud: Hud,
    ui: HTMLElement,
    private readonly settings: Settings,
  ) {
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
    this.camera = new CameraRig(canvas, (from, to) => simulation.clearShare(from, to));
    this.renderer = new GameRenderer(canvas, this.scene, this.camera.camera);

    world.createColliders(simulation.world);
    this.driving = new Driving(simulation, world, this.config, TRAFFIC_CARS[settings.quality]);

    this.scene.environment = createNightEnvironment(this.renderer.webgl);
    this.lighting = new Lighting(this.scene, world.lamps);
    this.knockables = world.createVisuals(this.scene, settings.quality !== 'low');
    model.root.add(this.passengers.group);
    this.scene.add(
      createSky(), model.root, this.skidMarks.mesh, this.smoke.points, this.engineSmoke.points, this.fleet.group, this.beacon,
    );
    this.renderer.setQuality(settings.quality);
    window.addEventListener('resize', () => this.renderer.resize());

    this.audio = new CarAudio(window, settings.muted);
    this.input = new DriverInput(this.config);
    this.gamepad = new GamepadInput(() => this.respawn());

    if (world.roads) this.map = new MapView(ui, world.bounds, world.roads, (place) => this.shareWaypoint(place));
    const debugPanel = new DebugPanel(ui, this.config, () => this.driving.vehicle.applyConfig());
    const credits = createCreditsDialog(ui);
    const settingsDialog = createSettingsDialog(ui, settings, { changeQuality: (quality) => this.changeQuality(quality, true) });
    this.garage = new GaragePanel(ui, this.appearance, () => this.changeAppearance(), () => this.show('menu'));
    this.roomPanel = new RoomPanel(ui, () => this.leaveRoom());
    this.actionBar = new ActionBar(ui, {
      nitro: (on) => this.pressNitro(on),
      horn: (on) => this.pressHorn(on),
      radio: () => this.nextStation(),
      emote: (index) => this.emote(index),
    });
    const toggleMute = () => {
      settings.muted = this.audio.toggleMute();
      saveSettings(settings);
      hud.showMuted(settings.muted);
    };
    const nextCamera = () => {
      if (this.screen === 'play') this.camera.next(this.cameraTarget());
    };
    const toggleMenu = () => this.show(this.screen === 'play' ? 'menu' : 'play');
    this.keyboard = new Keyboard(
      window,
      {
        KeyR: () => this.respawn(),
        KeyM: toggleMute,
        KeyC: nextCamera,
        KeyN: () => this.map?.toggle(),
        KeyH: () => hud.toggleHelp(),
        KeyB: () => this.nextStation(),
        KeyP: () => this.roomPanel.toggle(),
        F1: () => debugPanel.toggle(),
        Escape: toggleMenu,
        ...Object.fromEntries(EMOTES.map((_, i) => [`Digit${i + 1}`, () => this.emote(i)])),
      },
      () => this.screen === 'play',
    );
    hud.showGame(settings.muted, {
      toggleMute, openCredits: () => credits.showModal(), openMenu: toggleMenu, openRoom: () => this.roomPanel.toggle(),
    });
    if (hasTouch()) {
      this.touch = new TouchControls(ui, [
        ['⟲', () => this.respawn()], ['◉', nextCamera], ['▦', () => this.map?.toggle()], ['♫', () => this.nextStation()],
      ]);
    }
    const invited = new URLSearchParams(location.search).get('room');
    this.menu = new Menu(
      ui,
      {
        solo: () => this.show('play'),
        garage: () => this.show('garage'),
        settings: () => settingsDialog.showModal(),
        friends: (name, code) => this.joinRoom(name, code),
      },
      isOnlineAvailable, settings.name, invited,
    );
    this.applyAppearance(this.appearance);
    this.passengers.setMembers([]);
    this.driving.update({ throttle: 0, brake: 0, steer: 0, handbrake: true, nitro: false }, 1 / 60);
    this.show('menu');
    if (invited && isOnlineAvailable) this.menu.openFriends();
  }

  start(): void {
    let lastTime: number | null = null;
    this.renderer.webgl.setAnimationLoop((time) => {
      this.update(lastTime === null ? 0 : (time - lastTime) / 1000);
      lastTime = time;
    });
  }

  // ---------------------------------------------------------------- every frame

  private get frame(): CarFrame {
    return this.abilities.drive ? this.driving.frame : this.remote.frame;
  }

  private update(dt: number): void {
    const now = performance.now() / 1000;
    let ai: AiPose[];
    if (this.abilities.drive) {
      this.updateDriver(dt);
      this.hud.setNotice('');
      ai = this.driving.aiPoses();
      this.sendState(ai, now, dt);
    } else {
      this.updatePassenger();
      this.remote.update(now);
      this.hud.setNotice(this.remote.isSilent(now) ? strings.room.waiting : '');
      ai = this.remote.ai;
    }
    const { frame } = this;
    this.model.update(frame, this.config, dt);
    this.fleet.update(ai, dt);
    this.lighting.follow(frame.position);
    this.camera.update(this.cameraTarget(), dt);
    this.updateSeats(dt);
    this.updateEffects(frame, dt);
    this.updateWaypoint(frame);

    this.audio.update({
      speed: frame.speed, throttle: frame.throttle, skid: frame.skid, nitro: frame.nitroActive,
      siren: sirenDistance(frame, ai), inside: this.camera.mode === 'cockpit',
    }, dt);
    this.map?.update({
      x: frame.position.x, z: frame.position.z, heading: headingOf(frame.rotation),
      police: ai.filter(({ kind }) => kind === 'police'), waypoint: this.waypoint,
    }, dt);
    this.hud.update(frame, this.waypointHint(frame));
    this.renderer.render();

    if (!this.settings.qualityChosen) {
      const slower = this.guard.update(dt, this.settings.quality);
      if (slower) this.changeQuality(slower, false);
    }
  }

  private updateDriver(dt: number): void {
    const keys = this.keyboard.read();
    const pad = this.gamepad.read();
    const touch = this.touch?.read();
    // Touch and gamepad are both analog, so one of them is enough.
    const analog = touch && (touch.throttle || touch.brake || touch.steer || touch.handbrake || touch.nitro) ? touch : pad;
    const controls = this.input.update(keys, analog, dt);
    this.pressHorn(this.keyboard.isHeld('KeyG'));
    controls.nitro = (controls.nitro && this.abilities.nitro) || this.nitroHelpers.size > 0;
    if (this.screen !== 'play') Object.assign(controls, { throttle: 0, brake: 0, steer: 0, handbrake: true, nitro: false });
    this.driving.update(controls, dt);
    for (const event of this.driving.events.splice(0)) {
      this.showEvent(event);
      this.room?.send('event', event);
    }
  }

  private updatePassenger(): void {
    if (this.abilities.nitro) this.pressNitro(this.keyboard.isHeld('ShiftLeft', 'ShiftRight'));
    if (this.abilities.radio) this.pressHorn(this.keyboard.isHeld('KeyG'));
  }

  private sendState(ai: AiPose[], now: number, dt: number): void {
    this.sendWait -= dt;
    if (!this.room || this.room.seated.length < 2 || this.sendWait > 0) return;
    this.sendWait = Math.max(this.sendWait + SEND_EVERY, 0);
    this.room.send('state', { time: now, car: encodeCar(this.driving.frame), ai: encodeAi(ai) });
  }

  private updateSeats(dt: number): void {
    const seat = Math.max(this.room?.mySeat ?? DRIVER, 0);
    const lean = Math.max(-0.12, Math.min(0.12, this.frame.steerAngle * this.frame.speed * 0.012));
    this.passengers.update(this.camera.mode === 'cockpit' ? seat : null, lean, dt);
    this.lookWait -= dt;
    if (this.room && this.lookWait <= 0) {
      this.lookWait = LOOK_EVERY;
      const [yaw, pitch] = this.camera.lookAngles;
      this.passengers.setLook(this.room.myId, yaw, pitch);
      this.room.send('look', [Math.round(yaw * 100) / 100, Math.round(pitch * 100) / 100]);
    }
  }

  private updateEffects(frame: CarFrame, dt: number): void {
    for (const side of [-1, 1] as const) {
      const contact = rearContact(frame, this.config, side, this.contact);
      const skid = frame.grounded ? frame.skid : 0;
      this.skidMarks.draw(side, contact, skid);
      if (frame.speed > 3) this.smoke.emit(side, contact, frame.velocity, skid, dt);
    }
    this.smoke.update(dt);

    const hood = this.contact.set(0, 0.15, -1.5).applyQuaternion(frame.rotation).add(frame.position);
    this.engineSmoke.emit(0, hood, frame.velocity, Math.max(0, frame.damage - 0.45) * 0.9, dt);
    this.engineSmoke.update(dt);

    const { knockables } = this;
    if (!knockables) return;
    const weight = knockables.hit(frame.position, frame.rotation, frame.velocity, frame.speed);
    if (weight > 0) {
      this.audio.crash(Math.min(weight / 8, 0.6));
      if (this.abilities.drive) this.driving.knock(weight);
    }
    knockables.update(dt);
    knockables.cull(this.camera.camera.position, this.settings.quality === 'high' ? 420 : 260);
  }

  private updateWaypoint({ position }: CarFrame): void {
    this.beacon.visible = this.waypoint !== null;
    if (!this.waypoint) return;
    const { x, z } = this.waypoint;
    this.beacon.position.set(x, 0, z);
    if (this.abilities.drive && Math.hypot(position.x - x, position.z - z) < WAYPOINT_RADIUS) {
      this.driving.reachWaypoint();
      this.shareWaypoint(null);
    }
  }

  private waypointHint({ position }: CarFrame): WaypointHint | null {
    if (!this.waypoint) return null;
    const dx = this.waypoint.x - position.x;
    const dz = this.waypoint.z - position.z;
    const view = this.camera.camera.getWorldDirection(this.contact);
    return { distance: Math.hypot(dx, dz), angle: Math.atan2(dx, -dz) - Math.atan2(view.x, -view.z) };
  }

  private cameraTarget() {
    const { position, rotation, slipAngle, speed, nitroActive } = this.frame;
    return { position, rotation, slipAngle, speed, nitro: nitroActive };
  }

  // ---------------------------------------------------------------- things that happen once

  private showEvent(event: DriveEvent): void {
    switch (event.type) {
      case 'score':
        this.hud.showEvent(event.event);
        break;
      case 'crash':
        this.model.dent(new THREE.Vector3(...event.direction), event.strength);
        this.audio.crash(Math.min(event.strength / 16, 1));
        this.dents.push({ direction: event.direction, strength: event.strength });
        if (this.dents.length > MAX_DENTS) this.dents.shift();
        break;
      case 'repair':
        this.model.repair();
        this.dents = [];
        this.camera.snap();
        break;
      case 'wrecked':
        this.hud.showBanner(strings.messages.wrecked, strings.messages.repaired);
        break;
      case 'arrested':
        this.hud.showBanner(strings.messages.arrested, strings.messages.fine(event.fine.toLocaleString('el-GR')));
        break;
    }
  }

  private respawn(): void {
    if (!this.abilities.drive || this.screen !== 'play') return;
    this.input.reset();
    this.driving.respawn();
  }

  private show(screen: Screen): void {
    this.screen = screen;
    this.started ||= screen === 'play';
    this.menu.setProgress(this.started, this.room !== null, this.abilities.drive);
    this.menu.show(screen === 'menu');
    this.garage.show(screen === 'garage');
    this.hud.setPlaying(screen === 'play');
    this.map?.setAllowed(screen === 'play' && this.abilities.map);
    this.touch?.setVisible(screen === 'play');
    this.camera.showcase = screen === 'menu';
    const mode: CameraMode = screen !== 'play' ? 'photo' : this.abilities.drive ? 'chase' : 'cockpit';
    this.camera.setMode(mode, this.cameraTarget());
    this.actionBar.show(screen === 'play' && this.room !== null, !this.abilities.drive && this.abilities.radio);
  }

  private changeAppearance(): void {
    // Passengers may prepare their own car, but keep seeing the one they sit in.
    if (!this.abilities.drive) return;
    this.applyAppearance(this.appearance);
    this.sendSync();
  }

  private applyAppearance(appearance: Appearance): void {
    this.model.setAppearance(appearance);
    this.audio.setTuning(appearance.exhaust, appearance.soundSystem);
    this.config.suspensionRest = defaultCarConfig.suspensionRest + appearance.rideHeight;
    this.driving.vehicle.applyConfig();
  }

  private changeQuality(quality: Quality, chosen: boolean): void {
    this.settings.quality = quality;
    this.settings.qualityChosen ||= chosen;
    saveSettings(this.settings);
    this.renderer.setQuality(quality);
  }

  // ---------------------------------------------------------------- what each seat can do

  private pressNitro(on: boolean): void {
    if (on === this.ownNitro || !this.abilities.nitro) return;
    this.ownNitro = on;
    if (!this.abilities.drive) this.room?.send('nitro', on);
  }

  private pressHorn(on: boolean): void {
    if (on === this.ownHorn) return;
    this.ownHorn = on;
    this.audio.setHorn(on || this.friendHorn);
    this.room?.send('horn', on);
  }

  private nextStation(): void {
    if (!this.abilities.radio) return;
    this.setStation((this.station + 1) % (STATIONS.length + 1));
    this.room?.send('radio', this.station);
  }

  private setStation(station: number): void {
    this.station = station;
    this.audio.setStation(station);
    this.roomPanel.toast(strings.radio[station] ?? '');
  }

  private emote(index: number): void {
    if (!this.room || this.screen !== 'play') return;
    this.passengers.showEmote(this.room.myId, index);
    this.room.send('emote', index);
  }

  private shareWaypoint(place: Waypoint | null): void {
    this.waypoint = place;
    this.room?.send('waypoint', place);
  }

  // ---------------------------------------------------------------- friends

  private async joinRoom(name: string, code: string | null): Promise<void> {
    this.settings.name = name;
    saveSettings(this.settings);
    const roomCode = code ?? createRoomCode();
    const room = new Room(roomCode, name, await createTransport(), code ? CO_DRIVER : DRIVER);
    room.onChange = () => this.onRoomChange();
    room.handlers = {
      state: (state) => {
        if (!this.abilities.drive) this.remote.receive(state, performance.now() / 1000);
      },
      event: (event) => this.showEvent(event),
      sync: (shared) => this.receiveSync(shared),
      waypoint: (place) => (this.waypoint = place),
      radio: (station) => this.setStation(station),
      nitro: (on, from) => (on ? this.nitroHelpers.add(from) : this.nitroHelpers.delete(from)),
      horn: (on) => {
        this.friendHorn = on;
        this.audio.setHorn(on || this.ownHorn);
      },
      emote: (index, from) => this.passengers.showEmote(from, index),
      look: ([yaw, pitch], from) => this.passengers.setLook(from, yaw, pitch),
      swapAsk: ({ to }, from) => {
        if (to === room.myId) this.roomPanel.askSwap(this.names.get(from) ?? '', () => room.acceptSwap(from));
      },
      swapYes: ({ to, seat }) => {
        if (to === room.myId) room.sit(seat);
      },
    };
    this.room = room;
    try {
      await room.join();
      await this.waitForSeat(room);
    } catch (error) {
      this.leaveRoom();
      throw error;
    }
    const url = new URL(location.href);
    url.searchParams.set('room', roomCode);
    history.replaceState(null, '', url);
    this.roomPanel.setRoom(room);
    this.roomPanel.refresh();
    this.hud.setInRoom(true);
    this.show('play');
  }

  /** The player list arrives a moment after the connection. */
  private async waitForSeat(room: Room): Promise<void> {
    for (let i = 0; i < 40; i++) {
      if (room.mySeat >= 0) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('No free seat');
  }

  private onRoomChange(): void {
    const { room } = this;
    if (!room) return;
    if (!room.connected && this.names.size > 0) this.roomPanel.toast(strings.room.lost);
    const names = new Map(room.seated.map(({ id, name }) => [id, name]));
    // Keep everything as it is until the list contains us.
    if (room.mySeat < 0) return;
    for (const [id, name] of names) {
      if (!this.names.has(id) && id !== room.myId && this.names.size > 0) this.roomPanel.toast(strings.room.joined(name));
    }
    for (const [id, name] of this.names) {
      if (names.has(id)) continue;
      this.roomPanel.toast(strings.room.left(name));
      this.nitroHelpers.delete(id);
      this.friendHorn = false;
      this.audio.setHorn(this.ownHorn);
    }
    const someoneNew = [...names.keys()].some((id) => !this.names.has(id));
    this.names = names;
    this.passengers.setMembers(room.seated);
    this.changeSeat(room.mySeat, room.driver?.id ?? null);
    this.roomPanel.refresh();
    if (someoneNew && this.abilities.drive) this.sendSync();
  }

  private changeSeat(seat: number, driverId: string | null): void {
    const drove = this.abilities.drive;
    const seenFrame = this.frame;
    this.pressNitro(false);
    this.abilities = abilitiesOf(seat, this.room?.seated ?? []);
    this.camera.seat = seat;
    if (driverId !== this.driverId) this.remote.clear();
    if (this.abilities.drive && !drove) {
      // The wheel is ours: go on from exactly where the car is.
      if (this.remote.hasNews) this.driving.takeOver(seenFrame);
      this.input.reset();
      this.roomPanel.toast(strings.room.nowDriving);
      this.sendSync();
    } else if (!this.abilities.drive && drove) {
      Object.assign(this.remote.frame, seenFrame, {
        position: seenFrame.position.clone(), rotation: seenFrame.rotation.clone(), velocity: seenFrame.velocity.clone(),
      });
      this.driving.stop();
    }
    this.driverId = driverId;
    this.touch?.setDriving(this.abilities.drive);
    this.hud.setPassenger(!this.abilities.drive);
    this.map?.setAllowed(this.screen === 'play' && this.abilities.map);
    this.actionBar.show(this.screen === 'play', !this.abilities.drive && this.abilities.radio);
    if (this.screen === 'play' && drove !== this.abilities.drive) this.show('play');
  }

  private sendSync(): void {
    this.room?.send('sync', {
      appearance: this.appearance, radio: this.station, waypoint: this.waypoint, dents: this.dents,
    });
  }

  private receiveSync({ appearance, radio, waypoint, dents }: SharedState): void {
    this.applyAppearance(appearance);
    if (radio !== this.station) this.setStation(radio);
    this.waypoint = waypoint;
    this.model.repair();
    this.dents = dents;
    for (const { direction, strength } of dents.slice(0, MAX_DENTS)) this.model.dent(new THREE.Vector3(...direction), strength);
  }

  private leaveRoom(): void {
    const { room } = this;
    this.room = null;
    room?.leave();
    this.names.clear();
    this.nitroHelpers.clear();
    this.friendHorn = false;
    this.audio.setHorn(false);
    this.changeSeat(DRIVER, null);
    this.passengers.setMembers([]);
    this.applyAppearance(this.appearance);
    this.roomPanel.setRoom(null);
    this.hud.setInRoom(false);
    const url = new URL(location.href);
    url.searchParams.delete('room');
    history.replaceState(null, '', url);
    this.show('menu');
  }
}

function sirenDistance({ position }: CarFrame, ai: AiPose[]): number | null {
  const distances = ai.filter(({ siren }) => siren).map(({ x, z }) => Math.hypot(x - position.x, z - position.z));
  return distances.length > 0 ? Math.min(...distances) : null;
}
