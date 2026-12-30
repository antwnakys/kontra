import { EMOTES } from '../play/passengers';
import { element } from './element';
import { strings } from './strings';

export interface Actions {
  nitro: (on: boolean) => void;
  horn: (on: boolean) => void;
  radio: () => void;
  emote: (index: number) => void;
}

/** Buttons for what a passenger can do; they work with mouse and touch. */
export class ActionBar {
  private readonly root = element('div', 'action-bar');
  private readonly jobs = element('div', 'action-row');

  constructor(parent: HTMLElement, actions: Actions) {
    const hold = (label: string, change: (on: boolean) => void, style = '') => {
      const button = element('button', style, label);
      button.addEventListener('pointerdown', (event) => {
        button.setPointerCapture(event.pointerId);
        change(true);
      });
      button.addEventListener('pointerup', () => change(false));
      button.addEventListener('pointercancel', () => change(false));
      button.addEventListener('contextmenu', (event) => event.preventDefault());
      return button;
    };
    const click = (label: string, action: () => void) => {
      const button = element('button', '', label);
      button.addEventListener('click', () => {
        button.blur();
        action();
      });
      return button;
    };
    this.jobs.append(
      hold(strings.nitro, actions.nitro, 'primary'), hold(strings.horn, actions.horn), click('♫', actions.radio),
    );
    const emotes = element('div', 'action-row');
    emotes.append(...EMOTES.map((emote, i) => click(emote, () => actions.emote(i))));
    this.root.append(this.jobs, emotes);
    this.root.hidden = true;
    parent.append(this.root);
  }

  show(visible: boolean, withJobs: boolean): void {
    this.root.hidden = !visible;
    this.jobs.hidden = !withJobs;
  }
}
