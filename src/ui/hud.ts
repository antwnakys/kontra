import type { CarFrame } from '../play/carFrame';
import type { ScoreEvent } from '../score/score';
import { element } from './element';
import { strings } from './strings';
import './style.css';

/** Metres to the waypoint, and its direction seen from the camera. */
export interface WaypointHint {
  distance: number;
  angle: number;
}

export interface HudActions {
  toggleMute: () => void;
  openCredits: () => void;
  openMenu: () => void;
  openRoom: () => void;
}

const numbers = new Intl.NumberFormat('el-GR');

/** Text on top of the 3D view. Plain HTML, no framework. */
export class Hud {
  private readonly message = element('p', 'message', strings.loading);
  private readonly speed = element('span', 'speed', '0');
  private readonly nitro = element('div', 'nitro-fill');
  private readonly drift = element('div', 'drift');
  private readonly angle = element('div', 'drift-angle');
  private readonly combo = element('div', 'drift-combo');
  private readonly damage = element('div', 'damage-fill');
  private readonly wanted = element('div', 'wanted');
  private readonly wantedText = element('div', 'wanted-text');
  private readonly pips = Array.from({ length: 5 }, () => element('i', ''));
  private readonly popups = element('div', 'popups');
  private readonly banner = element('div', 'banner');
  private readonly waypoint = element('div', 'waypoint');
  private readonly arrow = element('span', 'waypoint-arrow', '▲');
  private readonly distance = element('span', '');
  private readonly help = element('dl', 'help');
  private readonly gameParts: HTMLElement[] = [];
  private room!: HTMLElement;
  private readonly notice = element('div', 'notice');
  private bannerTimer = 0;
  private readonly total = element('div', 'total');
  private readonly mute = element('button', '');

  constructor(private readonly root: HTMLElement) {
    root.append(this.message);
  }

  showGame(muted: boolean, actions: HudActions): void {
    this.message.remove();

    const speedometer = element('div', 'speedometer');
    speedometer.append(this.speed, element('span', 'unit', strings.speedUnit));
    const nitroBar = element('div', 'nitro-bar');
    nitroBar.append(this.nitro);
    const dashboard = element('div', 'dashboard');
    const damageBar = element('div', 'damage-bar');
    damageBar.append(this.damage);
    dashboard.append(
      speedometer, element('div', 'bar-label', strings.nitro), nitroBar, element('div', 'bar-label', strings.damage), damageBar,
    );
    const pips = element('div', 'pips');
    pips.append(...this.pips);
    this.wanted.append(this.wantedText, pips);
    this.waypoint.append(this.arrow, this.distance);

    this.drift.append(this.angle, this.combo);

    this.setPassenger(false);
    this.hideHelpLater();
    this.showMuted(muted);
    this.mute.addEventListener('click', () => {
      // Otherwise Space would press the button again while driving.
      this.mute.blur();
      actions.toggleMute();
    });
    const createButton = (label: string, action: () => void) => {
      const button = element('button', '', label);
      button.addEventListener('click', () => {
        button.blur();
        action();
      });
      return button;
    };
    this.room = createButton(strings.room.title, actions.openRoom);
    this.room.hidden = true;
    const buttons = element('nav', 'buttons');
    buttons.append(
      this.mute,
      this.room,
      createButton(strings.menu.menu, actions.openMenu),
      createButton(strings.credits.button, actions.openCredits),
    );

    // The map's license asks for this to be visible.
    const mapCredit = element('a', 'map-credit', strings.mapCredit) as HTMLAnchorElement;
    mapCredit.href = 'https://www.openstreetmap.org/copyright';
    mapCredit.target = '_blank';
    mapCredit.rel = 'noopener';
    this.root.append(mapCredit);

    // Shown by CSS on phones that are held upright.
    const notice = element('p', 'touch-notice', strings.rotate);
    this.gameParts.push(dashboard, this.total, this.drift, this.wanted, this.popups, this.waypoint, this.help, notice);
    this.root.append(
      dashboard, this.total, this.drift, this.wanted, this.popups, this.banner, this.notice, this.waypoint, this.help, buttons, notice,
    );
  }

  /** The menu and the garage show the car without numbers around it. */
  setPlaying(playing: boolean): void {
    for (const part of this.gameParts) part.classList.toggle('off', !playing);
  }

  /** A quiet line that stays as long as it is true. */
  setNotice(text: string): void {
    setText(this.notice, text);
  }

  setInRoom(inRoom: boolean): void {
    this.room.hidden = !inRoom;
  }

  /** Passengers have different keys. */
  setPassenger(isPassenger: boolean): void {
    const controls = isPassenger ? strings.passengerControls : strings.controls;
    this.help.replaceChildren(
      ...controls.flatMap(([key, action]) => [element('dt', '', key), element('dd', '', action)]),
    );
  }

  showError(): void {
    this.message.textContent = strings.startError;
    this.root.replaceChildren(this.message);
  }

  showMuted(muted: boolean): void {
    this.mute.textContent = muted ? strings.soundOff : strings.soundOn;
  }

  /** Once you know the keys they only cover the view. H brings them back. */
  private hideHelpLater(): void {
    window.setTimeout(() => (this.help.hidden = true), 25000);
  }

  toggleHelp(): void {
    this.help.hidden = !this.help.hidden;
  }

  /** A big message in the middle for a few seconds. */
  showBanner(title: string, text = ''): void {
    this.banner.replaceChildren(element('strong', '', title), element('span', '', text));
    this.banner.classList.add('visible');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => this.banner.classList.remove('visible'), 2600);
  }

  showEvent({ kind, points }: ScoreEvent): void {
    const sign = kind === 'lost' ? '−' : '+';
    const popup = element('div', `popup ${kind}`, `${strings.tricks[kind]} ${sign}${numbers.format(points)}`);
    this.popups.prepend(popup);
    while (this.popups.children.length > 4) this.popups.lastElementChild!.remove();
    window.setTimeout(() => popup.remove(), 1800);
  }

  update(frame: CarFrame, waypoint: WaypointHint | null): void {
    const { speed, nitroLevel, drifting, slipAngle, damage, heat, escaping, arrest, total, combo, multiplier } = frame;
    this.damage.style.transform = `scaleX(${damage.toFixed(2)})`;
    this.wanted.classList.toggle('visible', heat > 0);
    setText(this.wantedText, arrest > 0.1 ? strings.arrest : escaping > 0.15 ? strings.hiding : strings.wanted);
    this.wanted.classList.toggle('danger', arrest > 0.1);
    this.pips.forEach((pip, i) => pip.classList.toggle('on', i < (arrest > 0.1 ? arrest * 5 : heat)));
    this.waypoint.hidden = !waypoint;
    if (waypoint) {
      setText(this.distance, `${Math.round(waypoint.distance / 5) * 5} μ.`);
      this.arrow.style.rotate = `${waypoint.angle.toFixed(2)}rad`;
    }

    setText(this.speed, String(Math.round(speed * 3.6)));
    this.nitro.style.transform = `scaleX(${nitroLevel.toFixed(3)})`;
    setText(this.total, `${strings.points}: ${numbers.format(total)}`);
    this.drift.classList.toggle('visible', combo >= 1);
    if (combo < 1) return;
    const degrees = drifting ? Math.round((Math.abs(slipAngle) * 180) / Math.PI) : 0;
    setText(this.angle, `${degrees}°`);
    setText(this.combo, `${numbers.format(Math.round(combo))}  ×${multiplier}`);
  }
}

/** Touching the page is slow, so only do it when the text really changed. */
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}
