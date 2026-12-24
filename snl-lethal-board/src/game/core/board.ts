/** Pure board data and geometry. No rendering imports, so a server can reuse it. */
import type { GameMode } from './types';

export interface Jump { from: number; to: number }
export interface BoardLayout { size: number; cols: number; rows: number; snakes: Jump[]; ladders: Jump[] }

const CLASSIC: BoardLayout = {
  size: 100, cols: 10, rows: 10,
  snakes: [
    { from: 98, to: 41 }, { from: 87, to: 24 }, { from: 64, to: 43 },
    { from: 54, to: 34 }, { from: 47, to: 26 }, { from: 17, to: 7 }, { from: 93, to: 73 },
  ],
  ladders: [
    { from: 4, to: 25 }, { from: 13, to: 46 }, { from: 33, to: 49 },
    { from: 40, to: 60 }, { from: 50, to: 69 }, { from: 62, to: 81 }, { from: 74, to: 92 },
  ],
};

const QUICK: BoardLayout = {
  size: 50, cols: 10, rows: 5,
  snakes: [{ from: 48, to: 14 }, { from: 37, to: 22 }, { from: 29, to: 9 }, { from: 18, to: 5 }],
  ladders: [{ from: 3, to: 21 }, { from: 11, to: 30 }, { from: 27, to: 45 }],
};

export const layoutFor = (mode: GameMode): BoardLayout => (mode === 'quick' ? QUICK : CLASSIC);

export type SnakeTier = 'venom' | 'coil' | 'elder';

/** Which kill scene a snake plays. Long drops are Elders; the rest alternate so kills stay varied. */
export function snakeTier(jump: Jump, layout: BoardLayout): SnakeTier {
  if (jump.from - jump.to > 30) return 'elder';
  const lesser = layout.snakes.filter((s) => s.from - s.to <= 30);
  return lesser.findIndex((s) => s.from === jump.from) % 2 === 0 ? 'venom' : 'coil';
}

/** World-space centre of a tile (1-based). Rows snake back and forth, row 0 nearest the camera. */
export function tilePosition(tile: number, layout: BoardLayout, spacing = 1): { x: number; z: number } {
  const i = Math.max(1, Math.min(layout.size, tile)) - 1;
  const row = Math.floor(i / layout.cols);
  const inRow = i % layout.cols;
  const col = row % 2 === 0 ? inRow : layout.cols - 1 - inRow;
  return {
    x: (col - (layout.cols - 1) / 2) * spacing,
    z: ((layout.rows - 1) / 2 - row) * spacing,
  };
}

/** Deterministic PRNG: the same seed gives the same dice and decor on every client. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
