/** Everything that exists only during a match: hero tokens, the die, trap sigils, move playback. */
import * as THREE from 'three';
import { panForX, sound } from '../../audio/SoundEngine';
import type { AssetManager, HeroClip, ModelInstance } from '../AssetManager';
import { layoutFor, tilePosition, type BoardLayout } from '../core/board';
import { multiply, simulateThrow, type DiceThrow } from '../core/dicePhysics';
import type { MatchState, TurnEvent } from '../core/match';
import { buildDie, DIE_SIZE } from './dice';
import { disposeTree } from './dispose';
import { buildHero, type HeroRig } from './hero';
import type { Serpent } from './snake';
import { ladderCurve, TILE_TOP } from './temple';
import type { PbrMaps } from './textures';
import { Tweens } from './tween';

const TOKEN_SCALE = 0.48;
const SPREAD: Array<Array<[number, number]>> = [
  [[0, 0]],
  [[-0.22, 0], [0.22, 0]],
  [[-0.24, -0.16], [0.24, -0.16], [0, 0.22]],
  [[-0.23, -0.23], [0.23, -0.23], [-0.23, 0.23], [0.23, 0.23]],
];

export interface StageHost {
  scene: THREE.Scene;
  assets: AssetManager;
  wear: PbrMaps;
  serpentFor(headTile: number): Serpent | undefined;
  focus(point: THREE.Vector3 | null): void;
  shake(amount: number): void;
}

interface Token { holder: THREE.Group; rig: HeroRig | null; model: ModelInstance | null; ring: THREE.Mesh }

export class MatchStage {
  readonly tweens = new Tweens();
  private root = new THREE.Group();
  private tokens: Token[] = [];
  private die = buildDie();
  private layout: BoardLayout;
  private state: MatchState;
  private throwing: DiceThrow | null = null;
  private throwTime = 0;
  private nextImpact = 0;
  private settle: (() => void) | null = null;
  private busy = false;
  private disposed = false;
  private look = new THREE.Vector3();
  private trapTextures: THREE.Texture[] = [];

