/** Run with: npm test */
import assert from 'node:assert/strict';
import { shouldReroll } from '../src/game/core/ai';
import { layoutFor } from '../src/game/core/board';
import { FACES, multiply, rotate, simulateThrow } from '../src/game/core/dicePhysics';
import { applyMove, createMatch, nextRandom, type MatchState } from '../src/game/core/match';
import type { GameMode, Personality, PlayerSlot, RuleSet } from '../src/game/core/types';
import { layoutFor as tierLayout, snakeTier } from '../src/game/core/board';
import { boltPath, branchingBolt } from '../src/game/vfx/lightning';
import { badgesFrom, recordOf, sanitizeBadges, sanitizeHistory } from '../src/state/history';

const rules: RuleSet = { knockback: true, killScenes: 'off', trapTiles: true, hitstop: false, rerolls: true };
const bots = (kinds: Personality[]): PlayerSlot[] =>
  kinds.map((personality, i) => ({ id: (['P1', 'P2', 'P3', 'P4'] as const)[i], heroId: (['ignis', 'glacia', 'volt', 'umbra'] as const)[i], kind: 'ai', personality }));

function play(mode: GameMode, seed: number, players: PlayerSlot[], r = rules): MatchState {
  let m = createMatch(1, seed, mode, r, players);
  const size = layoutFor(mode).size;
  for (let i = 0; i < 20000 && m.phase !== 'over'; i++) {
    const move = m.phase === 'ready' ? 'roll' : m.phase === 'rolling' ? 'diceSettled'
      : m.phase === 'deciding' ? (shouldReroll(m) ? 'reroll' : 'keep') : 'moveDone';
    const next = applyMove(m, move);
    assert.notEqual(next, m, `stuck in ${m.phase}`);
    m = next;
    assert.ok(m.positions.every((p) => p >= 0 && p <= size), 'position off the board');
    assert.ok(m.die >= 1 && m.die <= 6);
    assert.ok(m.rerolls.every((n) => n >= 0));
  }
  assert.equal(m.phase, 'over', 'match never finished');
  assert.equal(m.positions[m.winner!], size);
  return m;
}

// Matches finish in every mode, stay JSON-safe and replay identically from a seed.
let turns = 0;
for (const mode of ['classic', 'quick', 'chaos', 'demo'] as GameMode[]) {
  for (let seed = 1; seed <= 250; seed++) {
    const a = play(mode, seed, bots(['aggressor', 'tactical', 'nightmare']));
    assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
    assert.deepEqual(play(mode, seed, bots(['aggressor', 'tactical', 'nightmare'])), a);
    turns += a.turnCount;
  }
}
console.log(`ok  1000 matches finished (average ${(turns / 1000).toFixed(0)} turns)`);

// Out-of-phase moves are ignored.
const fresh = createMatch(1, 5, 'classic', rules, bots(['tactical', 'tactical']));
for (const move of ['diceSettled', 'keep', 'reroll', 'moveDone'] as const) assert.equal(applyMove(fresh, move), fresh);
console.log('ok  duplicate or late moves are ignored');

// The die is fair.
const seen = [0, 0, 0, 0, 0, 0];
let state = 99;
for (let i = 0; i < 60000; i++) { const [v, n] = nextRandom(state); state = n; seen[Math.floor(v * 6)]++; }
assert.ok(seen.every((c) => Math.abs(c - 10000) < 400), seen.join());
console.log('ok  die faces are evenly spread', seen.join(' '));

// Reroll judgement pays off against an identical bot that never rerolls.
let wins = 0;
const games = 1500;
for (let seed = 1; seed <= games; seed++) {
  const players = bots(['nightmare', 'nightmare']);
  if (seed % 2) players[1].personality = null; else players[0].personality = null;
  const m = play('classic', seed, players);
  if (m.players[m.winner!].personality) wins++;
}
assert.ok(wins / games > 0.62, `only ${wins}/${games}`);
console.log(`ok  nightmare bot wins ${((wins / games) * 100).toFixed(0)}% against a bot that never rerolls`);

