import { AnimatePresence } from 'framer-motion';
import { useEffect, useRef, type ComponentType } from 'react';
import { sound } from './audio/SoundEngine';
import { SceneCanvas } from './components/SceneCanvas';
import type { SceneManager } from './game/SceneManager';
import { HEROES } from './game/core/heroes';
import { THEMES } from './game/core/themes';
import type { Screen } from './game/core/types';
import { GamePage } from './pages/GamePage';
import { HeroSelectPage } from './pages/HeroSelectPage';
import { SettingsPage } from './pages/SettingsPage';
import { SetupPage } from './pages/SetupPage';
import { StatsPage } from './pages/StatsPage';
import { TitlePage } from './pages/TitlePage';
import { VictoryPage } from './pages/VictoryPage';
import { gameStore, useGame } from './state/gameStore';

const PAGES: Record<Exclude<Screen, 'game'>, ComponentType> = {
  title: TitlePage, setup: SetupPage, heroes: HeroSelectPage, settings: SettingsPage, stats: StatsPage,
  victory: VictoryPage,
};
const BACK: Record<Screen, Screen> = { title: 'title', setup: 'title', heroes: 'setup', game: 'game', victory: 'title', settings: 'title', stats: 'title' };

export default function App() {
  const screen = useGame((s) => s.screen);
  const settings = useGame((s) => s.settings);
  const accent = useGame((s) => {
    if (s.screen === 'heroes') return HEROES[s.players[s.activeSlot].heroId].accent;
    if (s.screen === 'game' && s.match) return HEROES[s.match.players[s.match.turn].heroId].accent;
    if (s.screen === 'victory' && s.match && s.match.winner !== null) return HEROES[s.match.players[s.match.winner].heroId].accent;
    return THEMES[s.config.theme].accent;
  });
  const scene = useRef<SceneManager | null>(null);
  const Current = screen === 'game' ? null : PAGES[screen];

  useEffect(() => sound.applyVolumes(settings), [settings]);

  useEffect(() => {
    const on = () => sound.suspend(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  useEffect(() => {
    const unlock = () => sound.unlock();
    const key = (e: KeyboardEvent) => {
      unlock();
      if (e.repeat) return;
      const s = gameStore.getState();
      if (e.code === 'KeyR') scene.current?.resetCamera();
      if (e.code === 'KeyM') gameStore.dispatch({ type: 'settings', patch: { muted: !s.settings.muted } });
      if (e.code === 'Escape' && s.screen !== 'title' && s.screen !== 'game') { // in a match Esc pauses
        sound.play('ui_back');
        gameStore.dispatch({ type: 'navigate', screen: BACK[s.screen] });
      }
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', key);
    };
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accent);
  }, [accent]);

  return (
    <div className="relative h-dvh w-screen overflow-hidden">
      <SceneCanvas sceneRef={scene} />
      <div className="vignette pointer-events-none absolute inset-0" />
      <AnimatePresence mode="wait">
        {Current ? <Current key={screen} /> : <GamePage key="game" scene={scene} />}
      </AnimatePresence>
    </div>
  );
}
