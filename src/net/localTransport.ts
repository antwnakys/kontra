import type { Member } from './seats';
import type { Transport, TransportHandlers } from './transport';

const HEARTBEAT = 500;
const GONE_AFTER = 1800;

type Packet = { from: string } & ({ hello: Member } | { bye: true } | { type: string; data: unknown });

/** Connects tabs of the same browser. Behaves like the Supabase one, including players who vanish. */
export class LocalTransport implements Transport {
  private channel: BroadcastChannel | null = null;
  private me: Member | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly others = new Map<string, { member: Member; seen: number }>();
  private known = '';

  async connect(room: string, me: Member, handlers: TransportHandlers): Promise<void> {
    this.me = me;
    const channel = new BroadcastChannel(`kontra:${room}`);
    this.channel = channel;
    const announce = () => {
      const members = [this.me!, ...[...this.others.values()].map(({ member }) => member)];
      const list = JSON.stringify(members);
      if (list === this.known) return;
      this.known = list;
      handlers.members(members);
    };
    channel.onmessage = ({ data }: MessageEvent<Packet>) => {
      if ('hello' in data) {
        const isNew = !this.others.has(data.from);
        this.others.set(data.from, { member: data.hello, seen: Date.now() });
        if (isNew) this.hello();
        announce();
      } else if ('bye' in data) {
        this.others.delete(data.from);
        announce();
      } else {
        handlers.message(data.type, data.data, data.from);
      }
    };
    this.timer = setInterval(() => {
      this.hello();
      for (const [id, { seen }] of this.others) if (Date.now() - seen > GONE_AFTER) this.others.delete(id);
      announce();
    }, HEARTBEAT);
    this.hello();
    // Give the others a moment to answer before deciding who sits where.
    await new Promise((resolve) => setTimeout(resolve, 200));
    announce();
    handlers.status(true);
  }

  send(type: string, data: unknown): void {
    this.post({ from: this.me!.id, type, data });
  }

  updateMe(me: Member): void {
    this.me = me;
    this.hello();
  }

  leave(): void {
    clearInterval(this.timer);
    this.post({ from: this.me!.id, bye: true });
    this.channel?.close();
    this.channel = null;
  }

  private hello(): void {
    this.post({ from: this.me!.id, hello: this.me! });
  }

  private post(packet: Packet): void {
    this.channel?.postMessage(packet);
  }
}
