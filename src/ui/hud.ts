import type { DriftScore } from '../score/driftScore';
import { element } from './element';
import { strings } from './strings';
import './style.css';

export interface HudState {
  speed: number;
  nitro: number;
  drifting: boolean;
  slipAngle: number;
  score: DriftScore;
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
    dashboard.append(speedometer, element('div', 'nitro-label', strings.nitro), nitroBar);

    this.drift.append(this.angle, this.combo);

    const help = element('dl', 'help');
    for (const [key, action] of strings.controls) {
      help.append(element('dt', '', key), element('dd', '', action));
    }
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
    this.root.append(dashboard, this.total, this.drift, help, buttons, notice);
  }

  showError(): void {
    this.message.textContent = strings.startError;
    this.root.replaceChildren(this.message);
  }

  showMuted(muted: boolean): void {
    this.mute.textContent = muted ? strings.soundOff : strings.soundOn;
  }

  update({ speed, nitro, drifting, slipAngle, score }: HudState): void {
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
