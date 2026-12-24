import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { sound } from '../audio/SoundEngine';
import { ForgeButton, Page, Slider, spring } from '../components/ui/kit';
import { MatchRunner } from '../game/MatchRunner';
import { useCine } from '../state/cineStore';
import type { SceneManager } from '../game/SceneManager';
import { layoutFor } from '../game/core/board';
import { HEROES, PERSONALITIES } from '../game/core/heroes';
import type { MatchState } from '../game/core/match';
import type { Speed } from '../game/core/types';
import { gameStore, useGame } from '../state/gameStore';

const SPEEDS: Speed[] = ['normal', 'fast', 'cinematic'];
const SPEED_LABEL: Record<Speed, string> = { normal: '1×', fast: '2×', cinematic: 'CINE' };

export function GamePage({ scene }: { scene: RefObject<SceneManager | null> }) {
  const match = useGame((s) => s.match);
  const playStyle = useGame((s) => s.config.playStyle);
  const settings = useGame((s) => s.settings);
  const [paused, setPaused] = useState(false);
  const cine = useCine();
  const skip = () => scene.current?.match?.skip();
  const [handedTo, setHandedTo] = useState('');
  const runner = useRef<MatchRunner | null>(null);

  useEffect(() => {
    const r = new MatchRunner(() => scene.current);
    runner.current = r;
    return () => r.dispose();
  }, [scene]);
  useEffect(() => { runner.current?.setPaused(paused); }, [paused]);

  const player = match?.players[match.turn];
  const human = player?.kind === 'human';
  const turnKey = match ? `${match.id}:${match.turn}` : '';
  const handoff = !!match && match.mode !== 'demo' && playStyle === 'passAndPlay'
    && match.phase === 'ready' && human && handedTo !== turnKey;

  const roll = () => {
    sound.unlock();
    setHandedTo(turnKey);
    gameStore.dispatch({ type: 'move', move: 'roll' });
  };
  const canRoll = !!match && match.phase === 'ready' && human && !paused;
  const deciding = !!match && match.phase === 'deciding' && human && !paused;

  // The listener is attached once; the ref always holds the latest closure.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.code === 'Space') {
      e.preventDefault(); // stops a focused button from also firing
      if (e.type !== 'keydown' || e.repeat) return;
      if (cine.playing && !paused) skip();
      else if (canRoll) roll();
      else if (deciding) gameStore.dispatch({ type: 'move', move: 'keep' });
    }
    if (e.code === 'Escape' && e.type === 'keydown' && match?.phase !== 'over') setPaused((p) => !p);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on);
    window.addEventListener('keyup', on);
    return () => {
      window.removeEventListener('keydown', on);
      window.removeEventListener('keyup', on);
    };
  }, []);

  if (!match || !player) return <Page><span /></Page>;
  const hero = HEROES[player.heroId];
  const rolled = match.phase === 'deciding' || match.phase === 'moving';
  const status = match.phase === 'rolling' ? 'The die is cast…'
    : match.phase === 'moving' ? `${player.id} rolled ${match.die}`
    : match.phase === 'deciding' ? (human ? `You rolled ${match.die}` : `${player.id} weighs a ${match.die}…`)
    : match.phase === 'over' ? '' : human ? `${player.id} · ${hero.name} — your turn` : `${player.id} · ${hero.name} is thinking…`;

  return (
    <Page>
      {/* The HUD steps aside while the letterbox is down. */}
      <div className={`hud-fade ${cine.letterbox ? 'hud-hidden' : ''}`}>
      <PlayerStrip match={match} />
      <KillFeed match={match} />

      <div className="hud-bottom">
        <p className="rounded-full bg-black/65 px-4 py-1 font-ui text-sm font-bold tracking-widest uppercase" style={{ color: hero.accent }}>
          {status}
        </p>
        {deciding ? (
          <div className="flex w-full gap-2">
            <ForgeButton primary className="!min-h-16 flex-1 text-xl" onClick={() => gameStore.dispatch({ type: 'move', move: 'keep' })}>
              Keep {match.die}
            </ForgeButton>
            <ForgeButton className="!min-h-16 flex-1 !px-2 text-sm" onClick={() => gameStore.dispatch({ type: 'move', move: 'reroll' })}>
              Reroll · {match.rerolls[match.turn]} left
            </ForgeButton>
          </div>
        ) : (
          <div className={`w-full ${canRoll ? '' : 'opacity-45'}`}>
            <ForgeButton primary className="!min-h-16 w-full text-2xl" onClick={() => canRoll && roll()}>
              {rolled ? `⚂ ${match.die}` : 'Roll dice'}
            </ForgeButton>
          </div>
        )}
      </div>

      <div className="hud-icons">
        <Icon label={`Game speed ${SPEED_LABEL[settings.speed]}`}
          onClick={() => gameStore.dispatch({ type: 'settings', patch: { speed: SPEEDS[(SPEEDS.indexOf(settings.speed) + 1) % 3] } })}>
          {SPEED_LABEL[settings.speed]}
        </Icon>
        <Icon label="Reset camera" onClick={() => scene.current?.resetCamera()}>⌖</Icon>
        <Icon label={settings.muted ? 'Unmute' : 'Mute'}
          onClick={() => gameStore.dispatch({ type: 'settings', patch: { muted: !settings.muted } })}>
          {settings.muted ? '🔇' : '🔊'}
        </Icon>
        <Icon label="Pause" onClick={() => setPaused(true)}>❚❚</Icon>
      </div>
      </div>

      <div aria-hidden className={`letterbox top-0 ${cine.letterbox ? '' : '-translate-y-full'}`} />
      <div aria-hidden className={`letterbox bottom-0 ${cine.letterbox ? '' : 'translate-y-full'}`} />
      {cine.playing && cine.letterbox && !paused && (
        <button type="button" onClick={skip} className="pointer-events-auto absolute inset-0 cursor-pointer" aria-label="Skip scene">
          <span className="skip-badge">Tap to skip</span>
        </button>
      )}
      {cine.callout && (
        <p key={cine.callout.id} role="status" className="callout" style={{ ['--tone' as string]: cine.callout.color }}>
          {cine.callout.text}
        </p>
      )}

      <AnimatePresence>
        {handoff && !paused && (
          <motion.button type="button" onClick={roll}
            className="pointer-events-auto absolute inset-0 z-10 grid cursor-pointer place-items-center bg-black/75 p-6"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.span className="glass block w-full max-w-md p-8 text-center" initial={{ scale: 0.85 }} animate={{ scale: 1 }} transition={spring}>
              <span className="block font-ui text-sm font-bold tracking-[0.5em] text-white/60 uppercase">Pass to</span>
              <span className="block font-display text-4xl font-black" style={{ color: hero.accent }}>{player.id} — {hero.name}</span>
              <span className="mt-3 block font-ui text-lg font-bold tracking-[0.3em] uppercase">Tap to roll</span>
            </motion.span>
          </motion.button>
        )}

        {paused && (
          <Overlay key="pause" title="Paused">
            <div className="mb-3 text-left">
              <Slider label="Volume" value={settings.master} onChange={(master) => gameStore.dispatch({ type: 'settings', patch: { master } })} />
            </div>
            <ForgeButton primary onClick={() => setPaused(false)}>Resume</ForgeButton>
            <ForgeButton onClick={() => { setPaused(false); gameStore.dispatch({ type: 'startMatch' }); }}>Restart</ForgeButton>
            <ForgeButton quiet onClick={() => gameStore.dispatch({ type: 'quitMatch' })}>Quit to title</ForgeButton>
          </Overlay>
        )}

        {match.winner !== null && (
          <Overlay key="winner" title="Victory">
            <p className="font-display text-2xl font-black" style={{ color: HEROES[match.players[match.winner].heroId].accent }}>
              {match.players[match.winner].id} — {HEROES[match.players[match.winner].heroId].name}
            </p>
            <p className="mb-3 font-ui font-semibold tracking-wider text-white/70 uppercase">
              {match.turnCount} turns · Snake kills {sum(match.stats.snakeHits)} · Knockbacks {sum(match.stats.knockbacks)}
            </p>
            <ForgeButton primary onClick={() => gameStore.dispatch({ type: 'startMatch' })}>Rematch</ForgeButton>
            <ForgeButton onClick={() => gameStore.dispatch({ type: 'navigate', screen: 'setup' })}>Change arena</ForgeButton>
            <ForgeButton quiet onClick={() => gameStore.dispatch({ type: 'quitMatch' })}>Main menu</ForgeButton>
          </Overlay>
        )}
      </AnimatePresence>
    </Page>
  );
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

