import { useState } from 'react';
import { ForgeButton, Label, Page, Sheet } from '../components/ui/kit';
import { HEROES, HERO_ORDER } from '../game/core/heroes';
import type { GameMode } from '../game/core/types';
import { gameStore, useGame } from '../state/gameStore';
import { BADGES } from '../state/history';

const MODE: Record<GameMode, string> = { classic: 'Classic Lethal', quick: 'Quick Duel', chaos: 'Chaos Traps', demo: 'Demo' };

export function StatsPage() {
  const history = useGame((s) => s.history);
  const badges = useGame((s) => s.badges);
  const [confirming, setConfirming] = useState(false);
  const unlocked = BADGES.filter((b) => badges[b.id]).length;
  const sum = (key: 'turns' | 'snakeKills' | 'knockbacks') => history.reduce((n, r) => n + r[key], 0);
  const wins = HERO_ORDER.map((id) => ({ id, n: history.filter((r) => r.players[r.winner].heroId === id).length }));

  return (
    <Page>
      <Sheet title="Stats" onBack={() => gameStore.dispatch({ type: 'navigate', screen: 'title' })}>
        {history.length > 0 && (
          <div>
            <Label>Last {history.length} {history.length === 1 ? 'match' : 'matches'}</Label>
            <div className="grid grid-cols-3 gap-2 text-center">
              {([['Turns', sum('turns')], ['Snake kills', sum('snakeKills')], ['Knockbacks', sum('knockbacks')]] as const).map(([label, n]) => (
                <div key={label} className="rounded-lg border border-white/10 bg-black/45 p-2">
                  <span className="block font-display text-2xl font-black text-gold">{n}</span>
                  <span className="font-ui text-[11px] font-bold tracking-widest text-white/55 uppercase">{label}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 flex flex-wrap justify-between gap-2 font-ui text-sm font-bold uppercase">
              {wins.map((w) => <span key={w.id} style={{ color: HEROES[w.id].accent }}>{HEROES[w.id].name} {w.n} {w.n === 1 ? 'win' : 'wins'}</span>)}
            </p>
          </div>
        )}

        <div>
          <Label>Kill badges · {unlocked}/{BADGES.length}</Label>
          <ul className="grid grid-cols-2 gap-2">
            {BADGES.map((b) => {
              const n = badges[b.id] ?? 0;
              return (
                <li key={b.id} className={`rounded-lg border p-2.5 ${n ? 'border-gold/60 bg-black/55' : 'border-white/10 bg-black/45 opacity-55'}`}>
                  <span className="font-display text-sm font-extrabold tracking-wider">{n ? b.icon : '🔒'} {b.name}</span>
                  {n > 1 && <span className="ml-1 font-ui text-xs font-bold text-gold">×{n}</span>}
                  <span className="block text-xs text-white/60">{b.how}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <Label>Match history</Label>
          {history.length === 0 && <p className="text-sm text-white/65">No battles recorded yet. Finished matches appear here.</p>}
          <ol className="space-y-1.5">
            {history.map((r, i) => {
              const champion = r.players[r.winner];
              return (
                <li key={`${r.at}-${i}`} className="rounded-lg border border-white/10 bg-black/45 px-3 py-2 font-ui">
                  <span className="flex justify-between gap-2 font-bold">
                    <span style={{ color: HEROES[champion.heroId].accent }}>👑 {champion.id} · {HEROES[champion.heroId].name}</span>
                    <span className="text-xs text-white/45">{new Date(r.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                  </span>
                  <span className="block text-xs font-semibold text-white/60">
                    {MODE[r.mode]} · {r.players.length} champions · {r.turns} turns · {r.snakeKills} snake kills · {r.knockbacks} KOs
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        {(history.length > 0 || unlocked > 0) && (
          <ForgeButton quiet className="w-full text-sm" onClick={() => {
            if (!confirming) return setConfirming(true);
            gameStore.dispatch({ type: 'clearHistory' });
            setConfirming(false);
          }}>
            {confirming ? 'Tap again to erase all' : 'Clear history & badges'}
          </ForgeButton>
        )}
      </Sheet>
    </Page>
  );
}
