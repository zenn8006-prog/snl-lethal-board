/**
 * Turn rules as pure functions over plain JSON. A server can run exactly this code:
 * clients send MatchMove objects, everyone replays them, and the seeded RNG keeps them in step.
 *
 * ready -> roll -> rolling -> diceSettled -> (deciding -> keep | reroll) -> moving -> moveDone -> ready | over
 */
import { layoutFor } from './board';
import type { GameMode, PlayerSlot, RuleSet } from './types';

export type TrapKind = 'spikes' | 'snare';
export interface Trap { tile: number; kind: TrapKind }

export type TurnEvent =
  | { type: 'walk'; player: number; path: number[] }
  | { type: 'ladder' | 'snake'; player: number; from: number; to: number }
  | { type: 'trap'; player: number; kind: TrapKind; from: number; to: number }
  | { type: 'knockback'; attacker: number; victim: number; from: number; to: number }
  | { type: 'win'; player: number };

export interface LogEntry { id: number; player: number; text: string; tone: 'bad' | 'good' | 'info' }

export interface MatchState {
  id: number;
  seed: number;
  rng: number;
  mode: GameMode;
  rules: RuleSet;
  players: PlayerSlot[];
  phase: 'ready' | 'rolling' | 'deciding' | 'moving' | 'over';
  turn: number; // index into players
  die: number;
  rollCount: number;
  rerolled: boolean; // one reroll per turn
  turnCount: number;
  positions: number[]; // 0 = waiting beside the board
  rerolls: number[];
  snared: boolean[];
  sixRun: number;
  traps: Trap[];
  events: TurnEvent[];
  log: LogEntry[];
  logId: number;
  winner: number | null;
  stats: {
    snakeHits: number[];
    knockbacks: number[];
    biggestClimb: number[];
    bestSixRun: number[];
    killStreak: number[]; // knockbacks since this player was last bitten or knocked
  };
}

export type MatchMove = 'roll' | 'diceSettled' | 'reroll' | 'keep' | 'moveDone';

export const REROLLS_PER_MATCH = 3;
export const knockbackDistance = (size: number) => (size > 50 ? 12 : 6);
const SPIKE_DISTANCE = 4;
const MAX_SIX_RUN = 3;

