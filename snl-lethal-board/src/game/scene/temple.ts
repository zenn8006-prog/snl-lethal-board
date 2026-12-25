/** The floating temple: beveled tiers, numbered tiles, ladders, pillars, braziers, rune inlays. */
import * as THREE from 'three';
import { mulberry32, tilePosition, type BoardLayout, type Jump } from '../core/board';
import type { ThemeDef } from '../core/themes';
import type { VfxEngine } from '../VfxEngine';
import { disposeTree } from './dispose';
import { makeNumberAtlas, makeRuneStrip, type PbrMaps } from './textures';

export const TILE_TOP = 0.16;

/** The arch a climber follows; the ladder rails are built on the same curve. */
export function ladderCurve({ from, to }: Jump, layout: BoardLayout) {
  const a = tilePosition(from, layout), b = tilePosition(to, layout);
  const start = new THREE.Vector3(a.x, TILE_TOP + 0.05, a.z);
  const end = new THREE.Vector3(b.x, TILE_TOP + 0.05, b.z);
  const mid = start.clone().lerp(end, 0.5);
  mid.y += 0.5 + start.distanceTo(end) * 0.12;
  return new THREE.QuadraticBezierCurve3(start, mid, end);
}

export function beveledBox(w: number, h: number, d: number, bevel: number) {
  const r = Math.min(w, d) * 0.08;
  const x = w / 2 - bevel, z = d / 2 - bevel;
  const s = new THREE.Shape();
  s.moveTo(-x + r, -z);
  s.lineTo(x - r, -z); s.quadraticCurveTo(x, -z, x, -z + r);
  s.lineTo(x, z - r); s.quadraticCurveTo(x, z, x - r, z);
  s.lineTo(-x + r, z); s.quadraticCurveTo(-x, z, -x, z - r);
  s.lineTo(-x, -z + r); s.quadraticCurveTo(-x, -z, -x + r, -z);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 3,
  });
  g.rotateX(-Math.PI / 2);
  g.center();
  return g;
}

