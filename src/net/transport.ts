import type { Member } from './seats';

export interface TransportHandlers {
  message: (type: string, data: unknown, from: string) => void;
  /** The full list, every time somebody comes, goes or changes seat. */
  members: (members: Member[]) => void;
  /** The connection broke or came back. */
  status: (connected: boolean) => void;
}

/** A way to reach the other players. The game does not care which one. */
export interface Transport {
  connect(room: string, me: Member, handlers: TransportHandlers): Promise<void>;
  send(type: string, data: unknown): void;
  updateMe(me: Member): void;
  leave(): void;
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
/** `?net=local` connects browser tabs on one computer. For testing without Supabase. */
const isLocal = typeof location !== 'undefined' && new URLSearchParams(location.search).get('net') === 'local';

export const isOnlineAvailable = isLocal || Boolean(url && key);

/** Loaded only when somebody plays with friends. */
export async function createTransport(): Promise<Transport> {
  if (isLocal) return new (await import('./localTransport')).LocalTransport();
  if (!url || !key) throw new Error('Supabase is not configured');
  return new (await import('./supabaseTransport')).SupabaseTransport(url, key);
}
