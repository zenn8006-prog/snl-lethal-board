/**
 * The choreography: three snake kills, four hero finishers and the ladder ascend.
 * Each is an async script over the tween clock, so pause, speed, hitstop and skip just work.
 */
import * as THREE from 'three';
import { panForX, sound, type SfxId } from '../audio/SoundEngine';
import { cineStore } from '../state/cineStore';
import type { HeroClip } from './AssetManager';
import type { CameraDirector } from './CameraDirector';
import type { PostFx } from './PostFx';
import type { VfxEngine } from './VfxEngine';
import type { HeroId } from './core/types';
import type { Serpent } from './scene/snake';
import type { Tweens } from './scene/tween';

export interface Actor {
  holder: THREE.Group;
  heroId: HeroId;
  color: number;
  clip(name: HeroClip): void;
}

export interface Stagehand {
  tweens: Tweens;
  vfx: VfxEngine;
  post: PostFx;
  camera: CameraDirector;
  /** false for "Fast" kill scenes: same beats, shorter, no camera work or letterbox. */
  full: boolean;
  tokenScale: number;
  /** Freeze-frame on contact, with flash, colour split and shake. */
  impact(strength: number): void;
  spotlight(at: THREE.Vector3 | null, color?: number): void;
}

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = v(0, 1, 0);
const ease = (u: number) => u * u * (3 - 2 * u);
const chest = (a: Actor) => a.holder.position.clone().add(v(0, 0.55, 0));
const flatDirection = (from: THREE.Vector3, to: THREE.Vector3) => {
  const d = to.clone().sub(from).setY(0);
  return d.lengthSq() < 1e-4 ? v(0, 0, -1) : d.normalize();
};
const face = (a: Actor, toward: THREE.Vector3) => {
  a.holder.rotation.set(0, Math.atan2(toward.x - a.holder.position.x, toward.z - a.holder.position.z), 0);
};

const run = (s: Stagehand, seconds: number, step?: (u: number) => void) => s.tweens.run(s.full ? seconds : seconds * 0.55, step);
const play = (id: SfxId, at: THREE.Vector3) => sound.play(id, { pan: panForX(at.x) });
const shot = (s: Stagehand, eye: THREE.Vector3, look: THREE.Vector3, speed?: number) => { if (s.full) s.camera.shot(eye, look, speed); };
const follow = (s: Stagehand, p: THREE.Vector3, speed = 5) => shot(s, p.clone().add(v(0.6, 2.4, 3.2)), p.clone().add(v(0, 0.3, 0)), speed);

function curtainUp(s: Stagehand, dim: number) {
  cineStore.begin(s.full);
  s.post.dim(s.full ? dim : 0);
}

/** Lands on `to` with a dust kick and settles the token upright. */
function settle(s: Stagehand, actor: Actor, color: number, size: number) {
  actor.holder.rotation.set(0, 0, 0);
  actor.holder.scale.setScalar(s.tokenScale);
  s.vfx.crater(actor.holder.position, color, size);
  s.vfx.burst(actor.holder.position.clone().add(v(0, 0.1, 0)), 0xb89a7a, 40, 2.4, 7, 0.7);
  s.camera.shake(0.45);
  actor.clip('Idle');
}

/** Thrown along an arc, tumbling, with the camera chasing. */
async function hurl(s: Stagehand, actor: Actor, to: THREE.Vector3, seconds: number, height: number, turns: number) {
  const from = actor.holder.position.clone();
  let sparks = 0;
  await run(s, seconds, (u) => {
    actor.holder.position.lerpVectors(from, to, u);
    actor.holder.position.y += Math.sin(u * Math.PI) * height;
    actor.holder.rotation.set(u * Math.PI * 2 * turns, actor.holder.rotation.y, 0);
    if (u > sparks) { s.vfx.trail(actor.holder.position, actor.color); sparks += 0.1; }
    follow(s, actor.holder.position);
  });
}

export interface SnakeKill { victim: Actor; serpent: Serpent; landing: THREE.Vector3 }

