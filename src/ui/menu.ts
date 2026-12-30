import { cleanRoomCode } from '../net/room';
import { element } from './element';
import { strings } from './strings';

export interface MenuActions {
  solo: () => void;
  garage: () => void;
  settings: () => void;
  /** Without a code a new room is made. Rejects when the connection fails. */
  friends: (name: string, code: string | null) => Promise<void>;
}

/** The first screen, and the form for playing with friends. */
export class Menu {
  private readonly root = element('div', 'menu');
  private readonly main = element('div', 'menu-page');
  private readonly friends = document.createElement('form');
  private readonly solo: HTMLButtonElement;
  private readonly friendsButton: HTMLButtonElement;
  private readonly garage: HTMLButtonElement;
  private readonly note = element('p', 'menu-note');
  private readonly name = createInput(strings.room.name, 14);
  private readonly code = createInput(strings.room.code, 12);

  constructor(parent: HTMLElement, private readonly actions: MenuActions, private readonly isOnline: boolean, name: string, invited: string | null) {
    const text = strings.menu;
    this.solo = createButton(text.solo, actions.solo, 'primary');
    this.friendsButton = createButton(text.friends, () => this.openFriends());
    this.friendsButton.disabled = !isOnline;
    this.garage = createButton(text.garage, actions.garage);
    this.main.append(
      element('h1', '', 'KONTRA'), element('p', '', text.tagline),
      this.solo, this.friendsButton, this.garage, createButton(text.settings, actions.settings),
    );
    if (!isOnline) this.main.append(element('p', 'menu-note', text.offline));

    this.friends.className = 'menu-page';
    this.name.input.value = name;
    this.code.input.value = invited ?? '';
    this.code.input.autocapitalize = 'characters';
    const join = element('button', 'primary', strings.room.join);
    const create = createButton(strings.room.create, () => void this.connect(null));
    const back = createButton(strings.room.back, () => this.showPage(this.main));
    create.type = back.type = 'button';
    this.friends.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.connect(cleanRoomCode(this.code.input.value));
    });
    this.friends.append(element('h2', '', text.friends), this.name.row, this.code.row, join, create, back, this.note);
    this.root.append(this.main, this.friends);
    parent.append(this.root);
    this.showPage(this.main);
  }

  /** Mid-game the menu offers to continue, and only what your seat allows. */
  setProgress(started: boolean, inRoom: boolean, isDriver: boolean): void {
    this.solo.textContent = started ? strings.menu.resume : strings.menu.solo;
    this.friendsButton.disabled = !this.isOnline || inRoom;
    this.garage.disabled = !isDriver;
  }

  show(visible: boolean): void {
    this.root.hidden = !visible;
    if (visible) this.showPage(this.main);
  }

  openFriends(): void {
    this.showPage(this.friends);
    this.name.input.focus();
  }

  private showPage(page: HTMLElement): void {
    this.main.hidden = page !== this.main;
    this.friends.hidden = page !== this.friends;
    this.note.textContent = '';
  }

  private async connect(code: string | null): Promise<void> {
    const name = this.name.input.value.trim();
    if (!name) {
      this.note.textContent = strings.room.needName;
      this.name.input.focus();
      return;
    }
    if (code === '') {
      this.note.textContent = strings.room.needCode;
      this.code.input.focus();
      return;
    }
    const buttons = this.friends.querySelectorAll('button');
    buttons.forEach((button) => (button.disabled = true));
    this.note.textContent = strings.room.connecting;
    try {
      await this.actions.friends(name, code);
    } catch (error) {
      console.error(error);
      this.note.textContent = strings.room.failed;
    } finally {
      buttons.forEach((button) => (button.disabled = false));
    }
  }
}

function createButton(label: string, action: () => void, style = ''): HTMLButtonElement {
  const button = element('button', style, label) as HTMLButtonElement;
  button.addEventListener('click', action);
  return button;
}

function createInput(label: string, maxLength: number) {
  const row = element('label', 'menu-field');
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = maxLength;
  input.autocomplete = 'off';
  row.append(element('span', '', label), input);
  return { row, input };
}
