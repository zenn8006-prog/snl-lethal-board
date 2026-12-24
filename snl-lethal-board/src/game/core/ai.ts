/** Bot judgement for the one real choice: keep the die or spend a Fate reroll. */
import { layoutFor } from './board';
import { resolveTurn, type MatchState } from './match';
import type { Personality } from './types';

interface Taste { knockback: number; lookahead: number; caution: number; margin: number }

export const TASTES: Record<Personality, Taste> = {
  aggressor: { knockback: 28, lookahead: 0, caution: 0, margin: 9 },
  tactical: { knockback: 8, lookahead: 0, caution: 0.3, margin: 13 },
  nightmare: { knockback: 16, lookahead: 0.3, caution: 0.5, margin: 11 },
};

function finalPosition(m: MatchState, die: number) {
  let pos = m.positions[m.turn];
  let knocks = 0;
  let snared = false;
  let won = false;
  for (const e of resolveTurn(m, die)) {
    if (e.type === 'walk') pos = e.path[e.path.length - 1];
    else if (e.type === 'knockback') knocks++;
    else if (e.type === 'win') won = true;
    else {
      pos = e.to;
      if (e.type === 'trap' && e.kind === 'snare') snared = true;
    }
  }
  return { pos, knocks, snared, won };
}

export function scoreDie(m: MatchState, die: number, personality: Personality): number {
  const taste = TASTES[personality];
  const { pos, knocks, snared, won } = finalPosition(m, die);
  if (won) return 1000;
  let score = pos - m.positions[m.turn] + knocks * taste.knockback - (snared ? 8 : 0);
  if (taste.lookahead) {
    // How good is the launch point for next turn?
    const layout = layoutFor(m.mode);
    let next = 0;
    for (let d = 1; d <= 6; d++) {
      const t = Math.min(layout.size, pos + d);
      const jump = layout.snakes.find((s) => s.from === t) ?? layout.ladders.find((l) => l.from === t);
      next += (jump ? jump.to : t) - pos;
    }
    score += (next / 6) * taste.lookahead;
  }
  if (taste.caution && m.rules.knockback) {
    // Each rival one die-roll behind can knock us off.
    const threats = m.positions.filter((p, i) => i !== m.turn && p < pos && pos - p <= 6).length;
    score -= threats * taste.caution * 2;
  }
  return score;
}

export function shouldReroll(m: MatchState): boolean {
  const player = m.players[m.turn];
  if (m.phase !== 'deciding' || m.rerolls[m.turn] <= 0 || !player.personality) return false;
  const scores = [1, 2, 3, 4, 5, 6].map((d) => scoreDie(m, d, player.personality!));
  const current = scores[m.die - 1];
  if (current >= 1000) return false;
  const mean = scores.reduce((a, b) => a + Math.min(b, 60), 0) / 6;
  return current < mean - TASTES[player.personality].margin;
}
