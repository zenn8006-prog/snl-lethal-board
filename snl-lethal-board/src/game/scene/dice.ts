/** A rounded obsidian die with molten-gold pips. */
import * as THREE from 'three';
import { FACES } from '../core/dicePhysics';

export const DIE_SIZE = 0.75;

const PIPS: Record<number, Array<[number, number]>> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

function faceTexture(value: number, background: string, pip: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = pip;
  for (const [x, y] of PIPS[value]) {
    ctx.beginPath();
    ctx.arc(34 + x * 30, 34 + y * 30, 11, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildDie() {
  // Push a subdivided box outwards from a smaller core to round its edges; face groups survive.
  const geometry = new THREE.BoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 8, 8, 8);
  const radius = DIE_SIZE * 0.14, core = DIE_SIZE / 2 - radius;
  const pos = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const v = new THREE.Vector3(), inner = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    inner.copy(v).clampScalar(-core, core);
    v.sub(inner).normalize();
    normal.setXYZ(i, v.x, v.y, v.z); // exact normals, so the edges between faces show no seam
    v.multiplyScalar(radius).add(inner);
    pos.setXYZ(i, v.x, v.y, v.z);
  }

  // BoxGeometry material order is +x, -x, +y, -y, +z, -z, matching FACES.
  const textures: THREE.Texture[] = [];
  const materials = FACES.map(({ value }) => {
    const map = faceTexture(value, '#2a2230', '#ffd27a');
    const emissiveMap = faceTexture(value, '#000000', '#ffb13d');
    textures.push(map, emissiveMap);
    return new THREE.MeshStandardMaterial({
      map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.8, metalness: 0.55, roughness: 0.25,
    });
  });
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.castShadow = true;
  mesh.visible = false;
  return {
    mesh,
    dispose() {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
      geometry.dispose();
      mesh.removeFromParent();
    },
  };
}