/** Cobra / viper: rear up, lunge, white-flash bite, venom burst, ride down the spine. */
export async function venomStrike(s: Stagehand, { victim, serpent, landing }: SnakeKill) {
  const base = victim.holder.position.clone();
  const tail = serpent.sample(1, v());
  const d = flatDirection(base, tail); // the direction the snake's body runs
  const side = d.clone().cross(UP);
  const rear = base.clone().addScaledVector(d, 1.0).add(v(0, 1.7, 0));
  const bite = chest(victim).addScaledVector(d, 0.3);
  face(victim, base.clone().add(d));
  curtainUp(s, 0.5);
  shot(s, base.clone().addScaledVector(d, -1.9).addScaledVector(side, 0.45).add(v(0, 0.35, 0)), base.clone().addScaledVector(d, 0.4).add(v(0, 1.05, 0)), 5);
  play('anticipation', base);
  serpent.play('Hiss_Alert');
  await run(s, 1.1, (u) => {
    serpent.pose.target.copy(rear);
    serpent.pose.lunge = ease(u);
    serpent.pose.glow = u;
    serpent.pose.hood = u * 1.2;
    victim.holder.position.x = base.x + Math.sin(u * 70) * 0.025 * u;
  });
  shot(s, base.clone().addScaledVector(side, 1.9).addScaledVector(d, -0.4).add(v(0, 0.9, 0)), chest(victim), 14);
  serpent.play('Strike_Bite');
  await run(s, 0.16, (u) => serpent.pose.target.lerpVectors(rear, bite, u * u));
  play('impact', base);
  play('venom', base);
  s.impact(1);
  s.vfx.venom(chest(victim));
  cineStore.callout('BITTEN!', '#4dffa0');
  victim.clip('Knockback_Fall');
  await run(s, 0.45, (u) => { victim.holder.rotation.x = -u * 0.7; });
  await run(s, 0.45, (u) => {
    serpent.pose.lunge = 1 - ease(u);
    serpent.pose.glow = serpent.pose.hood = 1 - u;
  });
  serpent.resetPose();
  play('aftermath', base);
  const from = victim.holder.position.clone(), point = v();
  let sparks = 0;
  await run(s, 1.5, (u) => {
    serpent.sample(ease(u), point).add(v(0, 0.12, 0));
    victim.holder.position.lerpVectors(from, point, Math.min(1, u * 5));
    victim.holder.rotation.set(u * Math.PI * 6, victim.holder.rotation.y, 0);
    if (u > sparks) { s.vfx.trail(victim.holder.position, 0x35ff7a); sparks += 0.08; }
    follow(s, victim.holder.position);
  });
  await hurl(s, victim, landing, 0.35, 0.5, 1);
  settle(s, victim, 0x35ff7a, 1.3);
}