function PlayerStrip({ match }: { match: MatchState }) {
  const size = layoutFor(match.mode).size;
  return (
    <ul className="hud-strip" style={{ gridTemplateColumns: `repeat(${match.players.length}, minmax(0, 12rem))` }}>
      {match.players.map((p, i) => {
        const h = HEROES[p.heroId];
        const active = i === match.turn && match.phase !== 'over';
        return (
          <motion.li key={p.id} aria-current={active} className="glass flex items-center gap-2 p-1.5 sm:p-2"
            animate={{ y: active ? 3 : 0 }} transition={spring}
            style={{ ['--accent' as string]: h.accent, boxShadow: active ? `0 0 22px ${h.accent}aa` : undefined, opacity: active ? 1 : 0.75 }}>
            <span className="hidden h-9 w-9 shrink-0 place-items-center rounded-full font-display text-lg font-black sm:grid"
              style={{ color: h.accent, border: `2px solid ${h.accent}`, background: `${h.accent}22` }}>{h.name[0]}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-1 font-ui font-bold">
                <span className="truncate text-xs uppercase" style={{ color: h.accent }}>
                  {p.id}<span className="hidden sm:inline"> · {h.name}</span>
                </span>
                <span className="text-sm">{match.positions[i]}<span className="text-[10px] text-white/45">/{size}</span></span>
              </span>
              <span className="my-0.5 block h-1.5 overflow-hidden rounded bg-white/10">
                <motion.span className="block h-full" style={{ background: h.accent }} animate={{ width: `${(match.positions[i] / size) * 100}%` }} />
              </span>
              <span className="flex justify-between gap-1 font-ui text-[10px] font-semibold text-white/60 uppercase">
                <span className="truncate">
                  <span className="hidden sm:inline">{p.personality ? PERSONALITIES[p.personality].name : 'Human'}</span>
                  <span className="sm:hidden">{p.personality ? 'AI' : ''}</span>
                </span>
                <span className="whitespace-nowrap">
                  {match.snared[i] && '⛓ '}
                  {match.stats.killStreak[i] > 0 && `🔥${match.stats.killStreak[i]} `}
                  {match.rules.rerolls && '◆'.repeat(match.rerolls[i])}
                </span>
              </span>
            </span>
          </motion.li>
        );
      })}
    </ul>
  );
}