  constructor(private host: StageHost, match: MatchState, colors: number[]) {
    this.state = match;
    this.layout = layoutFor(match.mode);
    host.scene.add(this.root);
    this.root.add(this.die.mesh);
    match.players.forEach((player, i) => {
      const holder = new THREE.Group();
      const rig = buildHero(player.heroId, host.wear);
      holder.add(rig.group);
      holder.scale.setScalar(TOKEN_SCALE);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 0.78, 40),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(colors[i]).multiplyScalar(2), transparent: true, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      holder.add(ring);
      this.root.add(holder);
      const token: Token = { holder, rig, model: null, ring };
      this.tokens.push(token);
      void host.assets.hero(player.heroId).then((model) => {
        if (!model) return;
        if (this.disposed) { model.animator.dispose(); return; }
        token.rig?.dispose();
        token.rig = null;
        token.model = model;
        holder.add(model.scene);
        model.animator.play('Idle');
      });
    });
    this.buildTraps();
    this.place(match.positions);
  }

  private buildTraps() {
    const textures = new Map<string, THREE.Texture>();
    for (const trap of this.state.traps) {
      let map = textures.get(trap.kind);
      if (!map) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        const ctx = canvas.getContext('2d')!;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 6;
        ctx.strokeRect(8, 8, 112, 112);
        ctx.beginPath();
        if (trap.kind === 'spikes') {
          for (let i = 0; i < 3; i++) { ctx.moveTo(20 + i * 32, 106); ctx.lineTo(32 + i * 32, 78); ctx.lineTo(44 + i * 32, 106); }
        } else {
          ctx.arc(64, 92, 16, 0, Math.PI * 2);
          ctx.moveTo(40, 92); ctx.lineTo(20, 92); ctx.moveTo(88, 92); ctx.lineTo(108, 92);
        }
        ctx.stroke();
        map = new THREE.CanvasTexture(canvas);
        textures.set(trap.kind, map);
        this.trapTextures.push(map);
      }
      const sigil = new THREE.Mesh(
        new THREE.PlaneGeometry(0.88, 0.88),
        new THREE.MeshBasicMaterial({
          map, color: new THREE.Color(trap.kind === 'spikes' ? 0xff2a1a : 0xb45cff).multiplyScalar(1.6),
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        }),
      );
      const p = tilePosition(trap.tile, this.layout);
      sigil.position.set(p.x, TILE_TOP + 0.008, p.z);
      sigil.rotation.x = -Math.PI / 2;
      this.root.add(sigil);
    }
  }

  /** Where player `i` stands on `tile`, sharing the square politely. */
  private spot(tile: number, i: number, positions: number[], out = new THREE.Vector3()) {
    if (tile <= 0) {
      const first = tilePosition(1, this.layout);
      return out.set(first.x + i * 0.62, 0, this.layout.rows / 2 + 0.62);
    }
    const sharing = positions.map((p, k) => (p === tile || k === i ? k : -1)).filter((k) => k >= 0);
    const [dx, dz] = SPREAD[sharing.length - 1][sharing.indexOf(i)];
    const p = tilePosition(tile, this.layout);
    return out.set(p.x + dx, TILE_TOP, p.z + dz);
  }

  private place(positions: number[]) {
    this.tokens.forEach((t, i) => {
      this.spot(positions[i], i, positions, t.holder.position);
      t.holder.rotation.set(0, 0, 0);
      t.holder.scale.setScalar(TOKEN_SCALE);
    });
  }

  sync(match: MatchState) {
    this.state = match;
    if (match.phase === 'ready' || match.phase === 'over') {
      if (!this.busy) this.place(match.positions);
      this.die.mesh.visible = false;
      this.host.focus(null);
    }
  }

  private clip(i: number, name: HeroClip) { this.tokens[i].model?.animator.play(name); }

  rollDie(match: MatchState): Promise<void> {
    const bx = Math.min(2.6, this.layout.cols / 2 - 0.6), bz = Math.min(1.9, this.layout.rows / 2 - 0.6);
    this.throwing = simulateThrow(match.seed + match.rollCount * 7919, match.die, DIE_SIZE, TILE_TOP, bx, bz);
    this.throwTime = 0;
    this.nextImpact = 0;
    this.die.mesh.visible = true;
    sound.play('dice_clatter', { gain: 0.35 });
    return new Promise((resolve) => { this.settle = resolve; });
  }

  private hop(token: Token, from: THREE.Vector3, to: THREE.Vector3, seconds: number, height: number) {
    const a = from.clone();
    if (a.distanceToSquared(to) > 0.01) token.holder.rotation.y = Math.atan2(to.x - a.x, to.z - a.z);
    return this.tweens.run(seconds, (u) => {
      token.holder.position.lerpVectors(a, to, u);
      token.holder.position.y += Math.sin(u * Math.PI) * height;
      this.host.focus(token.holder.position);
    });
  }

  private tileSound(tile: number) { return { pan: panForX(tilePosition(tile, this.layout).x) }; }

  async play(events: TurnEvent[]) {
    this.busy = true;
    const positions = [...this.state.positions];
    for (const e of events) {
      if (this.disposed) return;
      if (e.type === 'walk') {
        const token = this.tokens[e.player];
        this.clip(e.player, 'Run');
        for (const tile of e.path) {
          positions[e.player] = tile;
          await this.hop(token, token.holder.position, this.spot(tile, e.player, positions), 0.22, 0.38);
          sound.play('step', this.tileSound(tile));
        }
        this.die.mesh.visible = false;
        this.clip(e.player, 'Idle');
      } else if (e.type === 'ladder') {
        const token = this.tokens[e.player];
        const curve = ladderCurve(e, this.layout);
        positions[e.player] = e.to;
        sound.play('ascend', this.tileSound(e.from));
        this.clip(e.player, 'Jump');
        await this.tweens.run(1.3, (u) => {
          const k = u * u * (3 - 2 * u);
          curve.getPoint(k, token.holder.position);
          token.holder.position.y += 0.2 * Math.sin(u * Math.PI);
          token.holder.rotation.y = k * Math.PI * 4;
          this.host.focus(token.holder.position);
        });
        await this.hop(token, token.holder.position, this.spot(e.to, e.player, positions), 0.2, 0.2);
      } else if (e.type === 'snake') {
        await this.swallow(e.player, e.from, e.to, positions);
      } else if (e.type === 'trap') {
        const token = this.tokens[e.player];
        sound.play('trap', this.tileSound(e.from));
        this.host.shake(0.45);
        this.clip(e.player, 'Hit_React');
        const base = token.holder.position.clone();
        await this.tweens.run(0.5, (u) => { token.holder.position.y = base.y + Math.sin(u * Math.PI * 3) * 0.25 * (1 - u); });
        positions[e.player] = e.to;
        if (e.to !== e.from) await this.hop(token, token.holder.position, this.spot(e.to, e.player, positions), 0.6, 1.1);
      } else if (e.type === 'knockback') {
        await this.knockback(e.attacker, e.victim, e.from, e.to, positions);
      } else {
        const token = this.tokens[e.player];
        sound.play('victory');
        this.clip(e.player, 'Victory');
        await this.tweens.run(1.6, (u) => {
          token.holder.position.y = TILE_TOP + Math.abs(Math.sin(u * Math.PI * 3)) * 0.5;
          token.holder.rotation.y = u * Math.PI * 2;
          this.host.focus(token.holder.position);
        });
      }
    }
    this.host.focus(null);
    this.busy = false;
  }

  /** Phase 2 bite: a short rattle, the strike, then a ride down the serpent's spine. */
  private async swallow(i: number, from: number, to: number, positions: number[]) {
    const token = this.tokens[i];
    const serpent = this.host.serpentFor(from);
    const base = token.holder.position.clone();
    sound.play('anticipation', this.tileSound(from));
    await this.tweens.run(0.8, (u) => {
      token.holder.position.x = base.x + Math.sin(u * 60) * 0.04 * u;
      this.host.focus(token.holder.position);
    });
    sound.play('impact', this.tileSound(from));
    this.host.shake(0.8);
    this.clip(i, 'Knockback_Fall');
    positions[i] = to;
    if (serpent) {
      const point = new THREE.Vector3(), start = token.holder.position.clone();
      await this.tweens.run(1.4, (u) => {
        serpent.sample(u * u * (3 - 2 * u), point);
        point.y += 0.12;
        token.holder.position.lerpVectors(start, point, Math.min(1, u * 6));
        token.holder.rotation.set(u * Math.PI * 4, token.holder.rotation.y, 0);
        this.host.focus(token.holder.position);
      });
    }
    token.holder.rotation.set(0, 0, 0);
    sound.play('aftermath', this.tileSound(to));
    await this.hop(token, token.holder.position, this.spot(to, i, positions), 0.3, 0.2);
    this.clip(i, 'Idle');
  }

  private async knockback(attacker: number, victim: number, from: number, to: number, positions: number[]) {
    const hitter = this.tokens[attacker], target = this.tokens[victim];
    const home = hitter.holder.position.clone(), hit = target.holder.position.clone();
    hitter.holder.rotation.y = Math.atan2(hit.x - home.x, hit.z - home.z);
    this.clip(attacker, 'Attack_Slash');
    await this.tweens.run(0.35, (u) => {
      hitter.holder.position.lerpVectors(home, hit, Math.sin(u * Math.PI) * 0.7);
      hitter.holder.position.y += Math.sin(u * Math.PI) * 0.6;
      this.host.focus(hitter.holder.position);
    });
    sound.play('impact', this.tileSound(from));
    this.host.shake(0.7);
    this.clip(victim, 'Knockback_Fall');
    positions[victim] = to;
    const end = this.spot(to, victim, positions);
    await this.tweens.run(0.95, (u) => {
      target.holder.position.lerpVectors(hit, end, u);
      target.holder.position.y += Math.sin(u * Math.PI) * 2.2;
      target.holder.rotation.set(u * Math.PI * 4, target.holder.rotation.y, 0);
      this.host.focus(target.holder.position);
    });
    target.holder.rotation.set(0, 0, 0);
    this.clip(victim, 'Idle');
    this.clip(attacker, 'Idle');
  }

  update(dt: number, t: number, watch: THREE.Vector3) {
    this.tweens.update(dt);
    const thrown = this.throwing;
    if (thrown) {
      this.throwTime += dt;
      const index = Math.min(thrown.frames.length - 1, Math.floor(this.throwTime * 60));
      const frame = thrown.frames[index];
      this.die.mesh.position.set(...frame.p);
      this.die.mesh.quaternion.set(...multiply(frame.q, thrown.correction));
      while (thrown.impacts[this.nextImpact] && thrown.impacts[this.nextImpact].frame <= index) {
        sound.play('dice_hit', { gain: thrown.impacts[this.nextImpact].strength, pan: panForX(frame.p[0]) });
        this.nextImpact++;
      }
      this.host.focus(this.die.mesh.position);
      // Hold on the result for a moment before the rules carry on.
      if (this.throwTime > thrown.frames.length / 60 + 0.45) {
        this.throwing = null;
        this.settle?.();
      }
    }
    // Heroes watch the die while it is out, otherwise the camera.
    this.look.copy(this.die.mesh.visible ? this.die.mesh.position : watch);
    this.tokens.forEach((token, i) => {
      const active = i === this.state.turn && this.state.phase !== 'over';
      token.ring.scale.setScalar(active ? 1.1 + Math.sin(t * 5) * 0.12 : 0.85);
      (token.ring.material as THREE.MeshBasicMaterial).opacity = active ? 1 : 0.4;
      token.rig?.update(t + i * 1.3, this.look);
      token.model?.animator.update(dt);
    });
  }

  dispose() {
    this.disposed = true;
    this.tweens.clear();
    this.throwing = null;
    this.host.focus(null);
    this.tokens.forEach((t) => {
      t.rig?.dispose();
      t.model?.animator.dispose();
      t.model?.scene.removeFromParent();
    });
    this.die.dispose();
    this.trapTextures.forEach((t) => t.dispose());
    disposeTree(this.root);
  }
}