/** Python / boa: spiral orbit, glowing coils, heartbeat squeeze, spiralling launch. */
export async function coilCrush(s: Stagehand, { victim, serpent, landing }: SnakeKill) {
  const base = victim.holder.position.clone();
  curtainUp(s, 0.5);
  serpent.pose.coilCenter.copy(base);
  play('anticipation', base);
  serpent.play('Coil_Crush');
  const orbit = (angle: number, radius: number, height: number, speed: number) =>
    shot(s, base.clone().add(v(Math.cos(angle) * radius, height, Math.sin(angle) * radius)), base.clone().add(v(0, 0.55, 0)), speed);
  await run(s, 1.5, (u) => {
    serpent.pose.coil = ease(u);
    serpent.pose.glow = u * 0.8;
    orbit(1.2 + u * 3.8, 2.3, 0.5 + u * 1.6, 8);
    victim.holder.rotation.y = u * 3;
  });
  for (let beat = 0; beat < 2; beat++) {
    play('heartbeat', base);
    s.post.dim(0.85);
    await run(s, 0.42, (u) => {
      serpent.pose.coilRadius = 0.42 - (beat + ease(u)) * 0.07;
      victim.holder.scale.x = victim.holder.scale.z = s.tokenScale * (1 - (beat + u) * 0.09);
      if (u > 0.55) s.post.dim(0.5);
    });
    s.camera.shake(0.3);
  }
  serpent.pose.coilRadius = 0.23;
  play('impact', base);
  play('crush', base);
  s.impact(1);
  s.vfx.shockwave(chest(victim), 0xffb347, 1.7, 0.6, 0.3);
  s.vfx.shockwave(base.clone().add(v(0, 0.9, 0)), 0xffb347, 1.1, 0.45, 0.15);
  cineStore.callout('CRUSHED!', '#ffb347');
  await run(s, 0.35);
  victim.holder.scale.setScalar(s.tokenScale);
  victim.clip('Knockback_Fall');
  play('aftermath', base);
  const from = victim.holder.position.clone();
  let sparks = 0;
  await run(s, 1.5, (u) => {
    serpent.pose.coil = Math.max(0, 1 - u * 3);
    serpent.pose.glow = Math.max(0, 0.8 - u * 2);
    victim.holder.position.lerpVectors(from, landing, ease(u));
    // A widening, then closing, corkscrew on the way down.
    const swirl = Math.sin(u * Math.PI) * 0.9;
    victim.holder.position.x += Math.cos(u * Math.PI * 5) * swirl;
    victim.holder.position.z += Math.sin(u * Math.PI * 5) * swirl;
    victim.holder.position.y += Math.sin(u * Math.PI) * 2.4;
    victim.holder.rotation.set(u * Math.PI * 4, u * Math.PI * 8, 0);
    if (u > sparks) { s.vfx.trail(victim.holder.position, 0xffb347); sparks += 0.06; }
    follow(s, victim.holder.position);
  });
  serpent.resetPose();
  settle(s, victim, 0xffb347, 1.4);
}

/** Elder snake: runes flare, the jaw unhinges, blackout, and the victim is spat into a crater. */
export async function shadowDevour(s: Stagehand, { victim, serpent, landing }: SnakeKill) {
  const base = victim.holder.position.clone();
  const d = flatDirection(base, serpent.sample(1, v()));
  const side = d.clone().cross(UP);
  const maw = base.clone().addScaledVector(d, 0.85).add(v(0, 1.0, 0));
  face(victim, base.clone().add(d));
  curtainUp(s, 0.65);
  shot(s, base.clone().addScaledVector(d, -3.2).addScaledVector(side, 2.2).add(v(0, 2.2, 0)), base.clone().add(v(0, 0.8, 0)), 3);
  play('anticipation', base);
  play('vortex', base);
  s.vfx.vortex(maw, 0xb45cff, s.full ? 1.9 : 1.1);
  serpent.play('Hiss_Alert');
  let pulses = 0;
  await run(s, 1.25, (u) => {
    serpent.pose.target.copy(maw);
    serpent.pose.lunge = ease(u);
    serpent.pose.jaw = ease(u);
    serpent.pose.headScale = 1 + ease(u) * 1.4;
    serpent.pose.glow = u;
    if (u >= pulses) { s.vfx.shockwave(base.clone().add(v(0, 0.05, 0)), 0xb45cff, 1.5, 0.5, 0.08); pulses += 0.34; }
  });
  const from = victim.holder.position.clone(), mouth = v();
  serpent.play('Strike_Bite');
  await run(s, 0.55, (u) => {
    victim.holder.position.lerpVectors(from, serpent.mouth(mouth), u * u);
    victim.holder.rotation.y += 0.25;
    victim.holder.scale.setScalar(s.tokenScale * (1 - u * 0.92));
  });
  play('impact', base);
  play('crush', base);
  s.impact(1);
  s.post.blackout(1);
  serpent.pose.jaw = 0;
  cineStore.callout('DEVOURED!', '#c58bff');
  victim.holder.visible = false;
  await run(s, 0.55);
  serpent.resetPose();
  const start = landing.clone().add(v(-1.3, 2.6, -0.9));
  victim.holder.position.copy(start);
  victim.holder.visible = true;
  if (s.full) s.camera.shot(landing.clone().add(v(2.1, 1.7, 2.7)), landing.clone().add(v(0, 0.4, 0)), 40);
  s.post.blackout(0);
  play('spit', landing);
  victim.clip('Knockback_Fall');
  await run(s, 0.5, (u) => {
    victim.holder.position.lerpVectors(start, landing, u * u);
    victim.holder.scale.setScalar(s.tokenScale * Math.min(1, 0.08 + u * 1.6));
    victim.holder.rotation.x = u * Math.PI * 3;
    s.vfx.trail(victim.holder.position, 0x8a3dff);
  });
  play('aftermath', landing);
  settle(s, victim, 0xb45cff, 2.3);
  s.impact(0.6);
  s.vfx.fog(landing.clone().add(v(0, 0.3, 0)), 0x7a2dd0, 7, 1.1);
  await run(s, 0.8);
}

