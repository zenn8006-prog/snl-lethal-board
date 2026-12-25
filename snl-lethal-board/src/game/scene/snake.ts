/** Procedural articulated serpent: tapered scaled body, hood, sculpted head, fangs, forked tongue. */
import * as THREE from 'three';
import type { ModelInstance, SnakeClip } from '../AssetManager';
import { disposeTree } from './dispose';
import type { PbrMaps } from './textures';

export type SnakeKind = 'cobra' | 'viper' | 'python' | 'elder';

/** Scripted overrides used by kill scenes. All zero means the idle animation. */
export interface SerpentPose {
  lunge: number; // 0..1, how far the neck is pulled to `target`
  target: THREE.Vector3;
  coil: number; // 0..1, how tightly the front half wraps `coilCenter`
  coilCenter: THREE.Vector3;
  coilRadius: number;
  jaw: number; // 0..1 extra gape
  headScale: number;
  glow: number;
  hood: number;
}

const restingPose = (): SerpentPose => ({
  lunge: 0, target: new THREE.Vector3(), coil: 0, coilCenter: new THREE.Vector3(), coilRadius: 0.42,
  jaw: 0, headScale: 1, glow: 0, hood: 0,
});
export interface SerpentOptions {
  points: THREE.Vector3[]; // head first, tail last
  radius: number;
  kind: SnakeKind;
  color: number;
  eye: number;
  scales: PbrMaps;
  phase: number;
  wave: number;
}

const SEG = 110;
const RAD = 16;
const UP = new THREE.Vector3(0, 1, 0);

export class Serpent {
  readonly group = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private tongue = new THREE.Group();
  private bodyMat: THREE.MeshStandardMaterial;
  private skin!: THREE.MeshStandardMaterial;
  pose = restingPose();
  private external: ModelInstance | null = null;
  private drips: THREE.Mesh[] = [];
  private eyeMat: THREE.MeshStandardMaterial;
  private geometry = new THREE.BufferGeometry();
  private base: THREE.Vector3[];
  private spine: THREE.Vector3[];
  private tmp = { t: new THREE.Vector3(), side: new THREE.Vector3(), up: new THREE.Vector3(), look: new THREE.Vector3() };

