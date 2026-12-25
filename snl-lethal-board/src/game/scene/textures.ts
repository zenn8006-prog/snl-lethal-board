/** Procedural PBR maps (albedo, normal, roughness, emissive) so the game needs no image files. */
import * as THREE from 'three';
import { mulberry32 } from '../core/board';

export interface PbrMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
  metalnessMap?: THREE.CanvasTexture;
}

/** Tileable value noise summed over octaves, range about 0..1. */
function makeFbm(seed: number) {
  const rand = mulberry32(seed);
  const table = Float32Array.from({ length: 256 * 256 }, () => rand());
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number, period: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const tx = smooth(x - xi), ty = smooth(y - yi);
    const at = (a: number, b: number) => table[((b % period) * 256 + (a % period)) & 65535];
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * tx;
    const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * tx;
    return top + (bottom - top) * ty;
  };
  return (u: number, v: number, base: number, octaves: number) => {
    let sum = 0, amp = 0.5, period = base;
    for (let o = 0; o < octaves; o++) {
      sum += noise(u * period, v * period, period) * amp;
      amp *= 0.5;
      period *= 2;
    }
    return sum / (1 - amp * 2);
  };
}

function toTexture(size: number, pixel: (i: number, x: number, y: number) => [number, number, number], srgb: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const [r, g, b] = pixel(i, x, y);
      img.data.set([r, g, b, 255], i * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function normalFromHeight(height: Float32Array, size: number, strength: number) {
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  return toTexture(size, (_i, x, y) => {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const len = Math.hypot(dx, dy, 1);
    return [(dx / len) * 127 + 128, (dy / len) * 127 + 128, (1 / len) * 127 + 128];
  }, false);
}

const byte = (v: number) => Math.max(0, Math.min(255, v * 255));

/** Weathered stone with cracks. Albedo is near-grey so the theme colour can tint it. */
export function makeStone(size = 512, seed = 7): PbrMaps {
  const fbm = makeFbm(seed);
  const height = new Float32Array(size * size);
  const crack = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, i = y * size + x;
      const ridge = Math.abs(fbm(u, v, 5, 5) - 0.5);
      crack[i] = Math.max(0, 1 - ridge / 0.016);
      height[i] = fbm(u, v, 8, 6) * 0.8 + fbm(u, v, 48, 2) * 0.2 - crack[i] * 0.3;
    }
  }
  return {
    map: toTexture(size, (i) => {
      const g = byte(0.45 + height[i] * 0.75 - crack[i] * 0.3);
      return [g, g, g];
    }, true),
    normalMap: normalFromHeight(height, size, 5),
    roughnessMap: toTexture(size, (i) => {
      const r = byte(0.95 - height[i] * 0.45);
      return [r, r, r];
    }, false),
    // Mostly dull stone, with thin ore veins that catch the light.
    metalnessMap: toTexture(size, (i, x, y) => {
      const vein = Math.max(0, 1 - Math.abs(fbm(x / size, y / size, 4, 4) - 0.55) / 0.01);
      const m = byte(0.17 + vein * 0.75 - crack[i] * 0.15);
      return [m, m, m];
    }, false),
    emissiveMap: toTexture(size, (i, x, y) => {
      // Only some crack regions glow, so the molten seams read as patches.
      const e = byte(crack[i] * Math.max(0, fbm(x / size, y / size, 3, 2) - 0.45) * 4);
      return [e, e, e];
    }, true),
  };
}

/** Overlapping ridged reptile scales. */
export function makeScales(size = 256): PbrMaps {
  const height = new Float32Array(size * size);
  const cols = 10, rows = 12;
  const cw = size / cols, ch = size / rows;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let h = 0;
      // Later rows overlap earlier ones; check the neighbours that can cover this pixel.
      for (let row = Math.floor(y / ch) - 1; row <= Math.floor(y / ch) + 1; row++) {
        const offset = (((row % 2) + 2) % 2) * 0.5;
        const col = Math.round(x / cw - offset);
        const dx = (x - (col + offset) * cw) / (cw * 0.66);
        const dy = (y - row * ch) / (ch * 1.05);
        const d = Math.abs(dx) ** 1.6 + dy * dy;
        if (d < 1) {
          const keel = Math.max(0, 1 - Math.abs(dx) * 6) * 0.18;
          h = Math.max(h, (1 - d) * 0.65 + 0.2 + keel + dy * 0.12);
        }
      }
      height[y * size + x] = h;
    }
  }
  return {
    map: toTexture(size, (i) => {
      const g = byte(0.32 + height[i] * 0.72);
      return [g, g, g];
    }, true),
    normalMap: normalFromHeight(height, size, 3.5),
    roughnessMap: toTexture(size, (i) => {
      const r = byte(0.82 - height[i] * 0.5);
      return [r, r, r];
    }, false),
  };
}

export function disposeMaps(maps: PbrMaps) {
  maps.map.dispose();
  maps.normalMap.dispose();
  maps.roughnessMap.dispose();
  maps.emissiveMap?.dispose();
  maps.metalnessMap?.dispose();
}

/** Carved tile numbers for the whole board in one texture (one draw call). */
export function makeNumberAtlas(
  size: number, cols: number, rows: number,
  position: (tile: number) => { x: number; z: number },
) {
  const cell = 160;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${cell * 0.34}px Cinzel, Georgia, serif`;
  for (let tile = 1; tile <= size; tile++) {
    const p = position(tile);
    const x = (p.x + cols / 2) * cell, y = (p.z + rows / 2) * cell;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(String(tile), x - 3, y - 3); // shadowed upper lip
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillText(String(tile), x + 3, y + 3); // lit lower lip
    ctx.fillStyle = tile === size ? '#ffd45c' : '#d9cdbf';
    ctx.fillText(String(tile), x, y);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** A strip of invented glyphs used for glowing inlays. */
export function makeRuneStrip(seed = 3) {
  const rand = mulberry32(seed);
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let g = 0; g < 20; g++) {
    const ox = g * 51 + 12;
    ctx.beginPath();
    ctx.moveTo(ox + 14, 10);
    ctx.lineTo(ox + 14, 54);
    for (let s = 0; s < 3; s++) {
      const y = 14 + rand() * 36;
      ctx.moveTo(ox + 14, y);
      ctx.lineTo(ox + (rand() < 0.5 ? 2 : 26), y + (rand() - 0.5) * 26);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}
