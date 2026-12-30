import { Quaternion, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeAi, decodeCar, encodeAi, encodeCar } from '../src/net/protocol';
import { RemoteCar } from '../src/net/remoteCar';
import { cleanRoomCode, createRoomCode, Room } from '../src/net/room';
import { abilitiesOf, assignSeats, type Member } from '../src/net/seats';
import type { Transport, TransportHandlers } from '../src/net/transport';
import { createCarFrame } from '../src/play/carFrame';
import type { AiPose } from '../src/traffic/aiCar';

const member = (id: string, wants: number, since: number): Member => ({ id, name: id, wants, since });
const seatsOf = (members: Member[]) => Object.fromEntries(assignSeats(members).map(({ id, seat }) => [id, seat]));

describe('seats', () => {
  it('gives everybody a seat, whatever they asked for', () => {
    expect(seatsOf([member('a', 0, 1), member('b', 1, 2), member('c', 1, 3), member('d', 1, 4)])).toEqual({
      a: 0, b: 1, c: 2, d: 3,
    });
  });

  it('gives the same answer in any order, and leaves a fifth player out', () => {
    const members = [member('a', 0, 1), member('b', 0, 2), member('c', 3, 3), member('d', 3, 4), member('e', 1, 5)];
    expect(seatsOf([...members].reverse())).toEqual(seatsOf(members));
    expect(assignSeats(members)).toHaveLength(4);
    expect(seatsOf(members)).not.toHaveProperty('e');
  });

  it('gives the wheel to the longest passenger when the driver leaves', () => {
    expect(seatsOf([member('c', 2, 3), member('b', 1, 2)])).toEqual({ b: 0, c: 2 });
  });

  it('hands the jobs of empty seats to the driver', () => {
    expect(abilitiesOf(0, [])).toEqual({ drive: true, map: true, nitro: true, radio: true });
    const full = [{ seat: 0 }, { seat: 1 }, { seat: 2 }];
    expect(abilitiesOf(0, full)).toEqual({ drive: true, map: false, nitro: false, radio: false });
    expect(abilitiesOf(1, full)).toEqual({ drive: false, map: true, nitro: false, radio: false });
    expect(abilitiesOf(2, full)).toEqual({ drive: false, map: false, nitro: true, radio: true });
  });
});

function frameAt(z: number) {
  const frame = createCarFrame();
  frame.position.set(1.5, 0.7, z);
  frame.rotation.copy(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4));
  Object.assign(frame, { speed: 20, slipAngle: -0.3, skid: 0.5, drifting: true, nitroActive: true, damage: 0.25, heat: 3, total: 1234, combo: 99, multiplier: 4 });
  return frame;
}

describe('car state', () => {
  it('survives packing and unpacking, and stays small', () => {
    const frame = frameAt(-40);
    const copy = decodeCar(JSON.parse(JSON.stringify(encodeCar(frame))) as number[]);
    expect(copy.position.distanceTo(frame.position)).toBeLessThan(0.01);
    expect(copy.rotation.angleTo(frame.rotation)).toBeLessThan(0.001);
    expect(copy).toMatchObject({ drifting: true, braking: false, nitroActive: true, heat: 3, total: 1234, multiplier: 4 });
    const pose: AiPose = { id: 7, kind: 'police', color: 0xffffff, x: 1, z: 2, heading: 3, braking: true, siren: true };
    expect(decodeAi(encodeAi([pose]))).toEqual([pose]);
    const message = JSON.stringify({ car: encodeCar(frame), ai: encodeAi(Array.from({ length: 30 }, () => pose)) });
    expect(message.length).toBeLessThan(2500);
  });

  it('rejects broken data', () => {
    expect(() => decodeCar([1, 2, 3])).toThrow();
    expect(() => decodeCar(encodeCar(frameAt(0)).map(() => NaN))).toThrow();
  });

  it('moves smoothly between states that arrive 20 times per second', () => {
    const remote = new RemoteCar();
    let last: number | null = null;
    for (let i = 0; i < 180; i++) {
      const now = i / 60;
      // The driver's clock is far ahead, and the car moves at 20 m/s.
      if (i % 3 === 0) remote.receive({ time: 1000 + now, car: encodeCar(frameAt(-20 * now)), ai: [] }, now + 0.05);
      remote.update(now + 0.05);
      const { z } = remote.frame.position;
      if (i > 60) expect(last! - z).toBeCloseTo(20 / 60, 1);
      last = z;
    }
    expect(remote.isSilent(3)).toBe(false);
    expect(remote.isSilent(9)).toBe(true);
  });
});

/** All rooms in one test talk through this. */
class FakeTransport implements Transport {
  static all: { me: Member; handlers: TransportHandlers }[] = [];
  private entry!: { me: Member; handlers: TransportHandlers };

  async connect(_room: string, me: Member, handlers: TransportHandlers) {
    this.entry = { me, handlers };
    FakeTransport.all.push(this.entry);
    this.tell();
  }

  send(type: string, data: unknown) {
    for (const entry of FakeTransport.all) {
      if (entry !== this.entry) entry.handlers.message(type, data, this.entry.me.id);
    }
  }

  updateMe(me: Member) {
    this.entry.me = me;
    this.tell();
  }

  leave() {
    FakeTransport.all = FakeTransport.all.filter((entry) => entry !== this.entry);
    this.tell();
  }

  private tell() {
    const members = FakeTransport.all.map(({ me }) => me);
    for (const { handlers } of FakeTransport.all) handlers.members(members);
  }
}

describe('room', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeTransport.all = [];
  });
  afterEach(() => vi.useRealTimers());

  const enter = async (name: string, wants: number) => {
    vi.advanceTimersByTime(10);
    const room = new Room('TEST', name, new FakeTransport(), wants);
    room.handlers = {
      swapAsk: ({ to }, from) => to === room.myId && room.acceptSwap(from),
      swapYes: ({ to, seat }) => to === room.myId && room.sit(seat),
    } as Room['handlers'];
    await room.join();
    return room;
  };

  it('swaps two players, also when they sit in the back', async () => {
    const [a, b, c] = [await enter('a', 0), await enter('b', 1), await enter('c', 1)];
    vi.advanceTimersByTime(2000);
    expect([a.mySeat, b.mySeat, c.mySeat]).toEqual([0, 1, 2]);
    c.chooseSeat(0);
    vi.advanceTimersByTime(2000);
    expect([a.mySeat, b.mySeat, c.mySeat]).toEqual([2, 1, 0]);
    c.chooseSeat(3);
    vi.advanceTimersByTime(2000);
    // Somebody has to drive: the seat behind the wheel never stays empty.
    expect(a.driver).toBeDefined();
  });

  it('ignores car states from anybody but the driver', async () => {
    const [a, b, c] = [await enter('a', 0), await enter('b', 1), await enter('c', 1)];
    let states = 0;
    a.handlers.radio = () => states++;
    c.handlers.state = () => states++;
    b.send('state', { time: 1, car: [], ai: [] });
    expect(states).toBe(0);
    a.send('state', { time: 1, car: [], ai: [] });
    expect(states).toBe(1);
  });

  it('keeps going when the driver leaves', async () => {
    const [a, b, c] = [await enter('a', 0), await enter('b', 1), await enter('c', 1)];
    a.leave();
    expect(b.mySeat).toBe(0);
    expect(c.mySeat).toBe(2);
  });

  it('makes codes that are easy to read and forgives how they are typed', () => {
    const code = createRoomCode();
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(cleanRoomCode(` ${code.toLowerCase().slice(0, 3)}-${code.slice(3)} `)).toBe(code);
  });
});