  constructor(private opts: SerpentOptions) {
    this.base = new THREE.CatmullRomCurve3(opts.points).getSpacedPoints(SEG);
    this.spine = this.base.map((p) => p.clone());

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: opts.color, map: opts.scales.map, normalMap: opts.scales.normalMap,
      roughnessMap: opts.scales.roughnessMap, metalness: 0.25, vertexColors: true,
      normalScale: new THREE.Vector2(1.1, 1.1),
      emissive: opts.eye, emissiveMap: opts.scales.map, emissiveIntensity: 0,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: opts.eye, emissiveIntensity: 3, roughness: 0.15 });

    this.buildBody();
    this.buildHead();
    this.update(0, null);
  }

  private radiusAt(s: number) {
    const neck = 0.72 + 0.28 * THREE.MathUtils.smoothstep(s, 0.05, 0.3);
    const taper = 1 - THREE.MathUtils.smoothstep(s, 0.5, 1) * 0.92;
    return this.opts.radius * neck * taper;
  }

  private hoodAt(s: number) {
    if (this.opts.kind !== 'cobra') return 1;
    return 1 + (1.9 + this.pose.hood) * Math.exp(-(((s - 0.085) / 0.055) ** 2));
  }

  private buildBody() {
    const count = (SEG + 1) * (RAD + 1);
    const uv = new Float32Array(count * 2);
    const color = new Float32Array(count * 3);
    const index: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      for (let j = 0; j <= RAD; j++) {
        const k = i * (RAD + 1) + j;
        const s = i / SEG, a = (j / RAD) * Math.PI * 2;
        uv.set([s * 14, (j / RAD) * 2], k * 2);
        const top = Math.sin(a);
        const diamond = top > 0.45 && Math.abs(Math.sin(s * 52 + Math.cos(a) * 3)) > 0.72;
        const belly = top < -0.55;
        const stripe = belly && i % 4 === 0;
        const c = belly ? (stripe ? [1.3, 1.1, 0.7] : [2.2, 1.9, 1.2]) : diamond ? [0.3, 0.25, 0.25] : [1, 1, 1];
        color.set(c, k * 3);
        if (i < SEG && j < RAD) {
          const n = k + RAD + 1;
          index.push(k, k + 1, n, k + 1, n + 1, n);
        }
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    this.geometry.setIndex(index);
    const mesh = new THREE.Mesh(this.geometry, this.bodyMat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false; // vertices move every frame
    this.group.add(mesh);
  }

  private buildHead() {
    const r = this.opts.radius;
    const skin = (this.skin = this.bodyMat.clone());
    skin.vertexColors = false;
    const ivory = new THREE.MeshStandardMaterial({ color: 0xf2e6c8, roughness: 0.25, metalness: 0.1 });
    const mouth = new THREE.MeshStandardMaterial({ color: 0x5a0d14, roughness: 0.45, emissive: 0x220004 });
    const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const venom = new THREE.MeshStandardMaterial({ color: 0x0c2a12, emissive: 0x35ff7a, emissiveIntensity: 1.8, roughness: 0.15 });
    const bead = new THREE.SphereGeometry(r * 0.09, 8, 8);

    /** A sphere pulled into a wedge: wide at the jaw hinge, narrow at the snout. */
    const wedge = (lift: number, depth: number) => {
      const g = new THREE.SphereGeometry(1, 28, 18);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const w = 1.3 - (z + 1) * 0.34;
        p.setXYZ(i, x * w * r * 1.35, (y > 0 ? y * lift : y * depth) * r, (z * 1.9 + 1.1) * r);
      }
      g.computeVertexNormals();
      return g;
    };
    const skull = new THREE.Mesh(wedge(0.85, 0.2), skin);
    skull.castShadow = true;
    this.head.add(skull);

    const lower = new THREE.Mesh(wedge(0.12, 0.5), skin);
    lower.scale.set(0.9, 1, 0.92);
    const lining = new THREE.Mesh(wedge(0.14, 0.05), mouth);
    lining.scale.set(0.8, 1, 0.84);
    this.jaw.add(lower, lining);
    this.jaw.position.y = -r * 0.18;
    this.head.add(this.jaw);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(r * 0.24, 16, 12), this.eyeMat);
      eye.position.set(s * r * 0.78, r * 0.38, r * 1.55);
      const slit = new THREE.Mesh(new THREE.SphereGeometry(r * 0.24, 10, 10), black);
      slit.scale.set(0.18, 0.95, 0.5);
      slit.position.set(s * r * 0.9, r * 0.39, r * 1.68);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.13, r * 0.55, 4, 8), skin);
      brow.position.set(s * r * 0.74, r * 0.62, r * 1.52);
      brow.rotation.set(Math.PI / 2 + 0.18, 0, s * 0.3);
      const fangCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -r * 0.55, r * 0.22), new THREE.Vector3(0, -r * 0.85, -r * 0.08));
      const fang = new THREE.Mesh(new THREE.TubeGeometry(fangCurve, 10, r * 0.09, 7), ivory);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(r * 0.09, r * 0.3, 7), ivory);
      tip.position.set(0, -r * 0.97, -r * 0.14);
      tip.rotation.x = Math.PI + 0.45;
      const tooth = new THREE.Group();
      tooth.add(fang, tip);
      tooth.position.set(s * r * 0.42, -r * 0.08, r * 2.45);
      const prong = new THREE.Mesh(new THREE.ConeGeometry(r * 0.05, r * 0.7, 6), mouth);
      prong.rotation.set(Math.PI / 2, 0, -s * 0.35);
      prong.position.set(s * r * 0.12, 0, r * 1.05);
      const drip = new THREE.Mesh(bead, venom);
      drip.position.set(s * r * 0.42, -r * 1.12, r * 2.3);
      this.drips.push(drip);
      this.head.add(eye, slit, brow, tooth, drip);
      this.tongue.add(prong);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.06, r * 0.07, r * 1.0, 6), mouth);
    stem.rotation.x = Math.PI / 2;
    stem.position.z = r * 0.3;
    this.tongue.add(stem);
    this.tongue.position.set(0, -r * 0.14, r * 2.3);
    this.head.add(this.tongue);
    this.group.add(this.head);
  }

  /** A point on the living spine: u = 0 at the head, 1 at the tail. */
  sample(u: number, out: THREE.Vector3) {
    const f = THREE.MathUtils.clamp(u, 0, 1) * SEG;
    const i = Math.min(SEG - 1, Math.floor(f));
    return out.lerpVectors(this.spine[i], this.spine[i + 1], f - i);
  }

  resetPose() {
    this.pose = restingPose();
    this.play('Idle_Coil');
  }

  /**
   * Swaps the procedural head and neck for an external animated model. The body stays, because
   * its path is what shows which tile the snake leads to.
   */
  useModel(model: ModelInstance) {
    this.external = model;
    this.head.visible = false;
    this.geometry.setDrawRange(Math.round(SEG * 0.17) * RAD * 6, Infinity);
    this.group.add(model.scene);
    model.animator.play('Idle_Coil');
  }

  play(clip: SnakeClip) { this.external?.animator.play(clip); }

  animate(dt: number) { this.external?.animator.update(dt); }

  /** The model sits just behind the head tile and follows scripted lunges and coils. */
  private placeModel() {
    const { scene } = this.external!;
    const p = this.pose, head = this.base[0], neck = this.base[Math.round(SEG * 0.08)];
    scene.position.set(neck.x, 0.16, neck.z);
    const victim = this.tmp.look.set(head.x, 0.16, head.z);
    if (p.lunge > 0) scene.position.lerp(this.tmp.up.set(p.target.x, scene.position.y, p.target.z), p.lunge * 0.55);
    if (p.coil > 0) {
      scene.position.lerp(p.coilCenter, p.coil);
      victim.copy(p.coilCenter);
    }
    const dx = victim.x - scene.position.x, dz = victim.z - scene.position.z;
    if (dx * dx + dz * dz > 0.01) scene.rotation.y = Math.atan2(dx, dz); // models face +Z
    scene.scale.setScalar(p.headScale);
  }

  /** Where the mouth currently is, in world space. */
  mouth(out: THREE.Vector3) {
    if (this.external) {
      out.copy(this.external.scene.position);
      out.y += this.external.height * 0.7 * this.pose.headScale;
      return out;
    }
    return this.head.localToWorld(out.set(0, 0, this.opts.radius * 1.8));
  }

  setColors(color: number, eye: number) {
    // Only our own materials: an external model keeps the colours it was authored with.
    this.bodyMat.color.setHex(color);
    this.skin.color.setHex(color);
    this.eyeMat.emissive.setHex(eye);
    this.bodyMat.emissive.setHex(eye);
    this.skin.emissive.setHex(eye);
  }

  update(t: number, lookAt: THREE.Vector3 | null) {
    const { phase, wave } = this.opts;
    const { t: tan, side, up, look } = this.tmp;

    // Travelling sine wave across the spine.
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG;
      tan.subVectors(this.base[Math.min(SEG, i + 1)], this.base[Math.max(0, i - 1)]).normalize();
      side.crossVectors(UP, tan).normalize();
      const amp = wave * Math.sin(Math.min(1, s * 1.4) * Math.PI * 0.85);
      this.spine[i].copy(this.base[i]).addScaledVector(side, Math.sin(s * 13 - t * 1.7 + phase) * amp);
      this.spine[i].y += Math.sin(t * 1.3 + phase) * wave * 0.5 * Math.max(0, 1 - s * 4);
    }

    this.applyPose(t);

    const pos = this.geometry.attributes.position as THREE.BufferAttribute;
    const nor = this.geometry.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG;
      tan.subVectors(this.spine[Math.min(SEG, i + 1)], this.spine[Math.max(0, i - 1)]).normalize();
      side.crossVectors(Math.abs(tan.y) > 0.97 ? this.tmp.look.set(0, 0, 1) : UP, tan).normalize();
      up.crossVectors(tan, side);
      const b = this.radiusAt(s);
      const a = b * this.hoodAt(s);
      const depth = this.hoodAt(s) > 1.3 ? b * 0.75 : b * 0.9;
      const c = this.spine[i];
      for (let j = 0; j <= RAD; j++) {
        const ang = (j / RAD) * Math.PI * 2;
        const cx = Math.cos(ang), cy = Math.sin(ang);
        const k = i * (RAD + 1) + j;
        pos.setXYZ(k,
          c.x + side.x * cx * a + up.x * cy * depth,
          c.y + side.y * cx * a + up.y * cy * depth,
          c.z + side.z * cx * a + up.z * cy * depth);
        const nx = side.x * cx / a + up.x * cy / depth;
        const ny = side.y * cx / a + up.y * cy / depth;
        const nz = side.z * cx / a + up.z * cy / depth;
        const len = Math.hypot(nx, ny, nz) || 1;
        nor.setXYZ(k, nx / len, ny / len, nz / len);
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;

    // Head follows the neck, turning part-way toward whatever it is watching.
    this.head.position.copy(this.spine[0]);
    tan.subVectors(this.spine[0], this.spine[5]).normalize();
    const p = this.pose;
    const striking = Math.max(p.lunge, p.coil);
    if (striking > 0.05) {
      // Face the victim while a scene is driving the body.
      look.subVectors(p.coil > p.lunge ? p.coilCenter : p.target, this.spine[0]);
      if (look.lengthSq() > 0.04) tan.lerp(look.normalize(), striking).normalize();
    } else if (lookAt) {
      look.subVectors(lookAt, this.spine[0]).normalize();
      tan.lerp(look, 0.4).normalize();
    }
    const tilt = 0.35 + striking * 0.55;
    tan.y = THREE.MathUtils.clamp(tan.y, -tilt, tilt);
    this.head.scale.setScalar(p.headScale);
    this.head.lookAt(look.copy(this.spine[0]).add(tan));
    const hiss = Math.max(0, Math.sin(t * 0.7 + phase) - 0.75) * 4;
    this.jaw.rotation.x = 0.16 + Math.max(hiss * 0.55, p.jaw * 1.25, p.lunge * 0.7) + Math.sin(t * 2 + phase) * 0.03;
    const flick = Math.max(0, Math.sin(t * 3.1 + phase * 2));
    this.tongue.scale.z = flick > 0.2 ? 0.4 + flick * Math.abs(Math.sin(t * 24)) : 0.01;
    // Blink by dimming the glow briefly.
    this.eyeMat.emissiveIntensity = Math.sin(t * 0.9 + phase * 3) > 0.992 && !p.glow ? 0.1 : 3 + p.glow * 4;
    this.bodyMat.emissiveIntensity = this.skin.emissiveIntensity = p.glow * 0.9;
    // Venom beads at each fang tip, swells, then drops.
    this.drips.forEach((drip, i) => {
      const u = (t * 0.55 + phase + i * 0.43) % 1;
      const r = this.opts.radius;
      drip.position.y = -r * (1.12 + Math.max(0, u - 0.6) ** 2 * 14);
      drip.scale.setScalar(u < 0.6 ? 0.25 + u * 1.25 : 1 - (u - 0.6) * 1.2);
    });
    if (this.external) this.placeModel();
  }

  /** Bends the idle spine toward the scripted coil and lunge. */
  private applyPose(t: number) {
    const p = this.pose;
    if (p.coil > 0.001) {
      const length = 72;
      for (let i = 0; i < length; i++) {
        const h = i / length;
        const a = h * Math.PI * 5 + this.opts.phase + t * 1.5;
        this.tmp.look.set(
          p.coilCenter.x + Math.cos(a) * p.coilRadius,
          p.coilCenter.y + 1.05 - h * 0.95,
          p.coilCenter.z + Math.sin(a) * p.coilRadius);
        this.spine[i].lerp(this.tmp.look, p.coil * (1 - THREE.MathUtils.smoothstep(h, 0.8, 1)));
      }
    }
    if (p.lunge > 0.001) {
      const neck = 36;
      const delta = this.tmp.look.subVectors(p.target, this.spine[0]);
      for (let i = 0; i < neck; i++) this.spine[i].addScaledVector(delta, p.lunge * (1 - i / neck) ** 2);
    }
  }

  dispose() {
    // The external model shares GPU data with the AssetManager cache, so detach it first.
    this.external?.animator.dispose();
    this.external?.scene.removeFromParent();
    this.external = null;
    disposeTree(this.group);
    this.bodyMat.dispose();
    this.eyeMat.dispose();
  }
}
