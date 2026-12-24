import type { Quality } from './types';

export interface QualityPreset { pixelRatio: number; shadowMap: number; bloom: boolean; embers: number }

export const QUALITY: Record<Quality, QualityPreset> = {
  ultra: { pixelRatio: 2, shadowMap: 2048, bloom: true, embers: 900 },
  high: { pixelRatio: 1.5, shadowMap: 1024, bloom: true, embers: 550 },
  balanced: { pixelRatio: 1, shadowMap: 512, bloom: false, embers: 250 },
};

/** Phones and low-end machines start on Balanced; the player can raise it in Settings. */
export function detectQuality(): Quality {
  if (typeof window === 'undefined') return 'balanced';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  if (touch || weak) return 'balanced';
  return (nav.hardwareConcurrency ?? 8) >= 12 ? 'ultra' : 'high';
}
