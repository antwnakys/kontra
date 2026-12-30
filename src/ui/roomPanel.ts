import type { Room } from '../net/room';
import { SEAT_COUNT } from '../net/seats';
import { element } from './element';
import { strings } from './strings';

/** Who sits where, the invite link, and small messages about friends. */
export class RoomPanel {
  private readonly panel = element('aside', 'side-panel room');
  private readonly code = element('strong', 'room-code');
  private readonly seats = element('div', 'seats');
  private readonly toasts = element('div', 'toasts');
  private room: Room | null = null;
  private hiding: ReturnType<typeof setTimeout> | undefined;

  constructor(parent: HTMLElement, onLeave: () => void) {
    const invite = element('button', 'primary', strings.room.invite);
    invite.addEventListener('click', async () => {
      const link = location.href;
      try {
        // Phones have their own share menu.
        if (navigator.share && window.matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'KONTRA', url: link });
        else {
          await navigator.clipboard.writeText(link);
          invite.textContent = strings.room.copied;
          setTimeout(() => (invite.textContent = strings.room.invite), 1500);
        }
      } catch {
        // The player closed the share menu, or copying is not allowed: show the link instead.
        window.prompt(strings.room.invite, link);
      }
    });
    const leave = element('button', '', strings.room.leave);
    leave.addEventListener('click', onLeave);
    this.panel.append(element('h2', '', strings.room.title), this.code, this.seats, invite, leave);
    this.panel.hidden = true;
    parent.append(this.panel, this.toasts);
  }

  setRoom(room: Room | null): void {
    this.room = room;
    this.panel.hidden = !room;
    clearTimeout(this.hiding);
    if (!room) return;
    this.code.textContent = room.code;
    // Out of the way once everybody had time to read it.
    this.hiding = setTimeout(() => (this.panel.hidden = true), 20000);
  }

  toggle(): void {
    clearTimeout(this.hiding);
    if (this.room) this.panel.hidden = !this.panel.hidden;
  }

  refresh(): void {
    const { room } = this;
    if (!room) return;
    this.seats.replaceChildren(
      ...Array.from({ length: SEAT_COUNT }, (_, seat) => {
        const owner = room.seated.find((member) => member.seat === seat);
        const isMe = owner?.id === room.myId;
        const button = element('button', 'seat');
        button.setAttribute('aria-pressed', String(isMe));
        button.append(
          element('span', 'seat-role', strings.room.seats[seat]),
          element('b', '', owner ? `${owner.name} ${isMe ? strings.room.you : ''}` : strings.room.free),
          element('small', '', strings.room.jobs[seat]),
        );
        button.addEventListener('click', () => {
          if (isMe) return;
          if (owner) this.toast(strings.room.asked);
          room.chooseSeat(seat);
        });
        return button;
      }),
    );
  }

  toast(text: string): void {
    const toast = element('div', 'toast', text);
    this.toasts.append(toast);
    setTimeout(() => toast.remove(), 3500);
  }

  askSwap(name: string, onAccept: () => void): void {
    const toast = element('div', 'toast', strings.room.swapAsk(name));
    const answer = (label: string, action: () => void, style = '') => {
      const button = element('button', style, label);
      button.addEventListener('click', () => {
        toast.remove();
        action();
      });
      return button;
    };
    toast.append(answer(strings.room.accept, onAccept, 'primary'), answer(strings.room.decline, () => {}));
    this.toasts.append(toast);
    setTimeout(() => toast.remove(), 12000);
  }
}
