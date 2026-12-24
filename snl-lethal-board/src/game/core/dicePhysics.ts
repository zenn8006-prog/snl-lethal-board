/**
 * A small rigid-body simulation of one die: gravity, corner impulses, friction, walls.
 * The whole throw is simulated up front from a seed, then played back. The mesh is rotated
 * by a fixed cube symmetry so the face that lands on top shows the value the rules rolled.
 */
import { mulberry32 } from './board';

export type V3 = [number, number, number];
export type Quat = [number, number, number, number]; // x, y, z, w

export interface DiceFrame { p: V3; q: Quat }
export interface DiceThrow {
  frames: DiceFrame[]; // 60 per second
  impacts: Array<{ frame: number; strength: number }>;
  correction: Quat; // apply inside the simulated rotation: q * correction
}

/** Face normals in mesh space and their values. Opposite faces add to seven. */
export const FACES: Array<{ n: V3; value: number }> = [
  { n: [1, 0, 0], value: 2 }, { n: [-1, 0, 0], value: 5 },
  { n: [0, 1, 0], value: 1 }, { n: [0, -1, 0], value: 6 },
  { n: [0, 0, 1], value: 3 }, { n: [0, 0, -1], value: 4 },
];

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function multiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

const normalize = (q: Quat): Quat => {
  const l = Math.hypot(...q) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};

export function rotate(q: Quat, v: V3): V3 {
  const u: V3 = [q[0], q[1], q[2]];
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q[3])), cross(u, t));
}

/** Shortest rotation taking unit vector a onto b (for axis vectors this is a cube symmetry). */
function between(a: V3, b: V3): Quat {
  const d = dot(a, b);
  if (d < -0.999) {
    const axis: V3 = Math.abs(a[0]) < 0.5 ? [1, 0, 0] : [0, 1, 0];
    return [...axis, 0];
  }
  return normalize([...cross(a, b), 1 + d]);
}

const topFace = (q: Quat) =>
  FACES.reduce((best, f) => (rotate(q, f.n)[1] > rotate(q, best.n)[1] ? f : best), FACES[0]);

export function simulateThrow(seed: number, value: number, size: number, floor: number, boundX: number, boundZ: number): DiceThrow {
  const rand = mulberry32(seed);
  const spread = (r: number) => (rand() * 2 - 1) * r;
  const half = size / 2;
  const invInertia = 6 / (size * size); // solid cube, unit mass
  const G = 30, DT = 1 / 240;

  const side = rand() < 0.5 ? -1 : 1;
  let p: V3 = [side * boundX * 0.75, floor + 2.4 + rand(), spread(boundZ * 0.6)];
  let v: V3 = [-side * (2.5 + rand() * 2), 1 + rand(), spread(2)];
  let w: V3 = [spread(14), spread(14), spread(14)];
  let q = normalize([spread(1), spread(1), spread(1), spread(1) || 0.5]);

  const corners: V3[] = [];
  for (const x of [-half, half]) for (const y of [-half, half]) for (const z of [-half, half]) corners.push([x, y, z]);
  const planes: Array<{ n: V3; d: number }> = [
    { n: [0, 1, 0], d: floor },
    { n: [1, 0, 0], d: -boundX }, { n: [-1, 0, 0], d: -boundX },
    { n: [0, 0, 1], d: -boundZ }, { n: [0, 0, -1], d: -boundZ },
  ];

  const frames: DiceFrame[] = [];
  const impacts: DiceThrow['impacts'] = [];
  let calm = 0;
  for (let step = 0; step < 240 * 4; step++) {
    v[1] -= G * DT;
    p = add(p, scale(v, DT));
    const spin = multiply([w[0], w[1], w[2], 0], q);
    q = normalize([q[0] + spin[0] * DT / 2, q[1] + spin[1] * DT / 2, q[2] + spin[2] * DT / 2, q[3] + spin[3] * DT / 2]);

    let touching = 0;
    for (const plane of planes) {
      let deepest = 0;
      for (const corner of corners) {
        const r = rotate(q, corner);
        const depth = plane.d - dot(add(p, r), plane.n);
        if (depth <= 0) continue;
        touching++;
        deepest = Math.max(deepest, depth);
        const contact = add(v, cross(w, r));
        const vn = dot(contact, plane.n);
        if (vn >= 0) continue;
        const bounce = vn < -1.2 ? 0.32 : 0;
        const rn = cross(r, plane.n);
        const j = (-(1 + bounce) * vn) / (1 + dot(rn, rn) * invInertia);
        v = add(v, scale(plane.n, j));
        w = add(w, scale(cross(r, plane.n), j * invInertia));
        // Coulomb friction opposes sliding at the contact point.
        const slide = add(add(v, cross(w, r)), scale(plane.n, -dot(add(v, cross(w, r)), plane.n)));
        const speed = Math.hypot(...slide);
        if (speed > 1e-4) {
          const t = scale(slide, 1 / speed);
          const rt = cross(r, t);
          const jt = Math.min(speed / (1 + dot(rt, rt) * invInertia), 0.55 * j);
          v = add(v, scale(t, -jt));
          w = add(w, scale(rt, -jt * invInertia));
        }
        const last = impacts[impacts.length - 1];
        if (plane.n[1] === 1 && vn < -1.5 && (!last || frames.length - last.frame > 4)) {
          impacts.push({ frame: frames.length, strength: Math.min(1, -vn / 9) });
        }
      }
      if (deepest > 0) p = add(p, scale(plane.n, deepest * 0.6));
    }
    if (touching) { const grip = Math.hypot(...w) < 5 ? 0.975 : 0.995; v = scale(v, grip); w = scale(w, grip); }
    if (step % 4 === 0) frames.push({ p: [...p] as V3, q: [...q] as Quat });

    const slow = Math.hypot(...v) < 0.4 && Math.hypot(...w) < 1.2;
    const face = rotate(q, topFace(q).n);
    // A die propped against a wall or balanced on an edge gets tipped the rest of the way.
    if (slow && touching && face[1] < 0.995) {
      const tip = cross(face, [0, 1, 0]);
      const len = Math.hypot(...tip) || 1;
      w = add(w, scale(tip, (30 * DT) / len));
      v = add(v, [-p[0] * DT, 0, -p[2] * DT]); // and drifts off the wall
    }
    // Count resting corners with a little slack: a settled die hovers by a hair between steps.
    const resting = corners.filter((c) => p[1] + rotate(q, c)[1] - floor < 0.02).length;
    calm = slow && resting >= 4 && face[1] >= 0.995 ? calm + 1 : 0;
    if (calm > 24) break;
  }

  // Ease whatever tilt remains so the die sits perfectly flat.
  const top = topFace(q);
  const flat = normalize(multiply(between(rotate(q, top.n), [0, 1, 0]), q));
  const low = Math.min(...corners.map((c) => rotate(flat, c)[1]));
  const rest: V3 = [p[0], floor - low, p[2]];
  for (let i = 1; i <= 8; i++) {
    const u = i / 8;
    const sign = q[0] * flat[0] + q[1] * flat[1] + q[2] * flat[2] + q[3] * flat[3] < 0 ? -1 : 1;
    frames.push({
      p: add(scale(p, 1 - u), scale(rest, u)),
      q: normalize(q.map((c, k) => c * (1 - u) + flat[k] * sign * u) as Quat),
    });
  }

  const wanted = FACES.find((f) => f.value === value) ?? FACES[0];
  return { frames, impacts, correction: between(wanted.n, top.n) };
}
