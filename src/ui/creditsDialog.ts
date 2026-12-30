import { element } from './element';
import { strings } from './strings';

/** The car model's license requires naming its author where players can see it. */
export function createCreditsDialog(parent: HTMLElement): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'credits';
  dialog.append(element('h2', '', strings.credits.title));
  for (const { text, links } of strings.credits.entries) {
    const paragraph = element('p', '', text);
    for (const { label, url } of links) {
      const link = element('a', '', label) as HTMLAnchorElement;
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      paragraph.append(' ', link);
    }
    dialog.append(paragraph);
  }
  const close = element('button', '', strings.credits.close);
  close.addEventListener('click', () => dialog.close());
  dialog.append(close);
  parent.append(dialog);
  return dialog;
}
