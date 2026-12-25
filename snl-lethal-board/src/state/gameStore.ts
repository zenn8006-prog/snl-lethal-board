/**
 * Single source of truth. All changes go through `reduce` with plain-object actions, so
 * online play can later send the same actions over WebSocket/PartyKit and replay them.
 */
import { useSyncExternalStore } from 'react';
import { HERO_ORDER } from '../game/core/heroes';
import { THEMES } from '../game/core/themes';
import { detectQuality } from '../game/core/quality';
import { applyMove, createMatch, type MatchMove, type MatchState } from '../game/core/match';
import type {
  GameState, HeroId, MatchConfig, Personality, PlayerSlot, RuleSet, Screen, Settings, SlotId,
} from '../game/core/types';
import { HISTORY_LIMIT, badgesFrom, recordOf, sanitizeBadges, sanitizeHistory } from './history';

export type Action =
  | { type: 'navigate'; screen: Screen }
  | { type: 'configure'; patch: Partial<Omit<MatchConfig, 'rules'>> }
  | { type: 'rules'; patch: Partial<RuleSet> }
  | { type: 'selectSlot'; index: number }
  | { type: 'assignHero'; index: number; heroId: HeroId }
  | { type: 'personality'; index: number; personality: Personality }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'startMatch' }
  | { type: 'quitMatch' }
  | { type: 'move'; move: MatchMove; at?: number } // `at` dates a finished match in the history
  | { type: 'clearHistory' };

const SLOT_IDS: SlotId[] = ['P1', 'P2', 'P3', 'P4'];
const BOT_DEFAULTS: Personality[] = ['aggressor', 'tactical', 'nightmare', 'aggressor'];

export function rosterSize(c: MatchConfig): number {
  if (c.mode === 'demo') return Math.max(2, c.botCount + 1);
  return c.playStyle === 'vsComputer' ? c.botCount + 1 : c.humanCount;
}

/** Rebuilds the player list for a config while keeping earlier hero picks unique. */
export function buildRoster(config: MatchConfig, previous: PlayerSlot[]): PlayerSlot[] {
  const taken = new Set<HeroId>();
  return SLOT_IDS.slice(0, rosterSize(config)).map((id, i) => {
    const wanted = previous[i]?.heroId;
    const heroId = wanted && !taken.has(wanted) ? wanted : HERO_ORDER.find((h) => !taken.has(h))!;
    taken.add(heroId);
    const ai = config.mode === 'demo' || (config.playStyle === 'vsComputer' && i > 0);
    return {
      id,
      heroId,
      kind: ai ? 'ai' : 'human',
      personality: ai ? previous[i]?.personality ?? BOT_DEFAULTS[i] : null,
    };
  });
}

export function reduce(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'navigate':
      return { ...state, screen: action.screen, activeSlot: 0 };
    case 'configure': {
      const config = { ...state.config, ...action.patch };
      if (action.patch.mode === 'chaos') config.rules = { ...config.rules, trapTiles: true };
      return { ...state, config, players: buildRoster(config, state.players), activeSlot: 0 };
    }
    case 'rules': {
      const rules = { ...state.config.rules, ...action.patch };
      if (state.config.mode === 'chaos') rules.trapTiles = true;
      return { ...state, config: { ...state.config, rules } };
    }
    case 'selectSlot':
      return state.players[action.index] ? { ...state, activeSlot: action.index } : state;
    case 'assignHero': {
      const current = state.players[action.index];
      if (!current) return state;
      // Picking a hero someone else holds swaps the two, so there are never duplicates.
      const players = state.players.map((p, i) => {
        if (i === action.index) return { ...p, heroId: action.heroId };
        return p.heroId === action.heroId ? { ...p, heroId: current.heroId } : p;
      });
      return { ...state, players };
    }
    case 'personality':
      return {
        ...state,
        players: state.players.map((p, i) =>
          i === action.index && p.kind === 'ai' ? { ...p, personality: action.personality } : p),
      };
    case 'settings':
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case 'startMatch': {
      const { mode, rules } = state.config;
      // Advancing the seed makes a rematch play out differently while staying reproducible.
      const seed = (Math.imul(state.seed, 48271) + 1) >>> 0;
      const id = (state.match?.id ?? 0) + 1;
      return { ...state, seed, screen: 'game', freshBadges: [], match: createMatch(id, seed, mode, rules, state.players) };
    }
    case 'quitMatch':
      // The finished match stays so its id keeps counting up; leaving the screen clears the stage.
      return { ...state, screen: 'title', activeSlot: 0 };
    case 'move': {
      if (!state.match) return state;
      const before = state.match;
      const match = applyMove(before, action.move);
      if (match === before) return state;
      return action.move === 'moveDone' ? settleTurn({ ...state, match }, before, action.at ?? 0) : { ...state, match };
    }
    case 'clearHistory':
      return { ...state, history: [], badges: {}, freshBadges: [] };
  }
}

