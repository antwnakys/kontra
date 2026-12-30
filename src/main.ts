import { Game } from './game';
import { loadSettings } from './settings';
import { Hud } from './ui/hud';

async function start(): Promise<void> {
  const ui = document.querySelector<HTMLElement>('#ui')!;
  const hud = new Hud(ui);
  try {
    const settings = loadSettings();
    const requested = new URLSearchParams(location.search).get('map');
    if (requested === 'athens' || requested === 'track') settings.world = requested;
    const game = await Game.create(hud, ui, settings);
    game.start();
    // For checking things by hand in the browser console; not in the published game.
    if (import.meta.env.DEV) Object.assign(window, { game });
  } catch (error) {
    console.error(error);
    hud.showError();
  }
}

void start();
