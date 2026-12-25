import type { BadgeId, Badges, MatchRecord } from '../../state/history';
import type { MatchState } from './match';

/** Every type here is plain JSON so match state can be sent over a socket unchanged. */
export type Screen = 'title' | 'setup' | 'heroes' | 'game' | 'victory' | 'settings' | 'stats';
export type Speed = 'normal' | 'fast' | 'cinematic';
export type GameMode = 'classic' | 'quick' | 'chaos' | 'demo';
export type PlayStyle = 'vsComputer' | 'passAndPlay' | 'hotseat';
export type ThemeId = 'obsidian' | 'jade' | 'frost' | 'neon';
export type HeroId = 'ignis' | 'glacia' | 'volt' | 'umbra';
export type Personality = 'aggressor' | 'tactical' | 'nightmare';
export type KillSceneMode = 'cinematic' | 'fast' | 'off';
export type Quality = 'ultra' | 'high' | 'balanced';
export type SlotId = 'P1' | 'P2' | 'P3' | 'P4';

export interface RuleSet {
  knockback: boolean;
  killScenes: KillSceneMode;
  trapTiles: boolean;
  hitstop: boolean;
  rerolls: boolean; // each player gets a few "Fate" rerolls per match
}

export interface MatchConfig {
  mode: GameMode;
  playStyle: PlayStyle;
  botCount: number; // 1..3, used by vsComputer and demo (demo uses botCount + 1 bots)
  humanCount: number; // 2..4, used by passAndPlay and hotseat
  theme: ThemeId;
  rules: RuleSet;
}

export interface PlayerSlot {
  id: SlotId;
  heroId: HeroId;
  kind: 'human' | 'ai';
  personality: Personality | null;
}

export interface Settings {
  master: number;
  sfx: number;
  ambient: number;
  muted: boolean;
  quality: Quality;
  cameraShake: number;
  speed: Speed;
}

export interface GameState {
  version: 1;
  seed: number;
  screen: Screen;
  config: MatchConfig;
  players: PlayerSlot[];
  activeSlot: number;
  settings: Settings;
  match: MatchState | null;
  history: MatchRecord[]; // newest first
  badges: Badges;
  freshBadges: BadgeId[]; // unlocked for the first time during the current match
}
