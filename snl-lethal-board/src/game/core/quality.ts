import type { Quality } from './types';

export interface QualityPreset { pixelRatio: number; shadowMap: number; bloom: boolean; embers: number }

export const QUALITY: Record<Quality, QualityPreset> = {
  ultra: { pixelRatio: 2, shadowMap: 2048, bloom: true, embers: 900 },
  high: { pixelRatio: 1.5, shadowMap: 1024, bloom: true, embers: 550 },
  balanced: { pixelRatio: 1, shadowMap: 512, bloom: false, embers: 250 },
};

/** Software renderers and older integrated or mobile graphics, judged by the WebGL renderer name. */
export const isWeakRenderer = (name: string) =>
  /swiftshader|llvmpipe|software|basic render|intel(\(r\))? (u?hd|gma)|mali-[4t]|adreno \(tm\) [1-5]\d\d|powervr/i.test(name);

function weakGpu(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return true;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext(); // browsers allow only a few live contexts
    return isWeakRenderer(name);
  } catch {
    return false;
  }
}

/** Phones and low-end machines start on Balanced; the player can raise it in Settings. */
export function detectQuality(): Quality {
  if (typeof window === 'undefined') return 'balanced';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  if (touch || weak || weakGpu()) return 'balanced';
  return (nav.hardwareConcurrency ?? 8) >= 12 ? 'ultra' : 'high';
}
