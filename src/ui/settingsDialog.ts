import { QUALITIES, type Quality } from '../render/renderer';
import { saveSettings, type Settings } from '../settings';
import type { WorldName } from '../world/world';
import { element } from './element';
import { strings } from './strings';

export function createSettingsDialog(
  parent: HTMLElement, settings: Settings, actions: { changeQuality: (quality: Quality) => void },
): { showModal: () => void } {
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog';
  const quality = createSelect(strings.settings.quality, QUALITIES, strings.settings.qualities);
  quality.select.addEventListener('change', () => actions.changeQuality(quality.select.value as Quality));

  const worlds: WorldName[] = ['athens', 'track'];
  const world = createSelect(strings.settings.world, worlds, strings.settings.worlds);
  world.select.addEventListener('change', () => {
    settings.world = world.select.value as WorldName;
    saveSettings(settings);
    // A different place needs everything rebuilt; reloading is the simplest safe way.
    location.search = '';
    location.reload();
  });

  const close = element('button', '', strings.close);
  close.addEventListener('click', () => dialog.close());
  dialog.append(element('h2', '', strings.settings.title), quality.row, world.row, close);
  parent.append(dialog);
  return {
    showModal: () => {
      quality.select.value = settings.quality;
      world.select.value = settings.world;
      dialog.showModal();
    },
  };
}

function createSelect<T extends string>(label: string, values: T[], names: Record<T, string>) {
  const row = element('label', 'field');
  const select = document.createElement('select');
  for (const value of values) select.append(new Option(names[value], value));
  row.append(element('span', '', label), select);
  return { row, select };
}
