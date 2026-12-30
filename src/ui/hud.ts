import { strings } from './strings';
import './style.css';

/** Text on top of the 3D view. Plain HTML, no framework. */
export class Hud {
  private readonly message: HTMLElement;
  private speed: HTMLElement | null = null;
  private shownSpeed = -1;

  constructor(private readonly root: HTMLElement) {
    this.message = element('p', 'message', strings.loading);
    root.append(this.message);
  }

  showGame(): void {
    this.message.remove();

    const speedometer = element('div', 'speedometer');
    this.speed = element('span', 'speed', '0');
    speedometer.append(this.speed, element('span', 'unit', strings.speedUnit));

    const help = element('dl', 'help');
    for (const [key, action] of strings.controls) {
      help.append(element('dt', '', key), element('dd', '', action));
    }
    // Shown by CSS instead of the key list on devices without a mouse.
    const notice = element('p', 'touch-notice', strings.keyboardNeeded);
    this.root.append(speedometer, help, notice);
  }

  showError(): void {
    this.message.textContent = strings.startError;
    this.root.replaceChildren(this.message);
  }

  setSpeed(metresPerSecond: number): void {
    const kmh = Math.round(Math.abs(metresPerSecond) * 3.6);
    if (!this.speed || kmh === this.shownSpeed) return;
    this.shownSpeed = kmh;
    this.speed.textContent = String(kmh);
  }
}

function element(tag: string, className: string, text = ''): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}
