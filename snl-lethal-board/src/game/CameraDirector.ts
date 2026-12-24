/** Owns the camera: per-screen framing, portrait/landscape composition, touch orbit and shake. */
import * as THREE from 'three';

export type View = 'title' | 'setup' | 'heroes' | 'game';

interface Framing {
  target: THREE.Vector3;
  radius: number;
  elevation: number;
  azimuth: number;
  spin: number; // radians per second
  offX: number; // fraction of the screen the subject moves right
  offY: number; // fraction of the screen the subject moves up
}

export const PEDESTAL = new THREE.Vector3(0, 1.2, 12);

function framing(view: View, aspect: number, height: number): Framing {
  const portrait = aspect < 0.95;
  const board = new THREE.Vector3(0, 0, 0);
  const fit = Math.max(1, (portrait ? 0.98 : 1.35) / aspect);
  switch (view) {
    case 'game': {
      // Fit the ten-tile width on phones; leave room for the HUD top and bottom.
      const radius = portrait ? 16 / aspect : Math.max(height < 520 ? 23 : 19.5, 21 / aspect);
      return { target: new THREE.Vector3(0, 0, portrait ? 0.3 : 0.5), radius, elevation: portrait ? 1.12 : 0.92, azimuth: 0, spin: 0,
        offX: 0, offY: portrait ? 0.03 : 0.01 };
    }
    case 'title':
      return { target: board, radius: 19 * fit, elevation: portrait ? 0.62 : 0.5, azimuth: 0.35, spin: 0.055,
        offX: portrait ? 0 : 0.17, offY: portrait ? 0.07 : 0 };
    case 'setup':
      return { target: board, radius: 19 * fit, elevation: 0.95, azimuth: 0, spin: 0,
        offX: portrait ? 0 : -0.2, offY: portrait ? 0.24 : 0 };
    case 'heroes':
      return { target: PEDESTAL.clone(), radius: portrait ? Math.max(6.4, 3.3 / aspect) : 5.8, elevation: 0.16, azimuth: 0, spin: 0,
        offX: portrait ? 0 : -0.18, offY: portrait ? 0.23 : 0.02 };
  }
}

export class CameraDirector {
  private view: View = 'title';
  private time = 0;
  private cur = { target: new THREE.Vector3(), radius: 30, elevation: 0.8, azimuth: 0, offX: 0, offY: 0 };
  private user = { azimuth: 0, elevation: 0, zoom: 1 };
  private trauma = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private lastTap = 0;
  private abort = new AbortController();
  shakeScale = 0.7;
  /** Something to track during a move, and how tightly (0 = ignore, 1 = centre on it). */
  focus: THREE.Vector3 | null = null;
  focusStrength = 0.3;

  constructor(readonly camera: THREE.PerspectiveCamera, element: HTMLElement) {
    const signal = this.abort.signal;
    element.style.touchAction = 'none';
    element.addEventListener('pointerdown', (e) => {
      element.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.pinch = 0;
      const now = performance.now();
      if (this.pointers.size === 1 && now - this.lastTap < 300) this.reset();
      this.lastTap = now;
    }, { signal });
    element.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const next = { x: e.clientX, y: e.clientY };
      this.pointers.set(e.pointerId, next);
      if (this.pointers.size === 1) {
        this.user.azimuth -= (next.x - prev.x) * 0.006;
        this.user.elevation = THREE.MathUtils.clamp(this.user.elevation + (next.y - prev.y) * 0.004, -0.4, 0.6);
      } else {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch) this.zoom(this.pinch / Math.max(1, d));
        this.pinch = d;
      }
    }, { signal });
    const up = (e: PointerEvent) => { this.pointers.delete(e.pointerId); this.pinch = 0; };
    element.addEventListener('pointerup', up, { signal });
    element.addEventListener('pointercancel', up, { signal });
    element.addEventListener('wheel', (e) => this.zoom(1 + e.deltaY * 0.001), { signal, passive: true });
  }

  private zoom(factor: number) {
    this.user.zoom = THREE.MathUtils.clamp(this.user.zoom * factor, 0.55, 1.7);
  }

  setView(view: View) {
    if (view === this.view) return;
    this.view = view;
    this.focus = null;
    this.reset();
  }

  get distance() { return this.cur.radius; }

  reset() { this.user = { azimuth: 0, elevation: 0, zoom: 1 }; }

  shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount); }

  update(dt: number, width: number, height: number, instant = false) {
    this.time += dt;
    const goal = framing(this.view, width / height, height);
    if (this.view === 'game' && this.focus) {
      goal.target.lerp(this.focus, this.focusStrength);
      goal.radius *= 1 - this.focusStrength * 0.45;
    }
    const k = instant ? 1 : 1 - Math.exp(-dt * 2.8);
    const c = this.cur;
    const wantedAz = goal.azimuth + this.user.azimuth + (goal.spin ? this.time * goal.spin : 0);
    // Take the short way round when leaving the orbiting title view.
    const delta = Math.atan2(Math.sin(wantedAz - c.azimuth), Math.cos(wantedAz - c.azimuth));
    c.azimuth += delta * k;
    c.target.lerp(goal.target, k);
    c.radius += (goal.radius * this.user.zoom - c.radius) * k;
    c.elevation += (THREE.MathUtils.clamp(goal.elevation + this.user.elevation, 0.05, 1.35) - c.elevation) * k;
    c.offX += (goal.offX - c.offX) * k;
    c.offY += (goal.offY - c.offY) * k;

    const flat = Math.cos(c.elevation) * c.radius;
    this.camera.position.set(
      c.target.x + Math.sin(c.azimuth) * flat,
      c.target.y + Math.sin(c.elevation) * c.radius,
      c.target.z + Math.cos(c.azimuth) * flat,
    );
    this.camera.lookAt(c.target);
    if (this.trauma > 0) {
      const s = this.trauma * this.trauma * this.shakeScale * 0.18;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.trauma = Math.max(0, this.trauma - dt * 1.8);
    }
    this.camera.aspect = width / height;
    this.camera.setViewOffset(width, height, -c.offX * width, c.offY * height, width, height);
  }

  dispose() { this.abort.abort(); }
}