export interface Knockback { attacker: Actor; victim: Actor; landing: THREE.Vector3; devastated: boolean }

/** Duel framing, the hero's signature strike, then the victim is thrown off the tile. */
export async function finisher(s: Stagehand, { attacker, victim, landing, devastated }: Knockback) {
  const spot = victim.holder.position.clone();
  const home = attacker.holder.position.clone();
  const dir = v(spot.x <= 0 ? -1 : 1, 0, 0); // from the attacker to the victim
  const stand = spot.clone().addScaledVector(dir, -1.25);
  const mid = stand.clone().lerp(spot, 0.5);
  curtainUp(s, 0.6);
  s.spotlight(mid.clone().add(v(0, 1.9, 0.6)), attacker.color);
  shot(s, mid.clone().add(v(0, 0.95, 3.1)), mid.clone().add(v(0, 0.65, 0)), 7);
  play('anticipation', spot);
  face(attacker, stand);
  const stepFrom = attacker.holder.position.clone();
  await run(s, 0.45, (u) => {
    attacker.holder.position.lerpVectors(stepFrom, stand, ease(u));
    attacker.holder.position.y += Math.sin(u * Math.PI) * 0.35;
  });
  face(attacker, spot);
  face(victim, stand);
  attacker.clip(attacker.heroId === 'ignis' ? 'Attack_Slam' : 'Attack_Slash');

  const contact = () => {
    play('impact', spot);
    s.impact(1);
    cineStore.callout(devastated ? 'DEVASTATED!' : 'KO!', `#${attacker.color.toString(16).padStart(6, '0')}`);
    victim.clip('Hit_React');
  };
  const near = spot.clone().addScaledVector(dir, -0.4);

  if (attacker.heroId === 'ignis') {
    // Fire Leap-Slam
    const apex = mid.clone().add(v(0, 2.3, 0));
    await run(s, 0.55, (u) => {
      attacker.holder.position.lerpVectors(stand, apex, ease(u));
      attacker.holder.rotation.x = -u * Math.PI * 2;
      s.vfx.trail(attacker.holder.position, attacker.color);
    });
    attacker.holder.rotation.x = 0;
    await run(s, 0.16, (u) => attacker.holder.position.lerpVectors(apex, near, u * u));
    contact();
    play('firestorm', spot);
    s.vfx.fire(spot);
    s.vfx.crater(spot, 0xff6a1f, 2.2);
  } else if (attacker.heroId === 'glacia') {
    // Frost Shatter: crystals close around the victim, then the spear breaks them.
    const cage = s.vfx.iceCage(spot);
    s.vfx.fog(spot.clone().add(v(0, 0.3, 0)), 0x9fe8ff, 4);
    play('select_glacia', spot);
    await run(s, 0.65, (u) => cage.grow(ease(u)));
    await run(s, 0.17, (u) => attacker.holder.position.lerpVectors(stand, near, u * u));
    cage.remove();
    contact();
    play('shatter', spot);
    s.vfx.frostShatter(chest(victim));
    s.vfx.crater(spot, 0x7fe3ff, 1.8);
  } else if (attacker.heroId === 'volt') {
    // Lightning Blink-Strike
    const behind = spot.clone().addScaledVector(dir, 0.55);
    play('select_volt', spot);
    s.vfx.lightning(chest(attacker), chest(victim), attacker.color, 0.35);
    attacker.holder.visible = false;
    await run(s, 0.28);
    attacker.holder.position.copy(behind);
    attacker.holder.visible = true;
    face(attacker, spot);
    s.vfx.lightning(chest(victim).add(v(0.4, 5, -0.6)), spot, attacker.color, 0.55);
    contact();
    play('thunder', spot);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      s.vfx.lightning(chest(victim), spot.clone().add(v(Math.cos(a) * 1.3, 0.05, Math.sin(a) * 1.3)), attacker.color, 0.5);
    }
    s.vfx.crater(spot, 0xffd23a, 1.7);
  } else {
    // Shadow Crescent Slash
    const through = spot.clone().addScaledVector(dir, 0.75);
    s.vfx.fog(chest(attacker), 0x5a1f99, 4, 0.7);
    await run(s, 0.3);
    await run(s, 0.16, (u) => attacker.holder.position.lerpVectors(stand, through, u));
    const yaw = Math.atan2(dir.x, dir.z) + Math.PI;
    play('slash', spot);
    s.vfx.slash(chest(victim), attacker.color, 1.15, 0.55, yaw);
    s.vfx.slash(chest(victim), 0x4a1a80, 1.4, -0.4, yaw + 0.5, 0.9, 0.7);
    s.vfx.slash(chest(victim), 0x2a0d4a, 1.65, 0.15, yaw - 0.6, 1.1, 0.9);
    contact();
    s.vfx.fog(spot.clone().add(v(0, 0.4, 0)), 0x4a1a80, 6);
    s.vfx.crater(spot, 0x9b4dff, 1.7);
  }

  await run(s, 0.45);
  s.spotlight(null);
  s.post.dim(s.full ? 0.3 : 0);
  victim.clip('Knockback_Fall');
  play('aftermath', spot);
  await hurl(s, victim, landing, 1.05, 2.3, 3);
  settle(s, victim, attacker.color, 1.4);
  const back = attacker.holder.position.clone();
  await run(s, 0.35, (u) => {
    attacker.holder.position.lerpVectors(back, home, ease(u));
    attacker.holder.position.y += Math.sin(u * Math.PI) * 0.4;
  });
  attacker.holder.rotation.set(0, 0, 0);
  attacker.clip('Idle');
}

