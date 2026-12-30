import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { Member } from './seats';
import type { Transport, TransportHandlers } from './transport';

const JOIN_TIMEOUT = 12000;

/** Uses one Supabase Realtime channel per room: broadcast for messages, presence for the player list. */
export class SupabaseTransport implements Transport {
  private readonly client: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private me: Member | null = null;
  private connected = false;

  constructor(url: string, publishableKey: string) {
    this.client = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 40 } },
    });
  }

  connect(room: string, me: Member, handlers: TransportHandlers): Promise<void> {
    this.me = me;
    const channel = this.client.channel(`kontra:${room}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: me.id } },
    });
    this.channel = channel;
    channel.on('broadcast', { event: 'm' }, ({ payload }) => {
      const { type, data, from } = payload as { type: string; data: unknown; from: string };
      handlers.message(type, data, from);
    });
    channel.on('presence', { event: 'sync' }, () => {
      // Every key can hold several entries for a moment while one is replaced.
      const members = Object.values(channel.presenceState<Member>()).map((entries) => entries.at(-1)!);
      handlers.members(members.map(({ id, name, wants, since }) => ({ id, name, wants, since })));
    });
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('No answer from Supabase')), JOIN_TIMEOUT);
      channel.subscribe((status) => {
        const connected = status === 'SUBSCRIBED';
        this.connected = connected;
        handlers.status(connected);
        if (!connected) return;
        clearTimeout(timeout);
        // After a reconnect the server has forgotten us, so say hello again.
        void channel.track(this.me!);
        resolve();
      });
    });
  }

  send(type: string, data: unknown): void {
    // Otherwise the library would send every message as a separate web request.
    if (!this.connected) return;
    void this.channel?.send({ type: 'broadcast', event: 'm', payload: { type, data, from: this.me!.id } });
  }

  updateMe(me: Member): void {
    this.me = me;
    if (this.connected) void this.channel?.track(me);
  }

  leave(): void {
    if (this.channel) void this.client.removeChannel(this.channel);
    this.channel = null;
    this.connected = false;
  }
}
