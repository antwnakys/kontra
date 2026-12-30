import type { Messages } from './protocol';
import { assignSeats, DRIVER, type Member, type Seated } from './seats';
import type { Transport } from './transport';

/** No letters that look alike, so a code can be read out loud. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const SETTLE_TIME = 1500;

export type Handlers = { [K in keyof Messages]?: (data: Messages[K], from: string) => void };

/** One car full of friends: who is in it, who sits where, and what they tell each other. */
export class Room {
  seated: Seated[] = [];
  connected = false;
  /** Called after every change of players or seats. */
  onChange: () => void = () => {};
  handlers: Handlers = {};
  private me: Member;
  private settle: ReturnType<typeof setTimeout> | undefined;

  constructor(readonly code: string, name: string, private readonly transport: Transport, wants: number) {
    this.me = { id: createId(), name, wants, since: Date.now() };
  }

  async join(): Promise<void> {
    await this.transport.connect(this.code, this.me, {
      message: (type, data, from) => {
        // Only the driver may move the car.
        const driverOnly = type === 'state' || type === 'event' || type === 'sync';
        if (driverOnly && from !== this.driver?.id) return;
        const handler = this.handlers[type as keyof Messages] as ((data: unknown, from: string) => void) | undefined;
        try {
          handler?.(data, from);
        } catch (error) {
          // A broken message from one player must not stop the game for the others.
          console.warn('Ignored message', type, error);
        }
      },
      members: (members) => this.update(members),
      status: (connected) => {
        this.connected = connected;
        this.onChange();
      },
    });
  }

  get myId(): string {
    return this.me.id;
  }

  /** My seat, or -1 when the car is full. */
  get mySeat(): number {
    return this.seated.find(({ id }) => id === this.me.id)?.seat ?? -1;
  }

  get driver(): Seated | undefined {
    return this.seated.find(({ seat }) => seat === DRIVER);
  }

  send<K extends keyof Messages>(type: K, data: Messages[K]): void {
    this.transport.send(type, data);
  }

  /** Moves to a free seat, or asks the player who sits there to swap. */
  chooseSeat(seat: number): void {
    if (seat === this.mySeat) return;
    const owner = this.seated.find((member) => member.seat === seat);
    if (owner) this.send('swapAsk', { to: owner.id });
    else this.sit(seat);
  }

  /** The other player asked and we agreed. */
  acceptSwap(otherId: string): void {
    const other = this.seated.find(({ id }) => id === otherId);
    const mine = this.mySeat;
    if (!other || mine < 0) return;
    this.send('swapYes', { to: otherId, seat: mine });
    this.sit(other.seat);
  }

  sit(seat: number): void {
    this.me = { ...this.me, wants: seat };
    this.transport.updateMe(this.me);
    // Do not wait for our own echo.
    this.update([...this.seated.filter(({ id }) => id !== this.me.id), this.me]);
  }

  leave(): void {
    clearTimeout(this.settle);
    this.transport.leave();
  }

  private update(members: Member[]): void {
    const before = JSON.stringify(this.seated);
    this.seated = assignSeats(members);
    if (JSON.stringify(this.seated) !== before) this.onChange();
    // If the rules moved us for good, make it our own wish, so nobody jumps around
    // later. During a swap two players want one seat for a moment; wait that out.
    clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      const seat = this.mySeat;
      if (seat < 0 || seat === this.me.wants) return;
      this.me = { ...this.me, wants: seat };
      this.transport.updateMe(this.me);
    }, SETTLE_TIME);
  }
}

export function createRoomCode(): string {
  const values = crypto.getRandomValues(new Uint32Array(CODE_LENGTH));
  return [...values].map((value) => CODE_LETTERS[value % CODE_LETTERS.length]).join('');
}

export function cleanRoomCode(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

function createId(): string {
  return [...crypto.getRandomValues(new Uint32Array(2))].map((value) => value.toString(36)).join('');
}
