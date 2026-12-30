import type { Score, ScoreEvent } from '../score/score';
import { element } from './element';
import { strings } from './strings';
import './style.css';

export interface HudState {
  speed: number;
  nitro: number;
  drifting: boolean;
  slipAngle: number;
  score: Score;
  damage: number;
  heat: number;
  /** 0..1 while hiding from the police. */
  escaping: number;
  /** 0..1 while being arrested. */
  arrest: number;
  /** Metres to the waypoint, and its direction seen from the camera; null without one. */
  waypoint: { distance: number; angle: number } | null;
}

export interface HudActions {
  toggleMute: () => void;
  openCredits: () => void;
  openSettings: () => void;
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

    for (const [key, action] of strings.controls) {
      this.help.append(element('dt', '', key), element('dd', '', action));
    }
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
    const buttons = element('nav', 'buttons');
    buttons.append(
      this.mute,
      createButton(strings.settings.title, actions.openSettings),
      createButton(strings.credits.button, actions.openCredits),
    );

    // The map's license asks for this to be visible.
    const mapCredit = element('a', 'map-credit', strings.mapCredit) as HTMLAnchorElement;
    mapCredit.href = 'https://www.openstreetmap.org/copyright';
    mapCredit.target = '_blank';
    mapCredit.rel = 'noopener';
    this.root.append(mapCredit);

    // Shown by CSS instead of the key list on devices without a mouse.
    const notice = element('p', 'touch-notice', strings.keyboardNeeded);
    this.root.append(
      dashboard, this.total, this.drift, this.wanted, this.popups, this.banner, this.waypoint, this.help, buttons, notice,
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

  private showEvent({ kind, points }: ScoreEvent): void {
    const sign = kind === 'lost' ? '−' : '+';
    const popup = element('div', `popup ${kind}`, `${strings.tricks[kind]} ${sign}${numbers.format(points)}`);
    this.popups.prepend(popup);
    while (this.popups.children.length > 4) this.popups.lastElementChild!.remove();
    window.setTimeout(() => popup.remove(), 1800);
  }

  update(state: HudState): void {
    const { speed, nitro, drifting, slipAngle, score, damage, heat, escaping, arrest, waypoint } = state;
    score.events.splice(0).forEach((event) => this.showEvent(event));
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
    this.nitro.style.transform = `scaleX(${nitro.toFixed(3)})`;
    setText(this.total, `${strings.points}: ${numbers.format(score.total)}`);
    this.drift.classList.toggle('visible', score.combo >= 1);
    if (score.combo < 1) return;
    const degrees = drifting ? Math.round((Math.abs(slipAngle) * 180) / Math.PI) : 0;
    setText(this.angle, `${degrees}°`);
    setText(this.combo, `${numbers.format(Math.round(score.combo))}  ×${score.multiplier}`);
  }
}

/** Touching the page is slow, so only do it when the text really changed. */
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}
