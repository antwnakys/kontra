/** The shape of the test track: two straights joined by two half circles. */
export const OVAL = {
  /** Half the length of each straight, along Z. */
  halfStraight: 110,
  /** Radius of the turns, measured to the middle of the road. */
  radius: 55,
  roadWidth: 18,
} as const;

export interface OvalPoint {
  x: number;
  z: number;
  /** Rotation around Y that makes -Z point along the direction of travel. */
  heading: number;
}

/**
 * Evenly spaced points around the oval, shifted sideways from the middle of the
 * road (positive = outwards). Travel starts on the right straight going -Z.
 */
export function sampleOval(offset: number, spacing: number): OvalPoint[] {
  const { halfStraight, radius: middleRadius } = OVAL;
  const radius = middleRadius + offset;
  const straight = halfStraight * 2;
  const turn = Math.PI * radius;
  const total = 2 * (straight + turn);
  const count = Math.round(total / spacing);

  return Array.from({ length: count }, (_, i) => {
    const half = straight + turn;
    let distance = (i / count) * total;
    // The second half of the lap is the first half rotated by 180 degrees.
    const flip = distance >= half ? -1 : 1;
    if (flip === -1) distance -= half;
    const base = flip === -1 ? Math.PI : 0;

    if (distance < straight) {
      return { x: flip * radius, z: flip * (halfStraight - distance), heading: base };
    }
    const angle = (distance - straight) / radius;
    return {
      x: flip * radius * Math.cos(angle),
      z: flip * (-halfStraight - radius * Math.sin(angle)),
      heading: base + angle,
    };
  });
}
