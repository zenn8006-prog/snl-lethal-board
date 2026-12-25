import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { ForgeButton, Label, Page, spring } from '../components/ui/kit';
import { HEROES, PERSONALITIES } from '../game/core/heroes';
import { gameStore, useGame } from '../state/gameStore';
import { BADGES, summarize } from '../state/history';

export function VictoryPage() {
  const match = useGame((s) => s.match);
  const fresh = useGame((s) => s.freshBadges);
  if (!match || match.winner === null) return <Page><span /></Page>;

  const champion = match.players[match.winner];
  const hero = HEROES[champion.heroId];
  const summary = summarize(match);
  const climber = match.stats.biggestClimb.indexOf(summary.highestAscend);
  const lucky = match.stats.bestSixRun.indexOf(summary.luckyStreak);
  const stats: Array<{ label: string; value: ReactNode; who?: string }> = [
    { label: 'Total turns', value: summary.turns },
    { label: 'Snake kills', value: summary.snakeKills },
    { label: 'Knockbacks', value: summary.knockbacks },
    { label: 'Highest ascend', value: summary.highestAscend ? `+${summary.highestAscend}` : '—', who: summary.highestAscend ? match.players[climber].id : undefined },
    { label: 'Lucky streak', value: summary.luckyStreak ? `${summary.luckyStreak}× six` : '—', who: summary.luckyStreak ? match.players[lucky].id : undefined },
  ];

  return (
    <Page>
      <section className="sheet victory flex flex-col p-2 sm:p-4">
        <div className="glass pointer-events-auto flex min-h-0 flex-1 flex-col text-center">
          <header className="border-b border-white/10 px-3 py-2">
            <h1 className="metal-text text-4xl uppercase sm:text-5xl">Victory</h1>
            <p className="font-display text-lg font-black sm:text-2xl" style={{ color: hero.accent }}>{champion.id} — {hero.name}</p>
          </header>
          <div className="thin-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            <motion.dl className="grid grid-cols-6 gap-2" initial="hidden" animate="shown"
              variants={{ shown: { transition: { staggerChildren: 0.09, delayChildren: 0.25 } } }}>
              {stats.map((s, i) => (
                <motion.div key={s.label} className={`rounded-lg border border-white/10 bg-black/45 p-2 ${i < 3 ? 'col-span-2' : 'col-span-3'}`}
                  variants={{ hidden: { opacity: 0, y: 14 }, shown: { opacity: 1, y: 0 } }} transition={spring}>
                  <dt className="font-ui text-[11px] font-bold tracking-widest text-white/55 uppercase">{s.label}</dt>
                  <dd className="m-0 font-display text-2xl font-black text-gold">
                    {s.value}{s.who && <span className="ml-1.5 font-ui text-xs text-white/55">{s.who}</span>}
                  </dd>
                </motion.div>
              ))}
            </motion.dl>

            <table className="w-full font-ui text-sm font-semibold">
              <thead className="text-[10px] tracking-widest text-white/45 uppercase">
                <tr><th className="text-left">Champion</th><th>Tile</th><th>Bitten</th><th>KOs</th></tr>
              </thead>
              <tbody>
                {match.players.map((p, i) => (
                  <tr key={p.id} className="border-t border-white/10">
                    <td className="py-1 text-left" style={{ color: HEROES[p.heroId].accent }}>
                      {i === match.winner && '👑 '}{p.id} · {HEROES[p.heroId].name}
                      <span className="ml-1 text-[10px] text-white/40 uppercase">{p.personality ? PERSONALITIES[p.personality].name : ''}</span>
                    </td>
                    <td>{match.positions[i]}</td>
                    <td>{match.stats.snakeHits[i]}</td>
                    <td>{match.stats.knockbacks[i]}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {fresh.length > 0 && (
              <div>
                <Label>{fresh.length === 1 ? 'Badge unlocked' : 'Badges unlocked'}</Label>
                <ul className="flex flex-wrap justify-center gap-1.5">
                  {BADGES.filter((b) => fresh.includes(b.id)).map((b) => (
                    <li key={b.id} title={b.how} className="rounded-full border border-gold/60 bg-black/50 px-3 py-1 font-ui text-sm font-bold">
                      {b.icon} {b.name}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <footer className="grid grid-cols-2 gap-2 border-t border-white/10 p-3">
            <ForgeButton primary className="col-span-2 text-xl" onClick={() => gameStore.dispatch({ type: 'startMatch' })}>Rematch</ForgeButton>
            <ForgeButton className="!px-2 text-sm" onClick={() => gameStore.dispatch({ type: 'navigate', screen: 'setup' })}>Change arena</ForgeButton>
            <ForgeButton quiet className="!px-2 text-sm" onClick={() => gameStore.dispatch({ type: 'quitMatch' })}>Main menu</ForgeButton>
          </footer>
        </div>
      </section>
    </Page>
  );
}
