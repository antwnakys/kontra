export const DRIVER = 0;
export const CO_DRIVER = 1;
export const SEAT_COUNT = 4;

export interface Member {
  id: string;
  name: string;
  /** The seat this player asked for. */
  wants: number;
  /** When they asked, to settle arguments. */
  since: number;
}

export interface Seated extends Member {
  seat: number;
}

/**
 * Who sits where. Every computer works this out for itself from the same list
 * and gets the same answer, so no server has to decide. If the driver leaves,
 * whoever has been in the car longest takes the wheel.
 */
export function assignSeats(members: Member[]): Seated[] {
  const order = [...members].sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1)).slice(0, SEAT_COUNT);
  const taken = new Map<number, Member>();
  const waiting: Member[] = [];
  for (const member of order) {
    if (taken.has(member.wants)) waiting.push(member);
    else taken.set(member.wants, member);
  }
  for (const member of waiting) {
    // The wheel comes last: it is given away by the rule below, not by accident.
    const free = [1, 2, 3, DRIVER].find((seat) => !taken.has(seat))!;
    taken.set(free, member);
  }
  if (order.length > 0 && !taken.has(DRIVER)) {
    const [seat, member] = [...taken].sort(([, a], [, b]) => a.since - b.since || (a.id < b.id ? -1 : 1))[0]!;
    taken.delete(seat);
    taken.set(DRIVER, member);
  }
  return [...taken].map(([seat, member]) => ({ ...member, seat })).sort((a, b) => a.seat - b.seat);
}

export interface Abilities {
  drive: boolean;
  map: boolean;
  nitro: boolean;
  radio: boolean;
}

/** What a seat may do. Jobs of empty seats fall back to the driver, so any number of friends works. */
export function abilitiesOf(seat: number, seated: { seat: number }[]): Abilities {
  const hasCoDriver = seated.some((member) => member.seat === CO_DRIVER);
  const hasRear = seated.some((member) => member.seat > CO_DRIVER);
  const isDriver = seat === DRIVER;
  const isRear = seat > CO_DRIVER;
  return {
    drive: isDriver,
    map: seat === CO_DRIVER || (isDriver && !hasCoDriver),
    nitro: isRear || (isDriver && !hasRear),
    radio: isRear || (isDriver && !hasRear),
  };
}