// Physics: every throw comes to rest flat, inside the tray, showing the rolled value.
let longest = 0;
for (let seed = 1; seed <= 600; seed++) {
  const value = 1 + (seed % 6);
  const t = simulateThrow(seed, value, 0.75, 0.16, 2.4, 1.8);
  const end = t.frames[t.frames.length - 1];
  const q = multiply(end.q, t.correction);
  const up = FACES.find((f) => rotate(q, f.n)[1] > 0.999);
  assert.equal(up?.value, value, `seed ${seed}`);
  assert.ok(Math.abs(end.p[1] - (0.16 + 0.375)) < 0.01, `seed ${seed} not on the floor: ${end.p[1]}`);
  assert.ok(Math.abs(end.p[0]) < 2.4 && Math.abs(end.p[2]) < 1.8, `seed ${seed} left the tray`);
  const before = t.frames[t.frames.length - 9];
  const tilt = Math.max(...FACES.map((f) => rotate(before.q, f.n)[1]));
  assert.ok(tilt > 0.98, `seed ${seed} was still tipped before the final easing (${tilt.toFixed(3)})`);
  longest = Math.max(longest, t.frames.length / 60);
}
console.log(`ok  600 throws landed correctly, longest ${longest.toFixed(1)}s`);

// Snake tiers: only drops over 30 are Elders; the rest alternate so both lesser scenes show up.
for (const mode of ['classic', 'quick', 'chaos', 'demo'] as const) {
  const layout = tierLayout(mode);
  const tiers = layout.snakes.map((snake) => snakeTier(snake, layout));
  layout.snakes.forEach((snake, i) => assert.equal(tiers[i] === 'elder', snake.from - snake.to > 30, `${mode} ${snake.from}`));
  assert.ok(tiers.includes('venom') && tiers.includes('coil'), `${mode} is missing a lesser scene`);
}
console.log('ok  snake tiers map to kill scenes');

// Lightning: paths keep their endpoints, jitter stays bounded, branches start on the trunk.
let seedB = 7;
const rand = () => ((seedB = (seedB * 48271) % 2147483647) / 2147483647);
const from: [number, number, number] = [0, 5, 0], to: [number, number, number] = [3, 0, 1];
const path = boltPath(from, to, 1, 5, rand);
assert.equal(path.length, 33);
assert.deepEqual(path[0], from);
assert.deepEqual(path[path.length - 1], to);
const bolt = branchingBolt(from, to, rand);
assert.equal(bolt.length, 5);
for (const branch of bolt.slice(1)) assert.ok(bolt[0].some((p) => p.every((x, i) => x === branch[0][i])), 'branch is detached');
assert.ok(bolt.flat(2).every(Number.isFinite));
console.log('ok  lightning bolts are well formed');

// History and badges: only human players earn them, and bad saved data is dropped.
{
  const roster: PlayerSlot[] = [
    { id: 'P1', heroId: 'glacia', kind: 'human', personality: null },
    { id: 'P2', heroId: 'volt', kind: 'ai', personality: 'nightmare' },
  ];
  const rules = { knockback: true, killScenes: 'cinematic' as const, trapTiles: false, hitstop: true, rerolls: false };
  const base = createMatch(1, 1, 'classic', rules, roster);
  const moving = (patch: Partial<MatchState>): MatchState => ({ ...base, phase: 'moving', ...patch });
  const earned = (before: MatchState) => badgesFrom(before, applyMove(before, 'moveDone'));

  assert.deepEqual(earned(moving({ positions: [98, 0], events: [{ type: 'snake', player: 0, from: 98, to: 41 }] })), ['devoured']);
  assert.deepEqual(earned(moving({ positions: [0, 98], events: [{ type: 'snake', player: 1, from: 98, to: 41 }] })), []);
  assert.deepEqual(
    earned(moving({ positions: [30, 40], events: [{ type: 'knockback', attacker: 0, victim: 1, from: 40, to: 28 }] })),
    ['rime', 'devastator']);
  assert.deepEqual(earned(moving({ positions: [99, 5], events: [{ type: 'win', player: 0 }] })), ['conqueror', 'dreamslayer']);
  assert.deepEqual(earned(moving({ die: 6, sixRun: 2, stats: { ...base.stats, bestSixRun: [2, 0] } })), ['lucky']);

  const done = applyMove(moving({ positions: [99, 5], turnCount: 31, events: [{ type: 'walk', player: 0, path: [100] }, { type: 'win', player: 0 }] }), 'moveDone');
  const record = recordOf(done, 'vsComputer', 'jade', 1234);
  assert.equal(record.winner, 0);
  assert.equal(record.turns, 31);
  assert.equal(record.players[0].tile, 100);
  assert.deepEqual(sanitizeHistory(JSON.parse(JSON.stringify([record]))), [record]);
  assert.deepEqual(sanitizeHistory([null, { at: 'x' }, { ...record, winner: 9 }]), []);
  assert.deepEqual(sanitizeHistory('junk'), []);
  assert.deepEqual(sanitizeBadges({ bitten: 2, nonsense: 5, crushed: -1, rime: 'many' }), { bitten: 2 });
  assert.deepEqual(sanitizeBadges(null), {});
}
console.log('ok  history and badges');