/** After a move lands: award badges and, if it won the match, file it and show the podium. */
function settleTurn(state: GameState, before: MatchState, at: number): GameState {
  const match = state.match!;
  let { badges, freshBadges, history, screen } = state;
  for (const id of badgesFrom(before, match)) {
    if (!badges[id]) freshBadges = [...freshBadges, id];
    badges = { ...badges, [id]: (badges[id] ?? 0) + 1 };
  }
  if (match.phase === 'over') {
    screen = 'victory';
    // Watch/Demo matches are not the player's own, so they stay out of the history.
    if (match.mode !== 'demo') {
      history = [recordOf(match, state.config.playStyle, state.config.theme, at), ...history].slice(0, HISTORY_LIMIT);
    }
  }
  return { ...state, badges, freshBadges, history, screen };
}

const STORAGE_KEY = 'snl-lethal-board/v1';

function defaults(): GameState {
  const config: MatchConfig = {
    mode: 'classic', playStyle: 'vsComputer', botCount: 1, humanCount: 2, theme: 'obsidian',
    rules: { knockback: true, killScenes: 'cinematic', trapTiles: false, hitstop: true, rerolls: true },
  };
  return {
    version: 1,
    seed: Math.floor(Math.random() * 2 ** 31),
    screen: 'title',
    config,
    players: buildRoster(config, []),
    activeSlot: 0,
    match: null,
    history: [],
    badges: {},
    freshBadges: [],
    settings: {
      master: 0.8, sfx: 0.9, ambient: 0.55, muted: false, quality: detectQuality(), cameraShake: 0.7, speed: 'normal',
    },
  };
}

function load(): GameState {
  const base = defaults();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<Pick<GameState, 'config' | 'settings' | 'players' | 'history' | 'badges'>>;
    const config: MatchConfig = {
      ...base.config, ...saved.config,
      rules: { ...base.config.rules, ...saved.config?.rules },
    };
    if (!THEMES[config.theme]) config.theme = base.config.theme;
    const players = (saved.players ?? []).filter((p) => HERO_ORDER.includes(p.heroId));
    return {
      ...base, config, players: buildRoster(config, players), settings: { ...base.settings, ...saved.settings },
      history: sanitizeHistory(saved.history), badges: sanitizeBadges(saved.badges),
    };
  } catch {
    return base; // corrupt or blocked storage must never stop the game
  }
}

let state = load();
const listeners = new Set<() => void>();

export const gameStore = {
  getState: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  dispatch(action: Action) {
    const next = reduce(state, action);
    if (next === state) return;
    state = next;
    try {
      const { config, settings, players, history, badges } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ config, settings, players, history, badges }));
    } catch { /* private mode: keep playing without persistence */ }
    listeners.forEach((l) => l());
  },
};

/** Selectors must return existing references or primitives (no freshly built objects). */
export function useGame<T>(selector: (s: GameState) => T): T {
  return useSyncExternalStore(gameStore.subscribe, () => selector(state), () => selector(state));
}
