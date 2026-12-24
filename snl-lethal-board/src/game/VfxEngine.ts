/**
 * GPU effects. Phase 1 covers the ambient set (lava abyss, brazier fire, embers, hero aura).
 * Kill-scene shaders plug into the same update loop.
 */
import * as THREE from 'three';
import type { ThemeDef } from './core/themes';

const NOISE = /* glsl */ `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float s = 0.0, a = 0.5; for(int i=0;i<5;i++){ s += a*noise(p); p *= 2.03; a *= 0.5; } return s; }
`;

/** Tone mapping and colour space so shaders match lit materials with or without post-processing. */
const OUTPUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

const VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vNormalV; varying vec3 vViewDir;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

export interface Aura { group: THREE.Group; setColor(color: number): void }

export class VfxEngine {
  private time = { value: 0 };
  private flames: THREE.Mesh[] = [];
  private embers: THREE.Points[] = [];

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

  update(t: number, camera: THREE.Camera) {
    this.time.value = t;
    // Flames turn around their vertical axis to face the viewer.
    for (const f of this.flames) {
      f.rotation.y = Math.atan2(camera.position.x - f.position.x, camera.position.z - f.position.z);
    }
  }

  /** Forget meshes whose board has been torn down. */
  release(root: THREE.Object3D) {
    const gone = new Set<THREE.Object3D>();
    root.traverse((o) => gone.add(o));
    this.flames = this.flames.filter((f) => !gone.has(f));
    this.embers = this.embers.filter((p) => !gone.has(p));
  }
}
