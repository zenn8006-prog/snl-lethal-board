/** The one live 3D scene behind every menu. React only calls sync() with the latest state. */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { PostFx } from './PostFx';
import { AssetManager, type ModelInstance } from './AssetManager';
import { CameraDirector, PEDESTAL, type View } from './CameraDirector';
import { VfxEngine, type Aura, type Celebration } from './VfxEngine';
import { layoutFor, snakeTier, tilePosition, type BoardLayout } from './core/board';
import { HEROES } from './core/heroes';
import { QUALITY } from './core/quality';
import { THEMES, type ThemeDef } from './core/themes';
import type { GameState, HeroId, Quality, ThemeId } from './core/types';
import { disposeTree } from './scene/dispose';
import { buildHero, type HeroRig } from './scene/hero';
import { MatchStage } from './scene/stage';
import { Serpent, type SnakeKind } from './scene/snake';
import { buildTemple, TILE_TOP } from './scene/temple';
import { disposeMaps, makeScales, makeStone } from './scene/textures';

export class SceneManager {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  private director: CameraDirector;
  private vfx = new VfxEngine();
  private assets = new AssetManager();
  private stone = makeStone();
  private scales = makeScales();
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private post = new PostFx();
  private duelLight = new THREE.PointLight(0xffffff, 0, 7, 1.4); // always present, so no shader recompiles
  private freeze = 0;
  private slow = 0;
  private environment: THREE.WebGLRenderTarget;
  private key = new THREE.DirectionalLight(0xffffff, 2.6);
  private rim = new THREE.DirectionalLight(0xffffff, 1.6);
  private fill = new THREE.HemisphereLight(0x8890b0, 0x1a0c08, 0.55);
  private lava: ReturnType<VfxEngine['createLava']>;
  private embers: THREE.Points;
  private temple!: ReturnType<typeof buildTemple>;
  private serpents: Serpent[] = [];
  private serpentByHead = new Map<number, Serpent>();
  private stage: MatchStage | null = null;
  private stageId: number | null = null;
  private timeScale = 1;
  private paused = false;
  private time = 0;
  private tick = 0;
  private layout!: BoardLayout;
  private pedestal = new THREE.Group();
  private turntable = new THREE.Group();
  private aura: Aura;
  private heroId: HeroId | null = null;
  private heroRig: HeroRig | null = null;
  private heroModel: ModelInstance | null = null;
  private celebration: Celebration | null = null;
  private themeId: ThemeId;
  private quality: Quality | null = null;
  private clock = new THREE.Clock();
  private observer: ResizeObserver;
  private size = { w: 1, h: 1 };
  private look = new THREE.Vector3();
  private heroLook = new THREE.Vector3();
  private pointer = new THREE.Vector2();
  private abort = new AbortController();
  private first = true;
  private disposed = false;

  constructor(private container: HTMLElement, state: GameState) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.director = new CameraDirector(this.camera, this.renderer.domElement);

    this.themeId = state.config.theme;
    const theme = THEMES[this.themeId];
    this.environment = this.makeEnvironment();
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.55;
    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.FogExp2(0x000000, 0.018);

    this.key.position.set(7, 14, 9);
    this.key.castShadow = true;
    const cam = this.key.shadow.camera;
    cam.left = cam.bottom = -16;
    cam.right = cam.top = 16;
    cam.far = 45;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.03;
    this.rim.position.set(-9, 6, -11);
    this.scene.add(this.key, this.rim, this.fill);

