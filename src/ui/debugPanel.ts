import type { CarConfig } from '../car/config';
import { SLIDER_GROUPS } from '../car/configSliders';
import { element } from './element';
import { strings } from './strings';

/** Sliders that change the handling while you drive. Opens with F1. */
export class DebugPanel {
  private readonly panel = element('aside', 'debug-panel');
  private readonly refreshers: (() => void)[] = [];
  private readonly defaults: CarConfig;

  constructor(parent: HTMLElement, private readonly config: CarConfig, private readonly onChange: () => void) {
    this.defaults = { ...config };
    this.panel.hidden = true;
    this.panel.append(element('h2', '', strings.debug.title), this.createButtons());
    SLIDER_GROUPS.forEach(({ title, sliders }, i) => {
      const group = document.createElement('details');
      group.open = i === 0;
      group.append(element('summary', '', title), ...sliders.map((slider) => this.createRow(slider)));
      this.panel.append(group);
    });
    parent.append(this.panel);
  }

  toggle(): void {
    this.panel.hidden = !this.panel.hidden;
  }

  private createRow({ key, label, min, max, step }: (typeof SLIDER_GROUPS)[number]['sliders'][number]) {
    const row = element('label', 'debug-row');
    row.title = key;
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min, max, step });
    const value = element('output', '');
    const refresh = () => {
      input.value = String(this.config[key]);
      value.textContent = String(this.config[key]);
    };
    input.addEventListener('input', () => {
      this.config[key] = Number(input.value);
      value.textContent = input.value;
      this.onChange();
    });
    // Give the keyboard back to the car after dragging.
    input.addEventListener('change', () => input.blur());
    this.refreshers.push(refresh);
    refresh();
    row.append(element('span', '', label), value, input);
    return row;
  }

  private createButtons(): HTMLElement {
    const copy = element('button', '', strings.debug.copy) as HTMLButtonElement;
    copy.addEventListener('click', async () => {
      copy.blur();
      const copied = await copyText(formatConfig(this.config));
      copy.textContent = copied ? strings.debug.copied : strings.debug.copyFailed;
      setTimeout(() => (copy.textContent = strings.debug.copy), 1500);
    });
    const reset = element('button', '', strings.debug.reset) as HTMLButtonElement;
    reset.addEventListener('click', () => {
      reset.blur();
      Object.assign(this.config, this.defaults);
      this.refreshers.forEach((refresh) => refresh());
      this.onChange();
    });
    const buttons = element('div', 'debug-buttons');
    buttons.append(copy, reset);
    return buttons;
  }
}

/** Ready to paste over defaultCarConfig in src/car/config.ts. */
export function formatConfig(config: CarConfig): string {
  const lines = Object.entries(config).map(([key, value]) => {
    const text = typeof value === 'object'
      ? `{ ${Object.entries(value).map(([axis, size]) => `${axis}: ${size}`).join(', ')} }`
      : String(value);
    return `  ${key}: ${text},`;
  });
  return `export const defaultCarConfig: CarConfig = {\n${lines.join('\n')}\n};\n`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