/** Roughens a surface so rock and broken masonry don't look machined. */
function erode(geometry: THREE.BufferGeometry, amount: number, seed: number) {
  const pos = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Hash by position so duplicated seam vertices move together.
    const rand = mulberry32(seed + Math.round(v.x * 97) * 7919 + Math.round(v.y * 89) * 104729 + Math.round(v.z * 83));
    pos.setXYZ(i, v.x + (rand() - 0.5) * amount, v.y + (rand() - 0.5) * amount, v.z + (rand() - 0.5) * amount);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function buildTemple(layout: BoardLayout, theme: ThemeDef, stone: PbrMaps, vfx: VfxEngine) {
  const group = new THREE.Group();
  const rand = mulberry32(11);
  const W = layout.cols, D = layout.rows;

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stone.map, normalMap: stone.normalMap, roughnessMap: stone.roughnessMap,
    emissiveMap: stone.emissiveMap, emissiveIntensity: 3, metalnessMap: stone.metalnessMap, metalness: 1,
  });
  const tileMat = new THREE.MeshStandardMaterial({
    map: stone.map, normalMap: stone.normalMap, roughnessMap: stone.roughnessMap, metalnessMap: stone.metalnessMap, metalness: 1,
  });
  const bronze = new THREE.MeshStandardMaterial({ color: 0x9a6a35, metalness: 0.95, roughness: 0.38, normalMap: stone.normalMap });
  const runeMat = new THREE.MeshBasicMaterial({
    map: makeRuneStrip(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const gemMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissiveIntensity: 2.4, roughness: 0.2 });

  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0) => {
    o.position.set(x, y, z);
    group.add(o);
    return o;
  };
  const solid = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };

  // Three floating tiers, then a tapering rock underside.
  add(solid(beveledBox(W + 0.7, 0.5, D + 0.7, 0.08), stoneMat), 0, -0.26);
  add(solid(beveledBox(W + 1.7, 0.45, D + 1.7, 0.1), stoneMat), 0, -0.76);
  add(solid(beveledBox(W + 0.9, 0.7, D + 0.9, 0.14), stoneMat), 0, -1.35);
  const under = new THREE.ConeGeometry(Math.max(W, D) * 0.56, 5, 14, 6);
  under.rotateX(Math.PI);
  under.scale(1, 1, D / W + 0.15);
  add(solid(erode(under, 0.9, 5), stoneMat), 0, -4.1);

  // Rune inlays along each edge of the middle tier.
  for (let side = 0; side < 4; side++) {
    const len = (side % 2 ? D : W) + 1.4;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.3), runeMat);
    const half = (side % 2 ? W : D) / 2 + 0.862;
    add(strip, [0, half, 0, -half][side], -0.76, [half, 0, -half, 0][side]);
    strip.rotation.y = (side * Math.PI) / 2;
  }

  // Tiles
  const tiles = new THREE.InstancedMesh(beveledBox(0.95, TILE_TOP, 0.95, 0.03), tileMat, layout.size);
  tiles.receiveShadow = true;
  const matrix = new THREE.Matrix4();
  const shade = Array.from({ length: layout.size }, () => 0.86 + rand() * 0.28);
  for (let i = 0; i < layout.size; i++) {
    const p = tilePosition(i + 1, layout);
    matrix.makeTranslation(p.x, TILE_TOP / 2 - 0.01, p.z);
    tiles.setMatrixAt(i, matrix);
  }
  group.add(tiles);

  const numbers = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({
      map: makeNumberAtlas(layout.size, W, D, (t) => tilePosition(t, layout)),
      transparent: true, depthWrite: false, roughness: 0.55, metalness: 0.3,
    }),
  );
  numbers.rotation.x = -Math.PI / 2;
  numbers.receiveShadow = true;
  add(numbers, 0, TILE_TOP);

  // Ladders: bronze rails on an arch with carved stone treads.
  const ladder = (jump: Jump) => {
    const spine = ladderCurve(jump, layout);
    const { v0: start, v1: mid, v2: end } = spine;
    const side = end.clone().sub(start).setY(0).normalize().cross(new THREE.Vector3(0, 1, 0)).multiplyScalar(0.22);
    for (const s of [1, -1]) {
      const offset = side.clone().multiplyScalar(s);
      const rail = new THREE.QuadraticBezierCurve3(start.clone().add(offset), mid.clone().add(offset), end.clone().add(offset));
      group.add(solid(new THREE.TubeGeometry(rail, 28, 0.04, 8), bronze));
      for (const p of [start, end]) {
        add(solid(new THREE.CylinderGeometry(0.06, 0.09, 0.3, 8), bronze), p.x + offset.x, p.y + 0.08, p.z + offset.z);
        add(new THREE.Mesh(new THREE.OctahedronGeometry(0.07), gemMat), p.x + offset.x, p.y + 0.3, p.z + offset.z);
      }
    }
    const steps = Math.ceil(start.distanceTo(end) / 0.32);
    const tread = beveledBox(0.46, 0.07, 0.17, 0.015);
    for (let i = 1; i < steps; i++) {
      const u = i / steps;
      const step = solid(tread.clone(), stoneMat);
      spine.getPoint(u, step.position);
      step.lookAt(step.position.clone().add(spine.getTangent(u).setY(0)));
      group.add(step);
    }
    tread.dispose();
  };
  layout.ladders.forEach(ladder);

  // Broken fluted pillars.
  const pillar = (x: number, z: number, h: number, seed: number) => {
    const shaft = new THREE.CylinderGeometry(0.42, 0.52, h, 24, 8);
    const pos = shaft.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), pz = pos.getZ(i);
      const flute = 1 + Math.sin(Math.atan2(pz, px) * 12) * 0.07;
      pos.setXYZ(i, px * flute, pos.getY(i), pz * flute);
    }
    add(solid(erode(shaft, 0.08, seed), stoneMat), x, h / 2 - 2, z);
    add(solid(erode(beveledBox(1.3, 0.35, 1.3, 0.08), 0.06, seed + 1), stoneMat), x, -2.1, z);
    const cap = solid(erode(beveledBox(1.0, 0.3, 1.0, 0.06), 0.16, seed + 2), stoneMat);
    add(cap, x, h - 1.9, z).rotation.set(rand() * 0.2, rand() * 3, rand() * 0.2);
  };
  const px = W / 2 + 2.2, pz = D / 2 + 1.4;
  pillar(-px, -pz, 7, 21);
  pillar(px, -pz, 5.5, 22);
  pillar(-px, pz * 0.2, 3.6, 23);
  pillar(px, pz * 0.35, 4.4, 24);

  // Corner braziers with live fire and flickering light.
  const braziers: Array<{ light: THREE.PointLight; flame: THREE.Mesh; phase: number }> = [];
  const profile = [[0, 0], [0.12, 0], [0.09, 0.45], [0.16, 0.55], [0.42, 0.8], [0.38, 0.86], [0, 0.7]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx * (W / 2 + 0.55), z = sz * (D / 2 + 0.55);
    add(solid(new THREE.LatheGeometry(profile, 24), bronze), x, -0.5, z);
    const flame = add(vfx.createFlame(theme.abyssHot), x, 0.22, z);
    const light = add(new THREE.PointLight(theme.abyssHot, 9, 8, 1.8), x, 0.9, z);
    braziers.push({ light, flame, phase: rand() * 10 });
  }

  // Loose rocks drifting around the temple.
  const rocks: THREE.Mesh[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rand();
    const r = W * 0.95 + rand() * 7;
    const rock = solid(erode(new THREE.IcosahedronGeometry(0.2 + rand() * 0.7, 1), 0.25, i), stoneMat);
    add(rock, Math.cos(a) * r, -4 + rand() * 4, Math.sin(a) * r);
    rock.userData.baseY = rock.position.y;
    rocks.push(rock);
  }

  const applyTheme = (t: ThemeDef) => {
    stoneMat.color.setHex(t.stone);
    stoneMat.emissive.setHex(t.rune);
    const c = new THREE.Color();
    for (let i = 0; i < layout.size; i++) {
      const col = i % layout.cols, row = Math.floor(i / layout.cols);
      c.setHex((col + row) % 2 ? t.tileA : t.tileB).multiplyScalar(shade[i] * 1.35);
      tiles.setColorAt(i, c);
    }
    if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
    runeMat.color.setHex(t.rune).multiplyScalar(2.2);
    gemMat.emissive.setHex(t.rune);
    braziers.forEach((b) => {
      b.light.color.setHex(t.abyssHot);
      (b.flame.material as THREE.ShaderMaterial).uniforms.uColor.value.setHex(t.abyssHot);
    });
  };
  applyTheme(theme);

  return {
    group,
    applyTheme,
    update(t: number) {
      for (const b of braziers) {
        b.light.intensity = 9 + Math.sin(t * 13 + b.phase) * 1.6 + Math.sin(t * 31 + b.phase * 2) * 1.1;
      }
      for (let i = 0; i < rocks.length; i++) {
        rocks[i].position.y = rocks[i].userData.baseY + Math.sin(t * 0.4 + i) * 0.25;
        rocks[i].rotation.y = t * 0.08 + i;
      }
      runeMat.opacity = 0.7 + Math.sin(t * 1.3) * 0.3;
    },
    dispose() {
      vfx.release(group);
      (numbers.material as THREE.MeshStandardMaterial).map?.dispose();
      runeMat.map?.dispose();
      bronze.dispose(); gemMat.dispose();
      disposeTree(group);
    },
  };
}
