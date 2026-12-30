import { element } from '../ui/element';
import { strings } from '../ui/strings';
import { NO_INPUT, type DriverControls } from './controls';

/** Finger travel for full steering, in CSS pixels. */
const STEER_RANGE = 62;

/** On-screen controls: a steering area on the left, pedals and buttons on the right. */
export class TouchControls {
  private readonly root = element('div', 'touch');
  private readonly knob = element('div', 'touch-knob');
  private readonly state = { ...NO_INPUT };
  private finger: { id: number; startX: number } | null = null;
  private readonly driving: HTMLElement[] = [];

  /** `actions`: small buttons along the top, in order. */
  constructor(parent: HTMLElement, actions: [label: string, action: () => void][]) {
    const pad = element('div', 'touch-steer');
    pad.append(this.knob);
    pad.addEventListener('pointerdown', (event) => {
      this.finger = { id: event.pointerId, startX: event.clientX };
      pad.setPointerCapture(event.pointerId);
    });
    pad.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.finger?.id) return;
      const share = Math.min(Math.max((event.clientX - this.finger.startX) / STEER_RANGE, -1), 1);
      this.state.steer = Math.sign(share) * Math.abs(share) ** 1.3;
      this.knob.style.translate = `${share * STEER_RANGE}px`;
    });
    const release = () => {
      this.finger = null;
      this.state.steer = 0;
      this.knob.style.translate = '0px';
    };
    pad.addEventListener('pointerup', release);
    pad.addEventListener('pointercancel', release);

    const pedals = element('div', 'touch-pedals');
    pedals.append(
      this.createHold(strings.touch.nitro, 'nitro', (on) => (this.state.nitro = on)),
      this.createHold(strings.touch.handbrake, 'handbrake', (on) => (this.state.handbrake = on)),
      this.createHold(strings.touch.brake, 'brake', (on) => (this.state.brake = on ? 1 : 0)),
      this.createHold(strings.touch.gas, 'gas', (on) => (this.state.throttle = on ? 1 : 0)),
    );
    this.driving.push(pad, pedals);

    const bar = element('div', 'touch-bar');
    for (const [label, action] of actions) {
      const button = element('button', '', label);
      button.addEventListener('click', action);
      bar.append(button);
    }
    this.root.append(pad, pedals, bar);
    // Holding a finger down must not open the browser's menu.
    this.root.addEventListener('contextmenu', (event) => event.preventDefault());
    parent.append(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  /** Passengers do not need pedals. */
  setDriving(driving: boolean): void {
    for (const part of this.driving) part.hidden = !driving;
    if (!driving) Object.assign(this.state, NO_INPUT);
  }

  read(): DriverControls {
    return { ...this.state };
  }

  private createHold(label: string, name: string, change: (on: boolean) => void): HTMLElement {
    const button = element('div', `touch-button ${name}`, label);
    button.addEventListener('pointerdown', (event) => {
      button.setPointerCapture(event.pointerId);
      button.classList.add('held');
      change(true);
    });
    const release = () => {
      button.classList.remove('held');
      change(false);
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    return button;
  }
}

export const hasTouch = () => window.matchMedia('(hover: none) and (pointer: coarse)').matches;
