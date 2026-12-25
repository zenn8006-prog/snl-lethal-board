/**
 * Client-side director: watches the match phase, plays the matching animation, then sends the
 * next move. Rules stay in the store; this only decides *when* the next move is sent.
 */
import { sound, type SfxId } from '../audio/SoundEngine';
import { gameStore } from '../state/gameStore';
import type { SceneManager } from './SceneManager';
import { shouldReroll } from './core/ai';
import type { MatchMove, MatchState } from './core/match';

const COMBAT_SOUNDS: SfxId[] = [
  'dice_clatter', 'dice_hit', 'step', 'trap', 'anticipation', 'impact', 'aftermath', 'ascend', 'victory',
  'venom', 'crush', 'heartbeat', 'vortex', 'spit', 'firestorm', 'shatter', 'thunder', 'slash',
];

export class MatchRunner {
  private key = '';
  private paused = false;
  private disposed = false;
  private unsubscribe: () => void;
  private timers = new Set<number>();

  constructor(private scene: () => SceneManager | null) {
    // Fetch any recorded combat sounds now, so the first kill already uses them.
    sound.preload(COMBAT_SOUNDS);
    this.unsubscribe = gameStore.subscribe(() => this.react());
    this.react();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.scene()?.setPaused(paused);
  }

  /** Waits in game time: pausing freezes it and 2x speed halves it. */
  private wait(ms: number) {
    return new Promise<void>((resolve) => {
      let elapsed = 0;
      const id = window.setInterval(() => {
        if (this.paused) return;
        elapsed += gameStore.getState().settings.speed === 'fast' ? 100 : 50;
        if (elapsed < ms) return;
        window.clearInterval(id);
        this.timers.delete(id);
        resolve();
      }, 50);
      this.timers.add(id);
    });
  }

  private react() {
    const m = gameStore.getState().match;
    if (!m) { this.key = ''; return; }
    const key = `${m.id}:${m.phase}:${m.turnCount}:${m.rollCount}`;
    if (key === this.key) return;
    this.key = key;
    void this.step(m, key);
  }

  private send(key: string, move: MatchMove) {
    // The world may have changed while we animated (quit, rematch, unmount).
    if (!this.disposed && key === this.key && gameStore.getState().screen === 'game') gameStore.dispatch({ type: 'move', move, at: Date.now() });
  }

  private async step(m: MatchState, key: string) {
    const bot = m.players[m.turn].kind === 'ai';
    const stage = this.scene()?.match;
    if (m.phase === 'ready' && bot) {
      await this.wait(850);
      this.send(key, 'roll');
    } else if (m.phase === 'rolling') {
      await (stage ? stage.rollDie(m) : this.wait(900));
      this.send(key, 'diceSettled');
    } else if (m.phase === 'deciding' && bot) {
      await this.wait(700);
      if (!this.disposed && key === this.key && shouldReroll(m)) {
        sound.play('ui_confirm', { gain: 0.6 });
        this.send(key, 'reroll');
      } else this.send(key, 'keep');
    } else if (m.phase === 'moving') {
      await (stage ? stage.play(m.events) : this.wait(1200));
      this.send(key, 'moveDone');
    }
  }

  dispose() {
    this.disposed = true;
    this.unsubscribe();
    this.timers.forEach((id) => window.clearInterval(id));
    this.scene()?.setPaused(false);
  }
}
