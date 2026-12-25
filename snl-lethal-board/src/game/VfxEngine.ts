/**
 * GPU effects: the ambient set (lava, brazier fire, embers, auras) and the one-shot combat set.
 * One-shot materials are pooled, so shaders compile once and nothing leaks between kills.
 */
import * as THREE from 'three';
import type { ThemeDef } from './core/themes';
import type { V3 } from './core/dicePhysics';
import { branchingBolt } from './vfx/lightning';
import { EFFECT_SHADERS, NOISE, OUTPUT, VERT, type EffectKind } from './vfx/shaders';

export interface Celebration { group: THREE.Group; update(dt: number): void; dispose(): void }

export interface Aura { group: THREE.Group; setColor(color: number): void }

interface Effect { age: number; life: number; tick(u: number, dt: number): void; end(): void }

const UP = new THREE.Vector3(0, 1, 0);
const additive: Record<EffectKind, boolean> = { lightning: true, plume: false, shock: true, fog: false, slash: true, beam: true };

export class VfxEngine {
  private time = { value: 0 };
  private flames: THREE.Mesh[] = [];
  private embers: THREE.Points[] = [];
  private effects: Effect[] = [];
  private decals: Array<{ mesh: THREE.Mesh; age: number }> = [];
  private pool = new Map<EffectKind, THREE.ShaderMaterial[]>();
  private materials: THREE.ShaderMaterial[] = [];
  private cameraPos = new THREE.Vector3();
  private crackTexture: THREE.CanvasTexture | null = null;
  private cages = new Set<() => void>();
  /** Holds every one-shot effect; add it to the scene once. */
  readonly layer = new THREE.Group();