/** One step of the serializable PRNG: returns [value in 0..1, next state]. */
export function nextRandom(state: number): [number, number] {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

function placeTraps(mode: GameMode, rng: number): [Trap[], number] {
  const layout = layoutFor(mode);
  const busy = new Set<number>([1, layout.size]);
  [...layout.snakes, ...layout.ladders].forEach((j) => { busy.add(j.from); busy.add(j.to); });
  const count = Math.round(layout.size * (mode === 'chaos' ? 0.12 : 0.06));
  const traps: Trap[] = [];
  let value = 0;
  while (traps.length < count) {
    [value, rng] = nextRandom(rng);
    const tile = 6 + Math.floor(value * (layout.size - 7));
    if (busy.has(tile)) continue;
    busy.add(tile);
    traps.push({ tile, kind: traps.length % 3 === 2 ? 'snare' : 'spikes' });
  }
  return [traps, rng];
}

export function createMatch(id: number, seed: number, mode: GameMode, rules: RuleSet, players: PlayerSlot[]): MatchState {
  const [traps, rng] = rules.trapTiles ? placeTraps(mode, seed) : [[] as Trap[], seed >>> 0];
  const per = <T>(v: T) => players.map(() => v);
  return {
    id, seed, rng, mode, rules: { ...rules }, players: players.map((p) => ({ ...p })),
    phase: 'ready', turn: 0, die: 1, rollCount: 0, rerolled: false, turnCount: 1,
    positions: per(0), rerolls: per(rules.rerolls ? REROLLS_PER_MATCH : 0), snared: per(false),
    sixRun: 0, traps, events: [], log: [], logId: 0, winner: null,
    stats: { snakeHits: per(0), knockbacks: per(0), biggestClimb: per(0), bestSixRun: per(0), killStreak: per(0) },
  };
}

/** Everything that happens if the current player moves `die` tiles. Does not change the state. */
export function resolveTurn(m: MatchState, die: number): TurnEvent[] {
  const layout = layoutFor(m.mode);
  const player = m.turn;
  const start = m.positions[player];
  const path: number[] = [];
  let pos = start, dir = 1;
  for (let i = 0; i < die; i++) {
    if (pos === layout.size) dir = -1; // an overshoot bounces back off the last tile
    pos += dir;
    path.push(pos);
  }
  const events: TurnEvent[] = [{ type: 'walk', player, path }];

  const trap = m.traps.find((t) => t.tile === pos);
  if (trap) {
    const to = trap.kind === 'spikes' ? Math.max(1, pos - SPIKE_DISTANCE) : pos;
    events.push({ type: 'trap', player, kind: trap.kind, from: pos, to });
    pos = to;
  } else {
    const snake = layout.snakes.find((s) => s.from === pos);
    const jump = snake ?? layout.ladders.find((l) => l.from === pos);
    if (jump) {
      events.push({ type: snake ? 'snake' : 'ladder', player, from: jump.from, to: jump.to });
      pos = jump.to;
    }
  }

  if (m.rules.knockback && pos > 0 && pos < layout.size) {
    m.positions.forEach((p, victim) => {
      if (victim !== player && p === pos) {
        events.push({ type: 'knockback', attacker: player, victim, from: p, to: Math.max(0, p - knockbackDistance(layout.size)) });
      }
    });
  }
  if (pos === layout.size) events.push({ type: 'win', player });
  return events;
}

function rollDie(m: MatchState): MatchState {
  const [value, rng] = nextRandom(m.rng);
  return { ...m, rng, die: 1 + Math.floor(value * 6), rollCount: m.rollCount + 1, phase: 'rolling' };
}

const startMoving = (m: MatchState): MatchState => ({ ...m, phase: 'moving', events: resolveTurn(m, m.die) });

const tag = (m: MatchState, i: number) => m.players[i].id;

function commit(m: MatchState): MatchState {
  const positions = [...m.positions];
  const snared = [...m.snared];
  const stats = {
    snakeHits: [...m.stats.snakeHits], knockbacks: [...m.stats.knockbacks], biggestClimb: [...m.stats.biggestClimb],
    bestSixRun: [...m.stats.bestSixRun], killStreak: [...m.stats.killStreak],
  };
  let logId = m.logId;
  const log = [...m.log];
  const say = (player: number, text: string, tone: LogEntry['tone']) => log.push({ id: ++logId, player, text, tone });
  const drop = (i: number, from: number, to: number, why: string) =>
    say(i, `${tag(m, i)}: ${from} → ${to} (-${from - to}) ${why}`, 'bad');
  let winner: number | null = null;

  for (const e of m.events) {
    switch (e.type) {
      case 'walk': positions[e.player] = e.path[e.path.length - 1]; break;
      case 'ladder':
        positions[e.player] = e.to;
        stats.biggestClimb[e.player] = Math.max(stats.biggestClimb[e.player], e.to - e.from);
        say(e.player, `${tag(m, e.player)}: ${e.from} → ${e.to} (+${e.to - e.from}) ladder`, 'good');
        break;
      case 'snake':
        positions[e.player] = e.to;
        stats.snakeHits[e.player]++;
        stats.killStreak[e.player] = 0;
        drop(e.player, e.from, e.to, 'snake');
        break;
      case 'trap':
        positions[e.player] = e.to;
        if (e.kind === 'snare') {
          snared[e.player] = true;
          say(e.player, `${tag(m, e.player)}: snared at ${e.from}, loses next turn`, 'bad');
        } else drop(e.player, e.from, e.to, 'spikes');
        break;
      case 'knockback':
        positions[e.victim] = e.to;
        stats.knockbacks[e.attacker]++;
        stats.killStreak[e.attacker]++;
        stats.killStreak[e.victim] = 0;
        drop(e.victim, e.from, e.to, `KO by ${tag(m, e.attacker)}`);
        break;
      case 'win':
        winner = e.player;
        say(e.player, `${tag(m, e.player)} conquers the board!`, 'good');
        break;
    }
  }

  const sixRun = m.die === 6 ? m.sixRun + 1 : 0;
  stats.bestSixRun[m.turn] = Math.max(stats.bestSixRun[m.turn], sixRun);
  const done = { ...m, positions, snared, stats, events: [] as TurnEvent[], rerolled: false, winner };
  if (winner !== null) return { ...done, log: log.slice(-6), logId, phase: 'over' };

  let turn = m.turn;
  let run = sixRun;
  if (m.die === 6 && sixRun < MAX_SIX_RUN && !snared[turn]) {
    say(turn, `${tag(m, turn)} rolled a 6 and goes again`, 'info');
  } else {
    run = 0;
    for (;;) {
      turn = (turn + 1) % m.players.length;
      if (!snared[turn]) break;
      snared[turn] = false; // the skipped turn pays off the snare
      say(turn, `${tag(m, turn)} is snared and skips`, 'info');
    }
  }
  return { ...done, turn, sixRun: run, turnCount: m.turnCount + 1, log: log.slice(-6), logId, phase: 'ready' };
}

/** Moves that don't fit the current phase are ignored, so duplicate network packets are harmless. */
export function applyMove(m: MatchState, move: MatchMove): MatchState {
  switch (move) {
    case 'roll':
      return m.phase === 'ready' ? rollDie(m) : m;
    case 'diceSettled':
      if (m.phase !== 'rolling') return m;
      return m.rerolls[m.turn] > 0 && !m.rerolled ? { ...m, phase: 'deciding' } : startMoving(m);
    case 'reroll': {
      if (m.phase !== 'deciding' || m.rerolls[m.turn] <= 0) return m;
      const rerolls = m.rerolls.map((n, i) => (i === m.turn ? n - 1 : n));
      return rollDie({ ...m, rerolls, rerolled: true });
    }
    case 'keep':
      return m.phase === 'deciding' ? startMoving(m) : m;
    case 'moveDone':
      return m.phase === 'moving' ? commit(m) : m;
  }
}
