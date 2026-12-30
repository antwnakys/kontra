import { saveAppearance, type Appearance } from '../car/appearance';
import { element } from './element';
import { strings } from './strings';

const PAINTS = [0xbc2a10, 0xe8e6e0, 0x101216, 0x5d6470, 0x0f3d8c, 0x0d6b52, 0xe0a100, 0xd4500f, 0x5a1f8a, 0x8fb7c9, 0x6b1020, 0xc2b28a];
const RIMS = [0xd8dade, 0x15161a, 0xb88a2b, 0xa3392a, 0xe9e7e0, 0x3a63b8];
const NEONS = [null, 0x18d5ff, 0xff2bd0, 0x37ff5a, 0xff7a1a, 0x7a3cff, 0xff2222, 0xf4f0ff];
const RIDE_HEIGHTS = [-0.075, -0.04, 0, 0.06];

/** Every choice shows on the car at once and is remembered on this device. */
export class GaragePanel {
  private readonly panel = element('aside', 'side-panel garage');
  private readonly refreshers: (() => void)[] = [];

  constructor(parent: HTMLElement, private readonly appearance: Appearance, private readonly onChange: () => void, onClose: () => void) {
    const text = strings.garage;
    const done = element('button', 'primary', text.done);
    done.addEventListener('click', onClose);
    this.panel.append(
      element('h2', '', text.title),
      this.colors(text.paint, 'paint', PAINTS),
      this.choices(text.finish, 'finish', text.finishes),
      this.colors(text.rims, 'rims', RIMS),
      this.numbers(text.rideHeight, 'rideHeight', RIDE_HEIGHTS, text.rideHeights),
      this.choices(text.exhaust, 'exhaust', text.exhausts),
      this.choices(text.spoiler, 'spoiler', text.spoilers),
      this.colors(text.neon, 'neon', NEONS),
      this.numbers(text.soundSystem, 'soundSystem', [0, 1, 2, 3], text.soundSystems),
      done,
    );
    this.panel.hidden = true;
    parent.append(this.panel);
  }

  show(visible: boolean): void {
    this.panel.hidden = !visible;
    this.refreshers.forEach((refresh) => refresh());
  }

  private colors<K extends 'paint' | 'rims' | 'neon'>(label: string, key: K, values: Appearance[K][]): HTMLElement {
    return this.group(label, key, values.map((value) => {
      const button = element('button', 'swatch', value === null ? strings.garage.none : '');
      if (value !== null) {
        button.style.background = `#${value.toString(16).padStart(6, '0')}`;
        button.setAttribute('aria-label', `${label} ${button.style.background}`);
      }
      return { value, button };
    }));
  }

  private choices<K extends 'finish' | 'exhaust' | 'spoiler'>(label: string, key: K, names: Record<Appearance[K], string>): HTMLElement {
    const entries = Object.entries(names) as [Appearance[K], string][];
    return this.group(label, key, entries.map(([value, name]) => ({ value, button: element('button', '', name) })));
  }

  private numbers(label: string, key: 'rideHeight' | 'soundSystem', values: number[], names: readonly string[]): HTMLElement {
    return this.group(label, key, values.map((value, i) => ({ value, button: element('button', '', names[i]) })));
  }

  private group<K extends keyof Appearance>(
    label: string, key: K, options: { value: Appearance[K]; button: HTMLElement }[],
  ): HTMLElement {
    const refresh = () => {
      for (const { value, button } of options) {
        button.setAttribute('aria-pressed', String(this.appearance[key] === value));
      }
    };
    for (const { value, button } of options) {
      button.addEventListener('click', () => {
        this.appearance[key] = value;
        saveAppearance(this.appearance);
        refresh();
        this.onChange();
      });
    }
    this.refreshers.push(refresh);
    const row = element('div', 'options');
    row.append(...options.map(({ button }) => button));
    const group = element('section', '');
    group.append(element('h3', '', label), row);
    return group;
  }
}
