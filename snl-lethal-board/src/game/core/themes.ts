import type { ThemeId } from './types';

export interface ThemeDef {
  id: ThemeId;
  name: string;
  blurb: string;
  accent: string;
  stone: number;
  tileA: number;
  tileB: number;
  rune: number;
  abyssDeep: number;
  abyssHot: number;
  fog: number;
  key: number;
  rim: number;
  snake: number;
  snakeEye: number;
}

export const THEMES: Record<ThemeId, ThemeDef> = {
  obsidian: {
    id: 'obsidian', name: 'Obsidian Lava Temple', blurb: 'Basalt over a molten abyss.', accent: '#ff7a2f',
    stone: 0x5a5058, tileA: 0x7d6f74, tileB: 0x4a3f48, rune: 0xff6a1a, abyssDeep: 0x1a0502, abyssHot: 0xff5a0a,
    fog: 0x12080a, key: 0xffd2a0, rim: 0x5a86ff, snake: 0x6b2a1c, snakeEye: 0xffb000,
  },
  jade: {
    id: 'jade', name: 'Jade Serpent Shrine', blurb: 'Mossy marble, venom mist.', accent: '#4dffa0',
    stone: 0x46604f, tileA: 0x8fae93, tileB: 0x42604c, rune: 0x2dff8a, abyssDeep: 0x02140c, abyssHot: 0x17c45c,
    fog: 0x061410, key: 0xf4ffd8, rim: 0x3affd0, snake: 0x1f6b3a, snakeEye: 0xd8ff2a,
  },
  frost: {
    id: 'frost', name: 'Frost Citadel', blurb: 'Glacial stone under an aurora.', accent: '#7fe3ff',
    stone: 0x6d7f96, tileA: 0xc2d6e8, tileB: 0x6c85a3, rune: 0x66d9ff, abyssDeep: 0x03101f, abyssHot: 0x2a9dff,
    fog: 0x0a1422, key: 0xdcefff, rim: 0xb08cff, snake: 0x35566e, snakeEye: 0x8ff0ff,
  },
  neon: {
    id: 'neon', name: 'Cyber Neon Grid', blurb: 'Black glass and live current.', accent: '#ff3df0',
    stone: 0x1c1c30, tileA: 0x333358, tileB: 0x17172c, rune: 0x00f0ff, abyssDeep: 0x05020f, abyssHot: 0xc514ff,
    fog: 0x070414, key: 0xc8d4ff, rim: 0xff2ad4, snake: 0x2a1750, snakeEye: 0x00ffd0,
  },
};

export const THEME_ORDER: ThemeId[] = ['obsidian', 'jade', 'frost', 'neon'];
