/** Random-walk branching bolt paths (pure maths, so it can be unit tested). */
import type { V3 } from '../core/dicePhysics';

export function boltPath(from: V3, to: V3, jitter: number, depth: number, rand: () => number): V3[] {
  let points: V3[] = [from, to];
  let spread = jitter;
  for (let level = 0; level < depth; level++) {
    const next: V3[] = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      next.push([
        (a[0] + b[0]) / 2 + (rand() - 0.5) * spread,
        (a[1] + b[1]) / 2 + (rand() - 0.5) * spread,
        (a[2] + b[2]) / 2 + (rand() - 0.5) * spread,
      ], b);
    }
    points = next;
    spread *= 0.55;
  }
  return points;
}

/** Main channel first, then forks that leave it and die out. */
export function branchingBolt(from: V3, to: V3, rand: () => number, branches = 4): V3[][] {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const main = boltPath(from, to, length * 0.28, 5, rand);
  const paths = [main];
  for (let b = 0; b < branches; b++) {
    const start = main[4 + Math.floor(rand() * (main.length - 10))];
    const reach = length * (0.18 + rand() * 0.25);
    const end: V3 = [start[0] + (rand() - 0.5) * reach * 2, start[1] - rand() * reach, start[2] + (rand() - 0.5) * reach * 2];
    paths.push(boltPath(start, end, reach * 0.35, 3, rand));
  }
  return paths;
}
