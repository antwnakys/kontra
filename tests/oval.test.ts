import { expect, it } from 'vitest';
import { sampleOval } from '../src/world/oval';

it('makes a closed loop of evenly spaced points that face along the track', () => {
  const points = sampleOval(0, 4);
  points.forEach((point, i) => {
    const next = points[(i + 1) % points.length]!;
    const dx = next.x - point.x;
    const dz = next.z - point.z;
    const distance = Math.hypot(dx, dz);
    expect(distance).toBeCloseTo(4, 0);
    const facing = (-Math.sin(point.heading) * dx - Math.cos(point.heading) * dz) / distance;
    expect(facing).toBeGreaterThan(0.99);
  });
});