const TONE = { bad: '#ff6b5a', good: '#7dffb0', info: '#e8bd62' };

function KillFeed({ match }: { match: MatchState }) {
  return (
    <ul className="hud-feed" aria-live="polite">
      {match.log.slice(-3).map((entry) => (
        <li key={`${match.id}-${entry.id}`} className="feed-entry" style={{ borderColor: TONE[entry.tone], color: TONE[entry.tone] }}>
          {entry.text}
        </li>
      ))}
    </ul>
  );
}

function Icon({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label}
      onClick={() => { sound.unlock(); sound.play('ui_click'); onClick(); }}
      className="glass pointer-events-auto grid h-11 w-11 cursor-pointer place-items-center font-ui text-sm font-bold">
      {children}
    </button>
  );
}

function Overlay({ title, children }: { title: string; children: ReactNode }) {
  return (
    <motion.div className="pointer-events-auto absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-black/60 p-4"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div role="dialog" aria-modal="true" aria-label={title} className="glass flex w-full max-w-xs flex-col gap-2 p-5 text-center"
        initial={{ scale: 0.85, y: 20 }} animate={{ scale: 1, y: 0 }} transition={spring}>
        <h2 className="metal-text text-4xl uppercase">{title}</h2>
        {children}
      </motion.div>
    </motion.div>
  );
}