  createLava(theme: ThemeDef) {
    const uniforms = {
      uTime: this.time,
      uDeep: { value: new THREE.Color(theme.abyssDeep) },
      uHot: { value: new THREE.Color(theme.abyssHot) },
      uFog: { value: new THREE.Color(theme.fog) },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uDeep, uHot, uFog; varying vec2 vUv;
        ${NOISE}
        void main(){
          vec2 p = vUv * 26.0;
          vec2 warp = vec2(fbm(p + uTime*0.06), fbm(p - uTime*0.05 + 7.3));
          float n = fbm(p + warp*2.4 + vec2(0.0, uTime*0.04));
          float seam = pow(1.0 - abs(n - 0.5)*2.0, 9.0);
          vec3 col = mix(uDeep, uHot*0.35, smoothstep(0.35, 0.75, n)) + uHot * seam * 2.4;
          float edge = smoothstep(0.12, 0.48, distance(vUv, vec2(0.5)));
          gl_FragColor = vec4(mix(col, uFog, edge), 1.0);
          ${OUTPUT}
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -9;
    return {
      mesh,
      applyTheme(t: ThemeDef) {
        uniforms.uDeep.value.setHex(t.abyssDeep);
        uniforms.uHot.value.setHex(t.abyssHot);
        uniforms.uFog.value.setHex(t.fog);
      },
    };
  }

  createFlame(color: number) {
    const uniforms = { uTime: this.time, uColor: { value: new THREE.Color(color) }, uSeed: { value: Math.random() * 10 } };
    const material = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform float uTime, uSeed; uniform vec3 uColor; varying vec2 vUv;
        ${NOISE}
        void main(){
          vec2 uv = vUv;
          float n = fbm(vec2(uv.x*3.0 + uSeed, uv.y*2.5 - uTime*2.2));
          float x = (uv.x - 0.5)*2.0 + (n - 0.5)*uv.y*1.1;
          float shape = 1.0 - smoothstep(0.0, (1.0 - uv.y)*0.75 + 0.05, abs(x));
          float a = shape * smoothstep(0.0, 0.12, uv.y) * smoothstep(0.12, 0.7, n + (1.0 - uv.y)*0.55);
          vec3 col = mix(uColor, vec3(1.0, 0.92, 0.7), smoothstep(0.55, 1.0, a*(1.0 - uv.y)));
          gl_FragColor = vec4(col * 2.6, a);
          ${OUTPUT}
        }`,
    });
    const geometry = new THREE.PlaneGeometry(0.75, 1.15);
    geometry.translate(0, 0.55, 0);
    const mesh = new THREE.Mesh(geometry, material);
    this.flames.push(mesh);
    return mesh;
  }

  /** Embers animate entirely in the vertex shader, so they cost no CPU per frame. */
  createEmbers(count: number, color: number) {
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions.set([(Math.random() - 0.5) * 34, Math.random() * 16, (Math.random() - 0.5) * 34], i * 3);
      seeds[i] = Math.random();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uColor: { value: new THREE.Color(color) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float seed; uniform float uTime; varying float vA;
        void main(){
          vec3 p = position;
          p.y = mod(p.y + uTime*(0.25 + seed*0.8), 16.0) - 6.0;
          p.x += sin(uTime*0.6 + seed*40.0)*0.5;
          p.z += cos(uTime*0.5 + seed*23.0)*0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (1.5 + seed*4.0) * (20.0 / -mv.z);
          vA = 0.4 + 0.6*abs(sin(uTime*(1.0+seed*3.0) + seed*12.0));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA;
          gl_FragColor = vec4(uColor * 2.2, a);
          ${OUTPUT}
        }`,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    this.embers.push(points);
    return points;
  }

  setEmberColor(color: number) {
    this.embers.forEach((p) => (p.material as THREE.ShaderMaterial).uniforms.uColor.value.setHex(color));
  }

  /** Fresnel energy column plus a pulsing ground sigil for the hero pedestal. */
  createAura(color: number): Aura {
    const uniforms = { uTime: this.time, uColor: { value: new THREE.Color(color) } };
    const shared = { uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: VERT };
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 2.8, 48, 1, true),
      new THREE.ShaderMaterial({
        ...shared,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform vec3 uColor; varying vec2 vUv; varying vec3 vNormalV; varying vec3 vViewDir;
          ${NOISE}
          void main(){
            float fres = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.0);
            float flow = fbm(vec2(vUv.x*24.0, vUv.y*4.0 - uTime*1.4));
            float a = (fres*0.45 + smoothstep(0.55, 0.85, flow)*0.45) * pow(1.0 - vUv.y, 1.6);
            gl_FragColor = vec4(uColor * 1.6, a);
            ${OUTPUT}
          }`,
      }),
    );
    column.position.y = 1.4;
    const sigil = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 2.3),
      new THREE.ShaderMaterial({
        ...shared,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
          void main(){
            vec2 p = vUv*2.0 - 1.0; float r = length(p); float ang = atan(p.y, p.x);
            float ring = smoothstep(0.02, 0.0, abs(r-0.92)) + smoothstep(0.015, 0.0, abs(r-0.7));
            float ticks = step(0.72, r) * step(r, 0.9) * step(0.82, sin(ang*18.0 + uTime*0.8));
            float star = smoothstep(0.02, 0.0, abs(r - (0.5 + 0.18*cos(ang*6.0 - uTime*0.6))));
            float a = (ring + ticks*0.8 + star*0.6) * (0.75 + 0.25*sin(uTime*2.0));
            gl_FragColor = vec4(uColor * 2.0, clamp(a, 0.0, 1.0));
            ${OUTPUT}
          }`,
      }),
    );
    sigil.rotation.x = -Math.PI / 2;
    sigil.position.y = 0.012;
    const group = new THREE.Group();
    group.add(column, sigil);
    return { group, setColor: (c) => uniforms.uColor.value.setHex(c) };
  }

  /** The winner's podium: a golden sky beam, confetti and rising sparks, looping until disposed. */
  createCelebration(color: number, pieces: number): Celebration {
    const group = new THREE.Group();
    const gold = 0xffd56a;
    const beamMaterial = new THREE.ShaderMaterial({
      // uLife stays at the half-way point, where the beam shader is at full strength.
      uniforms: { uTime: this.time, uLife: { value: 0.5 }, uSeed: { value: 3 }, uColor: { value: new THREE.Color(gold) } },
      vertexShader: VERT, fragmentShader: EFFECT_SHADERS.beam, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.3, 11, 40, 1, true), beamMaterial);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 11, 32, 1, true), beamMaterial);
    outer.position.y = inner.position.y = 5.5;
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(gold).multiplyScalar(2.4), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.22, 1.32, 64), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;

    const confettiGeometry = new THREE.PlaneGeometry(0.07, 0.12);
    const confettiMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const confetti = new THREE.InstancedMesh(confettiGeometry, confettiMaterial, pieces);
    confetti.frustumCulled = false;
    const palette = [new THREE.Color(gold).multiplyScalar(1.8), new THREE.Color(color).multiplyScalar(1.8), new THREE.Color(0xfff6e0)];
    const spawn = (y: number) => ({
      p: new THREE.Vector3((Math.random() - 0.5) * 5, y, (Math.random() - 0.5) * 3.5),
      fall: 0.5 + Math.random() * 0.8, sway: Math.random() * 6, spin: 2 + Math.random() * 6,
    });
    const parts = Array.from({ length: pieces }, (_, i) => {
      confetti.setColorAt(i, palette[i % palette.length]);
      return spawn(Math.random() * 6);
    });
    group.add(outer, inner, ring, confetti);

    const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const unit = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3();
    let age = 0, nextBurst = 0;
    return {
      group,
      update: (dt) => {
        age += dt;
        parts.forEach((part, i) => {
          part.p.y -= part.fall * dt;
          if (part.p.y < -0.4) Object.assign(part, spawn(5 + Math.random()));
          q.setFromEuler(e.set(age * part.spin, age * part.spin * 0.6, part.sway));
          at.copy(part.p).x += Math.sin(age * 1.6 + part.sway) * 0.18;
          matrix.compose(at, q, unit);
          confetti.setMatrixAt(i, matrix);
        });
        confetti.instanceMatrix.needsUpdate = true;
        ringMaterial.opacity = 0.65 + Math.sin(age * 3) * 0.35;
        nextBurst -= dt;
        if (nextBurst <= 0) {
          nextBurst = 0.7;
          at.set((Math.random() - 0.5) * 3, 1.4 + Math.random() * 1.8, (Math.random() - 0.5) * 1.5).add(group.position);
          this.burst(at, Math.random() < 0.5 ? gold : color, 34, 1.9, 2.5, 1.1, 0.05);
        }
      },
      dispose: () => {
        group.removeFromParent();
        [outer, inner, ring].forEach((m) => m.geometry.dispose());
        confettiGeometry.dispose();
        confetti.dispose();
        [beamMaterial, ringMaterial, confettiMaterial].forEach((m) => m.dispose());
      },
    };
  }

  // ---------- one-shot combat effects ----------

  private borrow(kind: EffectKind, color: number) {
    let material = this.pool.get(kind)?.pop();
    if (!material) {
      material = new THREE.ShaderMaterial({
        uniforms: { uTime: this.time, uLife: { value: 0 }, uSeed: { value: 0 }, uColor: { value: new THREE.Color() } },
        vertexShader: VERT, fragmentShader: EFFECT_SHADERS[kind], transparent: true, depthWrite: false,
        side: THREE.DoubleSide, blending: additive[kind] ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      this.materials.push(material);
    }
    material.uniforms.uLife.value = 0;
    material.uniforms.uSeed.value = Math.random() * 40;
    material.uniforms.uColor.value.setHex(color);
    return material;
  }

  private giveBack(kind: EffectKind, material: THREE.ShaderMaterial) {
    const list = this.pool.get(kind) ?? [];
    list.push(material);
    this.pool.set(kind, list);
  }

  private run(life: number, tick: Effect['tick'], end: Effect['end']) {
    tick(0, 0);
    this.effects.push({ age: 0, life, tick, end });
  }

  /** A single shader mesh that lives for `life` seconds. */
  private shaderMesh(kind: EffectKind, color: number, geometry: THREE.BufferGeometry, life: number, tick: (mesh: THREE.Mesh, u: number) => void) {
    const material = this.borrow(kind, color);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    this.layer.add(mesh);
    this.run(life, (u) => { material.uniforms.uLife.value = u; tick(mesh, u); }, () => {
      mesh.removeFromParent();
      geometry.dispose();
      this.giveBack(kind, material);
    });
    return mesh;
  }

  private billboard(kind: 'plume' | 'fog', color: number, at: THREE.Vector3, size: number, life: number, rise: number, grow = 1.6) {
    const origin = at.clone();
    this.shaderMesh(kind, color, new THREE.PlaneGeometry(1, 1), life, (mesh, u) => {
      mesh.position.copy(origin);
      mesh.position.y += u * rise;
      mesh.scale.setScalar(size * (0.45 + grow * Math.sqrt(u)));
      mesh.lookAt(this.cameraPos);
    });
  }

  /** Expanding Fresnel shell; `flat` squashes it into a ground ring or dome. */
  shockwave(at: THREE.Vector3, color: number, radius: number, life = 0.6, flat = 1) {
    const origin = at.clone();
    this.shaderMesh('shock', color, new THREE.SphereGeometry(1, 40, 24), life, (mesh, u) => {
      const r = 0.1 + radius * (1 - (1 - u) ** 3);
      mesh.position.copy(origin);
      mesh.scale.set(r, r * flat, r);
    });
  }

  fire(at: THREE.Vector3, color = 0xff6a1f) {
    for (let i = 0; i < 9; i++) {
      const p = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.1, 0.25 + Math.random() * 0.3, (Math.random() - 0.5) * 1.1));
      this.billboard('plume', color, p, 0.6 + Math.random() * 0.4, 0.8 + Math.random() * 0.6, 1.1);
    }
    this.shockwave(at, color, 2.1, 0.7, 0.6);
    this.burst(at, 0xffb050, 70, 3.6, 6, 1.1);
  }

  venom(at: THREE.Vector3, color = 0x35ff7a) {
    this.shockwave(at, color, 1.9, 0.65);
    for (let i = 0; i < 8; i++) {
      const p = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, Math.random() * 0.4, (Math.random() - 0.5) * 0.9));
      this.billboard('fog', color, p, 0.8, 1.3 + Math.random() * 0.8, 0.5);
    }
    this.burst(at, color, 60, 3.2, 9, 0.9); // splash droplets
  }

  fog(at: THREE.Vector3, color: number, puffs = 5, size = 0.9) {
    for (let i = 0; i < puffs; i++) {
      const p = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, Math.random() * 0.5, (Math.random() - 0.5) * 0.8));
      this.billboard('fog', color, p, size, 0.9 + Math.random() * 0.6, 0.4);
    }
  }

  /** CPU particles with gravity: sparks, droplets, dust, splinters. */
  burst(at: THREE.Vector3, color: number, count: number, speed: number, gravity: number, life: number, size = 0.07) {
    const positions = new Float32Array(count * 3);
    const velocity = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, lift = Math.random(), s = speed * (0.3 + Math.random() * 0.7);
      positions.set([at.x, at.y, at.z], i * 3);
      velocity.set([Math.cos(a) * s * (1 - lift * 0.6), lift * s * 1.2, Math.sin(a) * s * (1 - lift * 0.6)], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: new THREE.Color(color).multiplyScalar(2.5), size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    this.layer.add(points);
    this.run(life, (u, dt) => {
      for (let i = 0; i < count; i++) {
        velocity[i * 3 + 1] -= gravity * dt;
        for (let k = 0; k < 3; k++) positions[i * 3 + k] += velocity[i * 3 + k] * dt;
      }
      geometry.attributes.position.needsUpdate = true;
      material.opacity = 1 - u * u;
    }, () => { points.removeFromParent(); geometry.dispose(); material.dispose(); });
  }

  /** Camera-facing ribbons along a branching random walk, re-rolled several times a second. */
  lightning(from: THREE.Vector3, to: THREE.Vector3, color = 0xffe066, life = 0.45) {
    const a: V3 = [from.x, from.y, from.z], b: V3 = [to.x, to.y, to.z];
    const material = this.borrow('lightning', color);
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.frustumCulled = false;
    this.layer.add(mesh);
    let next = 0, age = 0;
    const side = new THREE.Vector3(), dir = new THREE.Vector3(), view = new THREE.Vector3(), point = new THREE.Vector3();
    const rebuild = () => {
      const position: number[] = [], uv: number[] = [], index: number[] = [];
      branchingBolt(a, b, Math.random).forEach((path, n) => {
        const width = n === 0 ? 0.34 : 0.16;
        const base = position.length / 3;
        for (let i = 0; i < path.length; i++) {
          const prev = path[Math.max(0, i - 1)], after = path[Math.min(path.length - 1, i + 1)];
          point.set(...path[i]);
          dir.set(after[0] - prev[0], after[1] - prev[1], after[2] - prev[2]);
          view.subVectors(this.cameraPos, point);
          side.crossVectors(dir, view).normalize().multiplyScalar(width * (n === 0 ? 1 : 1 - i / path.length) * 0.5);
          position.push(point.x - side.x, point.y - side.y, point.z - side.z, point.x + side.x, point.y + side.y, point.z + side.z);
          uv.push(0, i / path.length, 1, i / path.length);
          if (i) { const k = base + i * 2; index.push(k - 2, k - 1, k, k - 1, k + 1, k); }
        }
      });
      mesh.geometry.dispose();
      mesh.geometry = new THREE.BufferGeometry();
      mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      mesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      mesh.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(position.length).fill(0), 3));
      mesh.geometry.setIndex(index);
    };
    this.run(life, (u, dt) => {
      material.uniforms.uLife.value = u;
      age += dt;
      if (age >= next) { rebuild(); next = age + 0.06; }
    }, () => { mesh.removeFromParent(); mesh.geometry.dispose(); this.giveBack('lightning', material); });
    this.burst(to, color, 30, 3, 7, 0.6, 0.05);
  }

  /** Instanced ice shards with sharp specular glints. */
  frostShatter(at: THREE.Vector3, color = 0x7fe3ff, count = 56) {
    const geometry = new THREE.OctahedronGeometry(0.09);
    geometry.scale(0.55, 1.9, 0.55);
    const material = new THREE.MeshStandardMaterial({
      color: 0xdff6ff, emissive: color, emissiveIntensity: 0.7, metalness: 0.6, roughness: 0.06, transparent: true, flatShading: true,
    });
    const shards = new THREE.InstancedMesh(geometry, material, count);
    shards.frustumCulled = false;
    this.layer.add(shards);
    const parts = Array.from({ length: count }, () => {
      const a = Math.random() * Math.PI * 2;
      return {
        p: at.clone().add(new THREE.Vector3(0, Math.random() * 0.7, 0)),
        v: new THREE.Vector3(Math.cos(a) * (0.8 + Math.random() * 3), 1 + Math.random() * 3.6, Math.sin(a) * (0.8 + Math.random() * 3)),
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spin: 4 + Math.random() * 10,
        size: 0.5 + Math.random(),
      };
    });
    const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    let age = 0;
    this.run(1.6, (u, dt) => {
      age += dt;
      parts.forEach((part, i) => {
        part.v.y -= 9 * dt;
        part.p.addScaledVector(part.v, dt);
        if (part.p.y < 0.2) { part.p.y = 0.2; part.v.multiplyScalar(0.5); part.v.y *= -0.4; part.spin *= 0.7; }
        q.setFromAxisAngle(part.axis, age * part.spin);
        matrix.compose(part.p, q, s.setScalar(part.size));
        shards.setMatrixAt(i, matrix);
      });
      shards.instanceMatrix.needsUpdate = true;
      material.opacity = 1 - THREE.MathUtils.smoothstep(u, 0.65, 1);
    }, () => { shards.removeFromParent(); geometry.dispose(); material.dispose(); shards.dispose(); });
    this.shockwave(at, color, 1.7, 0.5);
  }

  /** A crescent blade trail, tilted by `roll`. */
  slash(at: THREE.Vector3, color: number, radius: number, roll: number, yaw: number, life = 0.55, width = 0.45) {
    const segments = 40;
    const position: number[] = [], uv: number[] = [], index: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const u = i / segments, a = -2.3 + u * 4.6;
      const inner = radius - width * Math.sin(u * Math.PI);
      position.push(Math.sin(a) * inner, 0, Math.cos(a) * inner, Math.sin(a) * radius, 0, Math.cos(a) * radius);
      uv.push(u, 0, u, 1);
      if (i) { const k = i * 2; index.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(position.length).fill(0), 3));
    geometry.setIndex(index);
    const origin = at.clone();
    this.shaderMesh('slash', color, geometry, life, (mesh, u) => {
      mesh.position.copy(origin);
      mesh.rotation.set(0, yaw + u * 0.9, roll, 'YXZ');
      mesh.scale.setScalar(1 + u * 0.25);
    });
  }

  /** Levitation column, wind streaks and a climbing spiral of rune motes. */
  ascend(at: THREE.Vector3, color: number) {
    const origin = at.clone();
    this.shaderMesh('beam', color, new THREE.CylinderGeometry(0.42, 0.55, 4, 32, 1, true), 1.5, (mesh) => {
      mesh.position.copy(origin);
      mesh.position.y += 2;
    });
    this.shockwave(at, color, 1.1, 0.6, 0.15);
    this.burst(at, color, 45, 2.2, -2.5, 1.3, 0.06);
  }

  /** A small glowing mote trail, called each frame by moving actors. */
  trail(at: THREE.Vector3, color: number) {
    this.burst(at, color, 3, 0.6, 1, 0.45, 0.06);
  }

  /** Motes spiralling inward, for the Elder snake's pull. */
  vortex(center: THREE.Vector3, color: number, life: number) {
    const count = 140;
    const positions = new Float32Array(count * 3);
    const seeds = Array.from({ length: count }, () => [Math.random() * Math.PI * 2, 0.6 + Math.random() * 1.8, (Math.random() - 0.5) * 1.4, Math.random()]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: new THREE.Color(color).multiplyScalar(2.5), size: 0.09, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    this.layer.add(points);
    const origin = center.clone();
    let age = 0;
    this.run(life, (u, dt) => {
      age += dt;
      seeds.forEach(([angle, radius, height, phase], i) => {
        const k = (age * 0.9 + phase) % 1; // 0 far out, 1 swallowed
        const r = radius * (1 - k), a = angle + k * 7;
        positions.set([origin.x + Math.cos(a) * r, origin.y + height * (1 - k), origin.z + Math.sin(a) * r], i * 3);
      });
      geometry.attributes.position.needsUpdate = true;
      material.opacity = Math.min(1, u * 4) * (1 - u * u);
    }, () => { points.removeFromParent(); geometry.dispose(); material.dispose(); });
  }

  /** A ring of growing ice spikes. The caller animates it and removes it on the shatter. */
  iceCage(at: THREE.Vector3) {
    const geometry = new THREE.ConeGeometry(0.13, 1.1, 5);
    geometry.translate(0, 0.55, 0);
    const material = new THREE.MeshStandardMaterial({
      color: 0xcdefff, emissive: 0x3aa8ff, emissiveIntensity: 0.6, metalness: 0.5, roughness: 0.08,
      transparent: true, opacity: 0.85, flatShading: true,
    });
    const group = new THREE.Group();
    group.position.copy(at);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const spike = new THREE.Mesh(geometry, material);
      spike.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
      spike.rotation.set(-Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3); // lean inward
      spike.userData.height = 0.7 + Math.random() * 0.6;
      group.add(spike);
    }
    this.layer.add(group);
    let gone = false;
    const remove = () => {
      if (gone) return;
      gone = true;
      this.cages.delete(remove);
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
    };
    this.cages.add(remove);
    const grow = (u: number) => group.children.forEach((c) => c.scale.set(u, u * c.userData.height, u));
    grow(0.01);
    return { grow, remove };
  }

  private cracks() {
    if (this.crackTexture) return this.crackTexture;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const glow = ctx.createRadialGradient(128, 128, 0, 128, 128, 120);
    glow.addColorStop(0, 'rgba(255,255,255,0.75)');
    glow.addColorStop(0.35, 'rgba(255,255,255,0.18)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      let a = (i / 11) * Math.PI * 2 + Math.random() * 0.4, x = 128, y = 128;
      for (let s = 0; s < 6; s++) {
        ctx.lineWidth = 6 - s;
        ctx.beginPath();
        ctx.moveTo(x, y);
        a += (Math.random() - 0.5) * 0.9;
        x += Math.cos(a) * (12 + Math.random() * 10);
        y += Math.sin(a) * (12 + Math.random() * 10);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
    }
    this.crackTexture = new THREE.CanvasTexture(canvas);
    return this.crackTexture;
  }

  /** Scorched, cracked ground that glows hot and then lingers faintly. */
  crater(at: THREE.Vector3, color: number, size = 1.6) {
    const map = this.cracks();
    const material = new THREE.MeshBasicMaterial({
      map, color: new THREE.Color(color), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
    mesh.position.set(at.x, at.y + 0.022, at.z);
    mesh.rotation.set(-Math.PI / 2, 0, Math.random() * 6);
    mesh.userData.color = new THREE.Color(color);
    this.layer.add(mesh);
    this.decals.push({ mesh, age: 0 });
    if (this.decals.length > 8) this.removeDecal(0);
  }

  private removeDecal(i: number) {
    const [{ mesh }] = this.decals.splice(i, 1);
    mesh.removeFromParent();
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }

  /** `dt` is game time, so hitstop and pause freeze every effect. */
  update(t: number, camera: THREE.Camera, dt: number) {
    this.time.value = t;
    this.cameraPos.copy(camera.position);
    // Flames turn around their vertical axis to face the viewer.
    for (const f of this.flames) {
      f.rotation.y = Math.atan2(camera.position.x - f.position.x, camera.position.z - f.position.z);
    }
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.age += dt;
      const u = Math.min(1, e.age / e.life);
      e.tick(u, dt);
      if (u >= 1) { e.end(); this.effects.splice(i, 1); }
    }
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.age += dt;
      const material = d.mesh.material as THREE.MeshBasicMaterial;
      const heat = Math.max(0, 1 - d.age / 2.5);
      material.color.copy(d.mesh.userData.color).multiplyScalar(0.25 + heat * 2.6);
      material.opacity = Math.max(0, 1 - Math.max(0, d.age - 14) / 10);
      if (material.opacity === 0) this.removeDecal(i);
    }
  }

  /** Ends transient effects now (skip), leaving craters in place. */
  flush() {
    this.effects.forEach((e) => e.end());
    this.effects = [];
    this.cages.forEach((remove) => remove());
  }

  clearDecals() {
    while (this.decals.length) this.removeDecal(0);
  }

  /** Forget meshes whose board has been torn down. */
  release(root: THREE.Object3D) {
    const gone = new Set<THREE.Object3D>();
    root.traverse((o) => gone.add(o));
    this.flames = this.flames.filter((f) => !gone.has(f));
    this.embers = this.embers.filter((p) => !gone.has(p));
  }

  dispose() {
    this.flush();
    this.clearDecals();
    this.materials.forEach((m) => m.dispose());
    this.materials = [];
    this.pool.clear();
    this.crackTexture?.dispose();
    this.layer.removeFromParent();
  }
}
