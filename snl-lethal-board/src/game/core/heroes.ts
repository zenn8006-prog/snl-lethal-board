import type { HeroId, Personality } from './types';

export interface HeroDef {
  id: HeroId;
  name: string;
  title: string;
  finisher: string;
  lore: string;
  accent: string; // CSS colour
  color: number; // same colour for Three.js
  armor: number;
  trim: number;
}

export const HEROES: Record<HeroId, HeroDef> = {
  ignis: {
    id: 'ignis', name: 'Ignis', title: 'The Cinder Warden', finisher: 'Fire Leap-Slam',
    lore: 'Forged in the abyss beneath the temple. He lands like a meteor.',
    accent: '#ff7a2f', color: 0xff6a1f, armor: 0x3a2620, trim: 0xc8893a,
  },
  glacia: {
    id: 'glacia', name: 'Glacia', title: 'The Rime Lancer', finisher: 'Frost Shatter',
    lore: 'Her spear freezes the moment of impact, then breaks it apart.',
    accent: '#7fe3ff', color: 0x6fd8ff, armor: 0x506a82, trim: 0xd6ecf5,
  },
  volt: {
    id: 'volt', name: 'Volt', title: 'The Storm Duelist', finisher: 'Lightning Blink-Strike',
    lore: 'Twin blades, one heartbeat. You hear the thunder afterwards.',
    accent: '#ffd84a', color: 0xffd23a, armor: 0x252a45, trim: 0xf0c94a,
  },
  umbra: {
    id: 'umbra', name: 'Umbra', title: 'The Hollow Reaper', finisher: 'Shadow Crescent Slash',
    lore: 'No face under the hood. Only the arc of the scythe.',
    accent: '#b57bff', color: 0x9b4dff, armor: 0x17121f, trim: 0x6d5a8c,
  },
};

export const HERO_ORDER: HeroId[] = ['ignis', 'glacia', 'volt', 'umbra'];

export const PERSONALITIES: Record<Personality, { name: string; blurb: string }> = {
  aggressor: { name: 'Aggressor', blurb: 'Hunts other players for knockbacks.' },
  tactical: { name: 'Tactical', blurb: 'Plays safe and chases ladders.' },
  nightmare: { name: 'Nightmare', blurb: 'Weighs every risk and punishes mistakes.' },
};
