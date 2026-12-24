import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { panForX, sound } from '../audio/SoundEngine';
import { Choices, ForgeButton, Label, Page, Sheet, spring } from '../components/ui/kit';
import { HEROES, HERO_ORDER, PERSONALITIES } from '../game/core/heroes';
import { THEMES } from '../game/core/themes';
import type { HeroId, Personality } from '../game/core/types';
import { gameStore, useGame } from '../state/gameStore';

export function HeroSelectPage() {
  const players = useGame((s) => s.players);
  const active = useGame((s) => s.activeSlot);
  const config = useGame((s) => s.config);
  const [sealed, setSealed] = useState(false);
  const { dispatch } = gameStore;
  const player = players[active];
  const hero = HEROES[player.heroId];

  const pick = (heroId: HeroId) => {
    sound.unlock();
    sound.play(`select_${heroId}`, { pan: panForX(-2) });
    dispatch({ type: 'assignHero', index: active, heroId });
  };

  return (
    <Page>
      <Sheet
        title="Champions"
        top="50%"
        onBack={() => dispatch({ type: 'navigate', screen: 'setup' })}
        footer={
          <ForgeButton primary className="w-full" onClick={() => { sound.play('ui_confirm'); setSealed(true); }}>
            Seal the pact
          </ForgeButton>
        }
      >
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${players.length}, minmax(0, 1fr))` }}>
          {players.map((p, i) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={i === active}
              onClick={() => { sound.play('ui_click'); dispatch({ type: 'selectSlot', index: i }); }}
              className="min-h-11 cursor-pointer rounded-lg border bg-black/45 font-ui font-bold"
              style={{ borderColor: i === active ? HEROES[p.heroId].accent : 'rgba(255,255,255,0.1)' }}
            >
              <span style={{ color: HEROES[p.heroId].accent }}>{p.id}</span>
              <span className="ml-1 text-xs text-white/60">{p.kind === 'ai' ? 'AI' : 'YOU'}</span>
              <span className="block text-xs tracking-wider uppercase">{HEROES[p.heroId].name}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {HERO_ORDER.map((id) => {
            const h = HEROES[id];
            const owner = players.find((p) => p.heroId === id);
            const on = player.heroId === id;
            return (
              <motion.button
                key={id}
                type="button"
                aria-pressed={on}
                onClick={() => pick(id)}
                onPointerEnter={() => sound.play('ui_hover')}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.95 }}
                transition={spring}
                className="hero-card relative aspect-[4/5] max-h-32 w-full cursor-pointer overflow-hidden rounded-lg border"
                style={{
                  borderColor: on ? h.accent : 'rgba(255,255,255,0.12)',
                  background: `radial-gradient(circle at 50% 30%, ${h.accent}55, #0b0a10 72%)`,
                  boxShadow: on ? `0 0 22px ${h.accent}88` : 'none',
                }}
              >
                <span className="block font-display text-3xl font-black" style={{ color: h.accent }}>{h.name[0]}</span>
                <span className="font-ui text-xs font-bold tracking-widest uppercase">{h.name}</span>
                {owner && (
                  <span className="absolute top-1 right-1 rounded bg-black/70 px-1 font-ui text-[10px] font-bold">{owner.id}</span>
                )}
              </motion.button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div key={hero.id} initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.16 }}>
            <h2 className="font-display text-2xl font-black tracking-wider" style={{ color: hero.accent }}>{hero.name}</h2>
            <p className="font-ui text-sm font-semibold tracking-[0.2em] text-white/60 uppercase">{hero.title}</p>
            <p className="my-1.5 inline-block rounded border px-2 py-1 font-ui text-sm font-bold tracking-wider uppercase"
              style={{ borderColor: hero.accent, background: `${hero.accent}22` }}>
              ⚔ Finisher · {hero.finisher}
            </p>
            <p className="text-sm text-white/70">{hero.lore}</p>
          </motion.div>
        </AnimatePresence>

        {player.kind === 'ai' && (
          <div>
            <Label>{player.id} personality</Label>
            <Choices<Personality>
              columns={3} value={player.personality ?? 'tactical'}
              onChange={(personality) => dispatch({ type: 'personality', index: active, personality })}
              options={(Object.keys(PERSONALITIES) as Personality[]).map((id) => ({ value: id, label: PERSONALITIES[id].name }))}
            />
            <p className="mt-1 text-xs text-white/55">{PERSONALITIES[player.personality ?? 'tactical'].blurb}</p>
          </div>
        )}
      </Sheet>

      <AnimatePresence>
        {sealed && (
          <motion.div
            className="pointer-events-auto absolute inset-0 z-10 grid place-items-center bg-black/65 p-4"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          >
            <motion.div role="dialog" aria-modal="true" className="glass w-full max-w-sm p-5 text-center"
              initial={{ scale: 0.85, y: 20 }} animate={{ scale: 1, y: 0 }} transition={spring}>
              <h2 className="metal-text text-3xl">PACT SEALED</h2>
              <p className="mt-1 font-ui tracking-widest text-white/70 uppercase">{THEMES[config.theme].name}</p>
              <ul className="my-3 space-y-1 font-ui font-semibold">
                {players.map((p) => (
                  <li key={p.id} style={{ color: HEROES[p.heroId].accent }}>
                    {p.id} · {HEROES[p.heroId].name} · {p.personality ? `${PERSONALITIES[p.personality].name} AI` : 'Human'}
                  </li>
                ))}
              </ul>
              <p className="mb-4 text-sm text-white/65">Your match is saved. The playable board, dice and turns arrive in Phase 2.</p>
              <div className="flex justify-center gap-2">
                <ForgeButton quiet onClick={() => setSealed(false)}>Change</ForgeButton>
                <ForgeButton primary onClick={() => dispatch({ type: 'navigate', screen: 'title' })}>Title</ForgeButton>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Page>
  );
}
