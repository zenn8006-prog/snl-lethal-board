/** Sculpted procedural champions, used when no /public/models/hero_<id>.glb is present. */
import * as THREE from 'three';
import { HEROES } from '../core/heroes';
import type { HeroId } from '../core/types';
import { disposeTree } from './dispose';
import { beveledBox } from './temple';
import type { PbrMaps } from './textures';

export interface HeroRig {
  group: THREE.Group;
  update(t: number, lookAt: THREE.Vector3, cheer?: boolean): void;
  dispose(): void;
}

type Vec = [number, number, number];

export function buildHero(id: HeroId, wear: PbrMaps): HeroRig {
  const def = HEROES[id];
  const root = new THREE.Group();
  const armor = new THREE.MeshStandardMaterial({
    color: def.armor, metalness: 0.88, roughness: 0.34, normalMap: wear.normalMap, normalScale: new THREE.Vector2(0.35, 0.35),
  });
  const trim = new THREE.MeshStandardMaterial({ color: def.trim, metalness: 1, roughness: 0.24 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x241a18, roughness: 0.85, normalMap: wear.normalMap });
  const glow = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, emissive: def.color, emissiveIntensity: 2.6 });
  const cloth = new THREE.MeshStandardMaterial({
    color: new THREE.Color(def.color).multiplyScalar(0.28), roughness: 0.9, side: THREE.DoubleSide, normalMap: wear.normalMap,
  });

  const part = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, p: Vec = [0, 0, 0], r: Vec = [0, 0, 0], s: Vec = [1, 1, 1]) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(...p);
    mesh.rotation.set(...r);
    mesh.scale.set(...s);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const joint = (parent: THREE.Object3D, p: Vec) => {
    const g = new THREE.Group();
    g.position.set(...p);
    parent.add(g);
    return g;
  };
  const lathe = (pts: Array<[number, number]>, segments = 24) =>
    new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segments);
  const plate = (pts: Array<[number, number]>, depth: number) => {
    const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
    g.translate(0, 0, -depth / 2);
    return g;
  };
  const heavy = id === 'ignis' ? 1.18 : id === 'glacia' || id === 'volt' ? 0.94 : 1;

  // Legs
  for (const s of [-1, 1]) {
    const leg = joint(root, [s * 0.17 * heavy, 1.02, 0]);
    leg.rotation.z = s * 0.07;
    part(leg, new THREE.CapsuleGeometry(0.11 * heavy, 0.32, 4, 12), leather, [0, -0.24, 0]);
    part(leg, plate([[-0.09, 0], [0.09, 0], [0.06, -0.3], [0, -0.36], [-0.06, -0.3]], 0.03), armor, [0, -0.08, 0.11]);
    part(leg, new THREE.SphereGeometry(0.09, 16, 12), trim, [0, -0.47, 0.06], [0, 0, 0], [1, 1.15, 0.8]);
    part(leg, lathe([[0.07, -0.46], [0.1, -0.3], [0.13 * heavy, -0.08], [0.08, 0]]), armor, [0, -0.48, 0]);
    part(leg, beveledBox(0.19 * heavy, 0.13, 0.32, 0.035), armor, [0, -0.97, 0.05]);
  }

  // Hips
  part(root, lathe([[0.2, -0.12], [0.24, 0], [0.19, 0.12]]), leather, [0, 1.03, 0], [0, 0, 0], [heavy, 1, 0.75]);
  part(root, new THREE.TorusGeometry(0.215, 0.035, 10, 32), trim, [0, 1.09, 0], [Math.PI / 2, 0, 0], [heavy, 0.75, 1]);
  part(root, plate([[-0.1, 0], [0.1, 0], [0.07, -0.34], [0, -0.42], [-0.07, -0.34]], 0.025), cloth, [0, 1.04, 0.18]);

  // Torso
  const torso = joint(root, [0, 1.1, 0]);
  part(torso, lathe([[0.17, 0], [0.19, 0.12], [0.29, 0.34], [0.31, 0.47], [0.22, 0.58], [0.09, 0.62]]), armor, [0, 0, 0], [0, 0, 0], [heavy, 1, 0.68]);
  for (let i = 0; i < 3; i++) {
    part(torso, new THREE.TorusGeometry(0.185 + i * 0.012, 0.018, 8, 32), leather, [0, 0.04 + i * 0.07, 0], [Math.PI / 2, 0, 0], [heavy, 0.7, 1]);
  }
  part(torso, plate([[-0.2, 0.1], [0, 0.04], [0.2, 0.1], [0.14, -0.1], [0, -0.17], [-0.14, -0.1]], 0.04), trim, [0, 0.39, 0.205]);
  const core = part(torso, new THREE.OctahedronGeometry(0.065), glow, [0, 0.37, 0.25], [0, 0, 0], [1, 1.4, 0.6]);
  part(torso, new THREE.TorusGeometry(0.11, 0.035, 10, 24), trim, [0, 0.62, 0], [Math.PI / 2, 0, 0]);

  // Head
  const head = joint(torso, [0, 0.79, 0]);
  if (id === 'umbra') {
    part(head, new THREE.SphereGeometry(0.135, 20, 16), leather);
    part(head, new THREE.SphereGeometry(0.2, 28, 18, Math.PI * 0.8, Math.PI * 1.4, 0, Math.PI * 0.78), cloth, [0, 0.015, 0], [0, 0, 0], [1, 1.12, 1.15]);
    part(head, new THREE.ConeGeometry(0.09, 0.3, 12), cloth, [0, 0.15, -0.17], [-1.15, 0, 0]);
    for (const s of [-1, 1]) part(head, new THREE.SphereGeometry(0.022, 8, 8), glow, [s * 0.05, 0.02, 0.128], [0, 0, s * 0.3], [1.5, 0.6, 1]);
  } else {
    part(head, new THREE.SphereGeometry(0.15, 28, 20), armor, [0, 0.02, 0], [0, 0, 0], [1, 1.08, 1.05]);
    part(head, plate([[-0.12, 0.05], [0.12, 0.05], [0.09, -0.07], [0, -0.14], [-0.09, -0.07]], 0.05), armor, [0, -0.02, 0.13]);
    part(head, new THREE.BoxGeometry(0.17, 0.022, 0.02), glow, [0, 0.015, 0.172]);
    part(head, new THREE.BoxGeometry(0.022, 0.1, 0.02), glow, [0, -0.04, 0.172]);
    part(head, new THREE.TorusGeometry(0.153, 0.016, 8, 32), trim, [0, 0.075, 0], [Math.PI / 2 - 0.1, 0, 0], [1, 1.05, 1]);
  }
  if (id === 'ignis') {
    for (const s of [-1, 1]) {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * 0.12, 0.08, 0), new THREE.Vector3(s * 0.36, 0.12, 0.02), new THREE.Vector3(s * 0.3, 0.4, 0.06));
      part(head, new THREE.TubeGeometry(curve, 16, 0.035, 8), trim);
      part(head, new THREE.ConeGeometry(0.035, 0.12, 8), glow, [s * 0.285, 0.45, 0.067], [0, 0, s * 0.3]);
    }
  } else if (id === 'glacia') {
    for (let i = -2; i <= 2; i++) {
      part(head, new THREE.OctahedronGeometry(0.035), glow, [i * 0.062, 0.2 - Math.abs(i) * 0.025, 0.04], [0, 0, -i * 0.28], [0.8, 3.2 - Math.abs(i) * 0.7, 0.8]);
    }
  } else if (id === 'volt') {
    part(head, plate([[-0.14, 0], [0.04, 0.02], [0.2, 0.16], [-0.06, 0.13]], 0.025), trim, [0, 0.14, 0], [0, Math.PI / 2, 0]);
    for (const s of [-1, 1]) part(head, plate([[0, -0.03], [0.17, 0.11], [0.02, 0.05]], 0.015), glow, [s * 0.15, 0.02, 0], [0, s * 1.9, 0]);
  }

  // Arms
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const shoulder = joint(torso, [s * 0.36 * heavy, 0.48, 0]);
    shoulder.rotation.z = s * 0.2;
    arms.push(shoulder);
    const big = heavy * (id === 'umbra' ? 0.85 : 1);
    for (let i = 0; i < 3; i++) {
      part(shoulder, new THREE.SphereGeometry((0.17 - i * 0.02) * big, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), i ? armor : trim,
        [s * (0.01 + i * 0.035), 0.06 - i * 0.065, 0], [0, 0, -s * (0.35 + i * 0.22)], [1.15, 0.85, 1.1]);
    }
    if (id === 'ignis' || id === 'glacia') {
      part(shoulder, new THREE.ConeGeometry(0.045, 0.22, 8), id === 'glacia' ? glow : trim, [s * 0.09, 0.24, 0], [0, 0, -s * 0.45]);
    }
    part(shoulder, new THREE.CapsuleGeometry(0.075 * heavy, 0.2, 4, 12), leather, [0, -0.17, 0]);
    const elbow = joint(shoulder, [0, -0.33, 0]);
    elbow.rotation.x = -0.55;
    part(elbow, new THREE.SphereGeometry(0.075, 12, 10), trim);
    part(elbow, lathe([[0.055, -0.3], [0.1, -0.2], [0.075, -0.02]]), armor);
    part(elbow, new THREE.TorusGeometry(0.085, 0.012, 8, 24), glow, [0, -0.2, 0], [Math.PI / 2, 0, 0]);
    part(elbow, beveledBox(0.1, 0.13, 0.11, 0.03), armor, [0, -0.36, 0]);

    // Weapons sit in the hands.
    const hand = joint(elbow, [0, -0.36, 0.02]);
    hand.rotation.set(0.55, 0, -s * 0.2);
    if (id === 'ignis' && s === 1) {
      part(hand, new THREE.CylinderGeometry(0.03, 0.03, 1.15, 10), leather, [0, 0.2, 0]);
      part(hand, beveledBox(0.42, 0.26, 0.26, 0.05), armor, [0, 0.8, 0]);
      for (const x of [-0.21, 0.21]) part(hand, beveledBox(0.05, 0.3, 0.3, 0.012), trim, [x, 0.8, 0]);
      part(hand, new THREE.BoxGeometry(0.2, 0.04, 0.275), glow, [0, 0.8, 0]);
    } else if (id === 'glacia' && s === 1) {
      part(hand, new THREE.CylinderGeometry(0.022, 0.022, 1.9, 10), trim, [0, 0.25, 0]);
      part(hand, new THREE.OctahedronGeometry(0.09), glow, [0, 1.38, 0], [0, 0, 0], [0.8, 2.6, 0.45]);
      for (const x of [-1, 1]) part(hand, new THREE.OctahedronGeometry(0.04), glow, [x * 0.07, 1.14, 0], [0, 0, -x * 0.6], [0.7, 2.4, 0.5]);
    } else if (id === 'volt') {
      part(hand, new THREE.CylinderGeometry(0.022, 0.022, 0.18, 8), leather);
      part(hand, new THREE.BoxGeometry(0.17, 0.035, 0.05), trim, [0, 0.1, 0]);
      part(hand, plate([[-0.035, 0], [0.035, 0], [0.085, 0.42], [0.02, 0.72], [0.005, 0.4]], 0.018), trim, [0, 0.11, 0]);
      part(hand, new THREE.BoxGeometry(0.012, 0.56, 0.028), glow, [0.018, 0.4, 0], [0, 0, -0.06]);
    } else if (id === 'umbra' && s === 1) {
      part(hand, new THREE.CylinderGeometry(0.024, 0.028, 1.8, 10), leather, [0, 0.3, 0]);
      const blade = new THREE.Shape();
      blade.moveTo(0, 0);
      blade.quadraticCurveTo(-0.45, 0.28, -0.8, -0.2);
      blade.quadraticCurveTo(-0.4, 0.06, 0, -0.14);
      part(hand, new THREE.ExtrudeGeometry(blade, { depth: 0.02, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.008 }), armor, [0, 1.18, -0.01]);
      const edge = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.14, 0), new THREE.Vector3(-0.4, 0.06, 0), new THREE.Vector3(-0.8, -0.2, 0));
      part(hand, new THREE.TubeGeometry(edge, 20, 0.012, 6), glow, [0, 1.18, 0]);
    }
  }

  // Cape, pinned at the shoulders and waving toward the hem.
  const capeGeo = new THREE.PlaneGeometry(0.62 * heavy, 1.35, 12, 18);
  capeGeo.translate(0, -0.675, 0);
  const capeBase = Float32Array.from(capeGeo.attributes.position.array);
  const cape = part(torso, capeGeo, cloth, [0, 0.55, -0.23]);
  cape.frustumCulled = false;

  const look = new THREE.Vector3();
  return {
    group: root,
    update(t, lookAt, cheer = false) {
      const breath = Math.sin(t * 1.8);
      torso.scale.set(1 + breath * 0.008, 1 + breath * 0.012, 1 + breath * 0.02);
      torso.position.y = 1.1 + breath * 0.006;
      arms[0].rotation.x = Math.sin(t * 1.8 - 0.6) * 0.035;
      // Victorious champions raise their weapon arm.
      const raised = cheer ? -2.5 + Math.sin(t * 6) * 0.12 : Math.sin(t * 1.8 - 1.1) * 0.035;
      arms[1].rotation.x += (raised - arms[1].rotation.x) * (cheer ? 0.08 : 1);
      head.getWorldPosition(look);
      look.sub(lookAt).negate();
      const yaw = Math.atan2(look.x, look.z) - root.parent!.rotation.y - (root.parent!.parent?.rotation.y ?? 0);
      const wrapped = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      // Only glance when the viewer is in front; otherwise face forward.
      const glance = Math.abs(wrapped) > 1.6 ? 0 : THREE.MathUtils.clamp(wrapped, -0.6, 0.6);
      head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, glance, 0.04);
      glow.emissiveIntensity = 2.4 + Math.sin(t * 2.6) * 0.6;
      core.rotation.y = t * 1.2;
      const p = capeGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = capeBase[i * 3], y = capeBase[i * 3 + 1];
        const fall = -y / 1.35;
        p.setXYZ(i, x * (1 + fall * 0.65), y,
          -fall * 0.22 + Math.sin(t * 2.2 - fall * 4 + x * 5) * 0.085 * fall + Math.cos(x * 16) * 0.025 * fall);
      }
      p.needsUpdate = true;
      capeGeo.computeVertexNormals();
    },
    dispose() {
      [armor, trim, leather, glow, cloth].forEach((m) => m.dispose());
      disposeTree(root);
    },
  };
}