    this.lava = this.vfx.createLava(theme);
    this.embers = this.vfx.createEmbers(900, theme.abyssHot);
    this.scene.add(this.lava.mesh, this.embers, this.vfx.layer, this.duelLight);
    this.aura = this.vfx.createAura(HEROES[state.players[0].heroId].color);
    this.buildPedestal(theme);
    this.buildBoard(layoutFor(state.config.mode), theme);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Threshold near 1 means only HDR sources bloom: lava, fire, runes, eyes, blades.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.65, 0.5, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.post.pass);
    this.composer.addPass(new OutputPass());

    window.addEventListener('pointermove', (e) => {
      this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
    }, { signal: this.abort.signal });

    this.applyTheme(theme);
    this.sync(state);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** A small studio of glowing panels, prefiltered into reflections for the metals. */
  private makeEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new THREE.Scene();
    room.background = new THREE.Color(0x0b0a10);
    const panel = (color: number, power: number, x: number, y: number, z: number, w: number, h: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      (m.material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(power);
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    panel(0xffd9ae, 5, 5, 6, 4, 5, 3);
    panel(0x6c8cff, 3, -7, 2, -3, 2, 7);
    panel(0xff6a2a, 2, 0, -5, 0, 10, 10);
    panel(0xffffff, 1.2, 0, 8, -2, 8, 2);
    const target = pmrem.fromScene(room, 0.04);
    pmrem.dispose();
    disposeTree(room);
    return target;
  }

  private buildPedestal(theme: ThemeDef) {
    const stone = new THREE.MeshStandardMaterial({
      color: theme.stone, map: this.stone.map, normalMap: this.stone.normalMap, roughnessMap: this.stone.roughnessMap, metalness: 0.3,
    });
    const gold = new THREE.MeshStandardMaterial({ color: 0xb8862f, metalness: 1, roughness: 0.3 });
    const tier = (top: number, bottom: number, h: number, y: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, h, 48), m);
      mesh.position.y = y;
      mesh.castShadow = mesh.receiveShadow = true;
      this.pedestal.add(mesh);
    };
    tier(1.25, 1.35, 0.24, -0.12, stone);
    tier(1.38, 1.38, 0.07, -0.275, gold);
    tier(1.45, 1.1, 0.55, -0.585, stone);
    tier(0.95, 0.15, 2.2, -1.96, stone);
    this.pedestal.userData.stone = stone;
    this.pedestal.position.set(PEDESTAL.x, 0.15, PEDESTAL.z);
    const spot = new THREE.PointLight(0xfff1dc, 14, 9, 1.6);
    spot.position.set(1.6, 2.8, 2);
    const back = new THREE.PointLight(0xffffff, 16, 8, 1.6);
    back.position.set(-1.4, 1.8, -1.6);
    // Lights stay in the scene while the pedestal is hidden: changing the light count recompiles shaders.
    spot.position.add(this.pedestal.position);
    back.position.add(this.pedestal.position);
    this.pedestal.userData.back = back;
    this.pedestal.add(this.turntable, this.aura.group);
    this.scene.add(this.pedestal, spot, back);
  }

  private buildBoard(layout: BoardLayout, theme: ThemeDef) {
    this.clearStage();
    this.temple?.dispose();
    this.serpents.forEach((s) => s.dispose());
    this.layout = layout;
    this.temple = buildTemple(layout, theme, this.stone, this.vfx);
    this.scene.add(this.temple.group);

    const make = (points: THREE.Vector3[], i: number, radius: number, wave: number, kind: SnakeKind = i % 2 ? 'viper' : 'cobra') =>
      new Serpent({ points, radius, wave, kind, color: theme.snake, eye: theme.snakeEye, scales: this.scales, phase: i * 2.1 });

    // Board snakes run from their head tile (raised) down to their tail tile.
    this.serpentByHead.clear();
    this.serpents = layout.snakes.map((jump, i) => {
      const a = tilePosition(jump.from, layout), b = tilePosition(jump.to, layout);
      const head = new THREE.Vector3(a.x, 1.15, a.z), tail = new THREE.Vector3(b.x, TILE_TOP + 0.06, b.z);
      const side = tail.clone().sub(head).setY(0).normalize().cross(new THREE.Vector3(0, 1, 0));
      const at = (u: number, sway: number, y: number) => head.clone().lerp(tail, u).addScaledVector(side, sway).setY(y);
      // Short snakes get a narrower wiggle so they don't knot up.
      const k = Math.min(1, head.distanceTo(tail) / 6);
      // Body shape shows which kill to expect: hooded cobra, heavy boa, or a huge Elder.
      const tier = snakeTier(jump, layout);
      const [kind, radius]: ['elder' | 'python' | 'cobra', number] = tier === 'elder' ? ['elder', 0.17] : tier === 'coil' ? ['python', 0.15] : ['cobra', 0.12];
      const serpent = make([head, at(0.1, 0.2 * k, 0.75), at(0.24, 0.6 * k, 0.32), at(0.45, -0.6 * k, 0.32), at(0.66, 0.5 * k, 0.28), at(0.85, -0.25 * k, 0.24), tail], i, radius, 0.06, kind);
      this.serpentByHead.set(jump.from, serpent);
      void this.assets.snake(`snake_${kind}`).then((model) => {
        if (!model) return;
        // The board may have been rebuilt while the file loaded.
        if (this.disposed || this.serpentByHead.get(jump.from) !== serpent) model.animator.dispose();
        else serpent.useModel(model);
      });
      return serpent;
    });

    // Two great serpents coiled around the rear pillars.
    for (const s of [-1, 1]) {
      const cx = s * (layout.cols / 2 + 2.2), cz = -(layout.rows / 2 + 1.4);
      const points = Array.from({ length: 26 }, (_, i) => {
        const u = i / 25, a = u * Math.PI * 5 * s + 1.2;
        const r = i < 2 ? 1.3 - i * 0.2 : 0.84;
        return new THREE.Vector3(cx + Math.cos(a) * r, 3.9 - u * 4.6 + (i === 0 ? 0.5 : 0), cz + Math.sin(a) * r);
      });
      this.serpents.push(make(points, s + 1, 0.27, 0.03));
    }
    this.serpents.forEach((s) => this.scene.add(s.group));
  }

  private applyTheme(theme: ThemeDef) {
    (this.scene.background as THREE.Color).setHex(theme.fog);
    (this.scene.fog as THREE.FogExp2).color.setHex(theme.fog);
    this.key.color.setHex(theme.key);
    this.rim.color.setHex(theme.rim);
    this.lava.applyTheme(theme);
    this.temple.applyTheme(theme);
    this.vfx.setEmberColor(theme.abyssHot);
    this.serpents.forEach((s) => s.setColors(theme.snake, theme.snakeEye));
    (this.pedestal.userData.stone as THREE.MeshStandardMaterial).color.setHex(theme.stone);
  }

  private applyQuality(quality: Quality) {
    const q = QUALITY[quality];
    this.quality = quality;
    this.bloom.enabled = q.bloom;
    // Anti-aliasing lives on the composer's buffers; reallocate them when it changes.
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      target.samples = quality === 'balanced' ? 0 : 4;
      target.dispose();
    }
    this.embers.geometry.setDrawRange(0, q.embers);
    this.key.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    this.key.shadow.map?.dispose();
    this.key.shadow.map = null;
    this.resize();
  }

  private setHero(id: HeroId) {
    if (id === this.heroId) return;
    this.heroId = id;
    this.clearHero();
    this.heroRig = buildHero(id, this.stone);
    this.turntable.add(this.heroRig.group);
    this.turntable.rotation.y = -0.6;
    this.aura.setColor(HEROES[id].color);
    (this.pedestal.userData.back as THREE.PointLight).color.setHex(HEROES[id].color);

    // If an external model exists, swap it in once loaded (unless the pick has changed).
    void this.assets.hero(id).then((model) => {
      if (!model) return;
      if (this.disposed || this.heroId !== id) { model.animator.dispose(); return; }
      this.clearHero();
      this.heroModel = model;
      this.turntable.add(model.scene);
      model.animator.play(this.celebration ? 'Victory' : 'Idle');
    });
  }

  private clearHero() {
    this.heroRig?.dispose();
    this.heroRig = null;
    if (this.heroModel) {
      this.heroModel.animator.dispose();
      this.heroModel.scene.removeFromParent();
      this.heroModel = null;
    }
  }

  sync(state: GameState) {
    const layout = layoutFor(state.config.mode);
    if (layout !== this.layout) {
      this.buildBoard(layout, THEMES[this.themeId]);
      this.themeId = state.config.theme;
      this.applyTheme(THEMES[this.themeId]);
    } else if (state.config.theme !== this.themeId) {
      this.themeId = state.config.theme;
      this.applyTheme(THEMES[this.themeId]);
    }
    if (state.settings.quality !== this.quality) this.applyQuality(state.settings.quality);
    const view: View = state.screen === 'settings' || state.screen === 'stats' ? 'setup' : state.screen;
    this.director.setView(view);
    const speed = state.settings.speed;
    this.timeScale = speed === 'fast' ? 2 : speed === 'cinematic' ? 0.85 : 1;
    this.director.focusStrength = speed === 'cinematic' ? 0.75 : speed === 'fast' ? 0.12 : 0.3;
    this.syncStage(state);
    this.director.shakeScale = state.settings.cameraShake;
    this.pedestal.visible = view === 'heroes' || view === 'victory';
    const winner = view === 'victory' && state.match?.winner != null ? state.match.players[state.match.winner] : null;
    const id = winner?.heroId ?? state.players[state.activeSlot]?.heroId ?? state.players[0].heroId;
    if (id !== this.heroId) {
      const changed = this.heroId !== null;
      this.setHero(id);
      if (changed && view === 'heroes') this.director.shake(0.45);
    }
    this.setCelebration(winner ? winner.heroId : null);
  }

  /** The podium effects exist only while the victory screen is up. */
  private setCelebration(winner: HeroId | null) {
    if (!!winner === !!this.celebration) return;
    if (!winner) {
      this.celebration!.dispose();
      this.celebration = null;
      this.vfx.flush();
      this.turntable.rotation.y = -0.6;
      this.heroModel?.animator.play('Idle');
      return;
    }
    this.celebration = this.vfx.createCelebration(HEROES[winner].color, this.quality === 'balanced' ? 110 : 260);
    this.celebration.group.position.copy(this.pedestal.position);
    this.scene.add(this.celebration.group);
    this.heroModel?.animator.play('Victory');
  }

  private syncStage(state: GameState) {
    const match = state.screen === 'game' ? state.match : null;
    if (!match) {
      this.clearStage();
      return;
    }
    if (match.id !== this.stageId) {
      this.clearStage();
      this.stageId = match.id;
      this.stage = new MatchStage({
        scene: this.scene, assets: this.assets, wear: this.stone,
        serpentFor: (tile) => this.serpentByHead.get(tile),
        vfx: this.vfx, post: this.post, camera: this.director,
        focus: (p) => { this.director.focus = p; },
        shake: (amount) => this.director.shake(amount),
        hitstop: () => { this.freeze = 0.12; this.slow = 0.4; }, // 120 ms freeze, then slow motion
        calm: () => { this.freeze = this.slow = 0; },
        spotlight: (at, color = 0xffffff) => {
          this.duelLight.intensity = at ? 14 : 0;
          if (!at) return;
          this.duelLight.position.copy(at);
          this.duelLight.color.setHex(color);
        },
      }, match, match.players.map((p) => HEROES[p.heroId].color));
    }
    this.stage!.sync(match);
  }

  private clearStage() {
    this.freeze = this.slow = 0;
    this.stage?.dispose();
    this.stage = null;
    this.stageId = null;
  }

  /** The match on screen, if any. */
  get match() { return this.stage; }

  setPaused(paused: boolean) { this.paused = paused; }

  resetCamera() { this.director.reset(); }

  private resize() {
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    this.size = { w, h };
    const q = QUALITY[this.quality ?? 'balanced'];
    const ratio = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h);
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(w, h);
  }

  private frame() {
    const real = Math.min(0.05, this.clock.getDelta());
    let dt = this.paused ? 0 : real * this.timeScale;
    if (this.freeze > 0) {
      if (!this.paused) this.freeze -= real;
      dt = 0;
    } else if (this.slow > 0) {
      if (!this.paused) this.slow -= real;
      dt *= 0.35;
    }
    const t = (this.time += this.paused ? 0 : real);
    this.director.update(real, this.size.w, this.size.h, this.first);
    this.first = false;
    // Creatures watch a point between the camera and the player's cursor.
    this.look.set(this.pointer.x * 4, this.pointer.y * 3, -6).applyMatrix4(this.camera.matrixWorld);
    this.heroLook.set(this.pointer.x * 1.5, this.pointer.y, -1.5).applyMatrix4(this.camera.matrixWorld);
    // Fog thins as the camera pulls back, so phone framing stays readable.
    (this.scene.fog as THREE.FogExp2).density = Math.min(0.018, 0.34 / this.director.distance);
    this.vfx.update(t, this.camera, dt);
    this.post.update(this.paused ? 0 : real);
    this.temple.update(t);
    this.stage?.update(dt, t, this.camera.position);
    // On Balanced, idle serpents deform every other frame.
    const half = this.quality === 'balanced' && (this.tick++ & 1) === 1;
    for (const s of this.serpents) {
      s.animate(dt);
      if (!half || s.pose.lunge || s.pose.coil) s.update(t, this.look);
    }
    if (this.pedestal.visible) {
      // The champion turns on the select screen, but faces the crowd when victorious.
      if (this.celebration) this.turntable.rotation.y = Math.sin(t * 0.5) * 0.35;
      else this.turntable.rotation.y += dt * 0.35;
      this.celebration?.update(dt);
      this.heroRig?.update(t, this.heroLook, !!this.celebration);
      this.heroModel?.animator.update(dt);
    }
    this.composer.render(real);
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    this.abort.abort();
    this.director.dispose();
    this.clearStage();
    this.clearHero();
    this.celebration?.dispose();
    this.celebration = null;
    void this.assets.dispose();
    this.temple.dispose();
    this.serpents.forEach((s) => s.dispose());
    disposeTree(this.lava.mesh);
    disposeTree(this.embers);
    disposeTree(this.pedestal);
    disposeMaps(this.stone);
    disposeMaps(this.scales);
    this.environment.dispose();
    this.vfx.dispose();
    this.key.shadow.map?.dispose();
    this.composer.passes.forEach((p) => p.dispose());
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
