/** Match history and kill badges. Pure functions over plain JSON, shared by the store and tests. */
import { layoutFor, snakeTier } from '../game/core/board';
import { HERO_ORDER } from '../game/core/heroes';
import type { MatchState } from '../game/core/match';
import type { GameMode, HeroId, Personality, PlayStyle, SlotId, ThemeId } from '../game/core/types';

export type BadgeId =
  | 'bitten' | 'crushed' | 'devoured'
  | 'cinder' | 'rime' | 'storm' | 'reaper'
  | 'devastator' | 'skywalker' | 'lucky' | 'conqueror' | 'dreamslayer';

/** `count` of each badge earned; a missing key means still locked. */
export type Badges = Partial<Record<BadgeId, number>>;

export const BADGES: Array<{ id: BadgeId; name: string; how: string; icon: string }> = [
  { id: 'bitten', name: 'Bitten', how: 'Suffer a Venom Fang Strike', icon: '🐍' },
  { id: 'crushed', name: 'Crushed', how: 'Survive a Serpent Coil Crush', icon: '🌀' },
  { id: 'devoured', name: 'Devoured', how: 'Be swallowed by an Elder Snake', icon: '🕳️' },
  { id: 'cinder', name: 'Cinder Fall', how: "Land Ignis's Fire Leap-Slam", icon: '🔥' },
  { id: 'rime', name: 'Rime Breaker', how: "Land Glacia's Frost Shatter", icon: '❄️' },
  { id: 'storm', name: 'Storm Step', how: "Land Volt's Blink-Strike", icon: '⚡' },
  { id: 'reaper', name: 'Reaper', how: "Land Umbra's Crescent Slash", icon: '🌙' },
  { id: 'devastator', name: 'Devastator', how: 'Knock back the player in the lead', icon: '💥' },
  { id: 'skywalker', name: 'Sky Walker', how: 'Climb 30 tiles or more on one ladder', icon: '🪜' },
  { id: 'lucky', name: 'Fate Favoured', how: 'Roll three sixes in a row', icon: '🎲' },
  { id: 'conqueror', name: 'Conqueror', how: 'Win a match against the computer', icon: '👑' },
  { id: 'dreamslayer', name: 'Dream Slayer', how: 'Win against a Nightmare bot', icon: '💀' },
];

const FINISHER: Record<HeroId, BadgeId> = { ignis: 'cinder', glacia: 'rime', volt: 'storm', umbra: 'reaper' };

/**
 * Badges earned by the move that turned `before` (phase "moving") into `after`.
 * Only human players earn them, so watching bots unlocks nothing.
 */
export function badgesFrom(before: MatchState, after: MatchState): BadgeId[] {
  const earned: BadgeId[] = [];
  const human = (i: number) => before.players[i].kind === 'human';
  const layout = layoutFor(before.mode);
  for (const e of before.events) {
    if (e.type === 'snake' && human(e.player)) {
      const jump = layout.snakes.find((s) => s.from === e.from);
      if (jump) earned.push(({ venom: 'bitten', coil: 'crushed', elder: 'devoured' } as const)[snakeTier(jump, layout)]);
    } else if (e.type === 'knockback' && human(e.attacker)) {
      earned.push(FINISHER[before.players[e.attacker].heroId]);
      if (e.from >= Math.max(...before.positions)) earned.push('devastator');
    } else if (e.type === 'ladder' && human(e.player) && e.to - e.from >= 30) {
      earned.push('skywalker');
    } else if (e.type === 'win' && human(e.player)) {
      if (before.players.some((p) => p.kind === 'ai')) earned.push('conqueror');
      if (before.players.some((p) => p.personality === 'nightmare')) earned.push('dreamslayer');
    }
  }
  const mover = before.turn;
  if (human(mover) && before.stats.bestSixRun[mover] < 3 && after.stats.bestSixRun[mover] >= 3) earned.push('lucky');
  return earned;
}

export interface MatchSummary {
  turns: number;
  snakeKills: number;
  knockbacks: number;
  highestAscend: number;
  luckyStreak: number; // most sixes in a row
}

export function summarize(m: MatchState): MatchSummary {
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  return {
    turns: m.turnCount,
    snakeKills: sum(m.stats.snakeHits),
    knockbacks: sum(m.stats.knockbacks),
    highestAscend: Math.max(0, ...m.stats.biggestClimb),
    luckyStreak: Math.max(0, ...m.stats.bestSixRun),
  };
}

export interface MatchRecord extends MatchSummary {
  at: number; // epoch milliseconds
  mode: GameMode;
  playStyle: PlayStyle;
  theme: ThemeId;
  winner: number; // index into players
  players: Array<{ id: SlotId; heroId: HeroId; personality: Personality | null; tile: number }>;
}

export const HISTORY_LIMIT = 25;

export function recordOf(m: MatchState, playStyle: PlayStyle, theme: ThemeId, at: number): MatchRecord {
  return {
    ...summarize(m), at, mode: m.mode, playStyle, theme, winner: m.winner ?? 0,
    players: m.players.map((p, i) => ({ id: p.id, heroId: p.heroId, personality: p.personality, tile: m.positions[i] })),
  };
}

/** Saved data may be old, hand-edited or corrupt: keep only what the screens can safely read. */
export function sanitizeHistory(raw: unknown): MatchRecord[] {
  if (!Array.isArray(raw)) return [];
  const numbers = ['at', 'turns', 'snakeKills', 'knockbacks', 'highestAscend', 'luckyStreak', 'winner'] as const;
  return (raw as MatchRecord[]).filter((r) =>
    !!r && numbers.every((k) => Number.isFinite(r[k])) && typeof r.mode === 'string'
    && Array.isArray(r.players) && r.players.every((p) => !!p && HERO_ORDER.includes(p.heroId))
    && !!r.players[r.winner],
  ).slice(0, HISTORY_LIMIT);
}

export function sanitizeBadges(raw: unknown): Badges {
  const saved = (raw ?? {}) as Record<string, unknown>;
  const out: Badges = {};
  for (const { id } of BADGES) {
    const n = saved[id];
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[id] = n;
  }
  return out;
}