/** Levitation along the ladder inside a beam of light. */
export async function ascend(s: Stagehand, actor: Actor, curve: THREE.QuadraticBezierCurve3, landing: THREE.Vector3) {
  cineStore.begin(false);
  const gold = 0xffd56a;
  const start = actor.holder.position.clone();
  play('ascend', start);
  s.vfx.ascend(start, gold);
  cineStore.callout('ASCEND!', '#ffd56a');
  actor.clip('Jump');
  await run(s, 0.4, (u) => { actor.holder.position.y = start.y + ease(u) * 0.45; });
  const point = v();
  let motes = 0;
  await run(s, 1.5, (u) => {
    curve.getPoint(ease(u), point);
    actor.holder.position.lerpVectors(start.clone().add(v(0, 0.45, 0)), point.add(v(0, 0.45, 0)), Math.min(1, u * 4));
    actor.holder.rotation.y = u * Math.PI * 6;
    if (u > motes) {
      const a = u * 30;
      for (const k of [0, Math.PI]) s.vfx.trail(actor.holder.position.clone().add(v(Math.cos(a + k) * 0.45, 0.3, Math.sin(a + k) * 0.45)), gold);
      motes += 0.03;
    }
  });
  s.vfx.ascend(landing, gold);
  const top = actor.holder.position.clone();
  await run(s, 0.35, (u) => actor.holder.position.lerpVectors(top, landing, ease(u)));
  actor.holder.rotation.set(0, 0, 0);
  actor.clip('Idle');
}
