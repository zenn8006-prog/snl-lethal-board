/**
 * Optional external models. Drop a .glb into /public/models/ and it replaces the procedural one.
 * Missing or invalid files resolve to null, so callers keep their fallback.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HeroId } from './core/types';
import { disposeTree } from './scene/dispose';

export type HeroClip = 'Idle' | 'Run' | 'Jump' | 'Attack_Slam' | 'Attack_Slash' | 'Hit_React' | 'Knockback_Fall' | 'Death' | 'Victory';
export type SnakeClip = 'Idle_Coil' | 'Hiss_Alert' | 'Strike_Bite' | 'Coil_Crush';
export type SnakeSlot = 'snake_cobra' | 'snake_python' | 'snake_elder';

const BLEND_SECONDS = 0.18;
const ONE_SHOT = new Set(['Jump', 'Attack_Slam', 'Attack_Slash', 'Hit_React', 'Knockback_Fall', 'Death', 'Strike_Bite']);

export class Animator {
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;

  constructor(private root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root);
    clips.forEach((c) => this.actions.set(c.name.split('|').pop()!.trim().toLowerCase(), this.mixer.clipAction(c)));
  }

  play(name: HeroClip | SnakeClip): boolean {
    const next = this.actions.get(name.toLowerCase());
    if (!next) return false;
    if (next === this.current && next.isRunning()) return true;
    next.reset();
    next.setLoop(ONE_SHOT.has(name) ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = ONE_SHOT.has(name);
    next.play();
    if (this.current && this.current !== next) this.current.crossFadeTo(next, BLEND_SECONDS, false);
    this.current = next;
    return true;
  }

  update(dt: number) { this.mixer.update(dt); }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
}

export interface ModelInstance { scene: THREE.Object3D; animator: Animator; height: number }

export class AssetManager {
  private loader = new GLTFLoader();
  private cache = new Map<string, Promise<GLTF | null>>();

  private load(name: string): Promise<GLTF | null> {
    let pending = this.cache.get(name);
    if (!pending) {
      pending = this.fetchModel(name);
      this.cache.set(name, pending);
    }
    return pending;
  }

  private async fetchModel(name: string): Promise<GLTF | null> {
    const base = `${import.meta.env.BASE_URL}models/`;
    try {
      const res = await fetch(`${base}${name}.glb`);
      if (!res.ok) return null;
      const data = await res.arrayBuffer();
      // Binary glTF starts with "glTF"; a dev server's 404 page does not.
      if (data.byteLength < 4 || new TextDecoder().decode(data.slice(0, 4)) !== 'glTF') return null;
      return await this.loader.parseAsync(data, base);
    } catch (err) {
      console.warn(`Could not load ${name}.glb, using the procedural model.`, err);
      return null;
    }
  }

  /**
   * A fresh, animatable copy resting on y = 0, scaled so that its height (or, with `fit: 'longest'`,
   * its longest side) is `size` world units.
   */
  private async instance(name: string, size: number, fit: 'height' | 'longest' = 'height'): Promise<ModelInstance | null> {
    const gltf = await this.load(name);
    if (!gltf) return null;
    const model = SkeletonUtils.clone(gltf.scene);
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }
    });
    const box = new THREE.Box3().setFromObject(model);
    const tall = box.max.y - box.min.y;
    const span = fit === 'height' ? tall : Math.max(tall, box.max.x - box.min.x, box.max.z - box.min.z);
    const scale = size / Math.max(0.001, span);
    model.scale.setScalar(scale);
    model.position.y = -box.min.y * scale;
    const scene = new THREE.Group();
    scene.add(model);
    return { scene, animator: new Animator(model, gltf.animations), height: tall * scale };
  }

  hero(id: HeroId) { return this.instance(`hero_${id}`, 2.05); }
  snake(slot: SnakeSlot) {
    const size = { snake_cobra: 1.5, snake_python: 1.7, snake_elder: 2.3 }[slot];
    return this.instance(slot, size, 'longest');
  }

  /** Clones share GPU data with the cached originals, so it is only freed here. */
  async dispose() {
    const loaded = await Promise.all(this.cache.values());
    loaded.forEach((gltf) => {
      if (!gltf) return;
      gltf.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (!m) return;
        (Array.isArray(m) ? m : [m]).forEach((mat) => Object.values(mat).forEach((v) => (v as THREE.Texture)?.isTexture && (v as THREE.Texture).dispose()));
      });
      disposeTree(gltf.scene);
    });
    this.cache.clear();
  }
}
