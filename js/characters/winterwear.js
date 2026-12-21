import * as THREE from 'three';
import { SLOT } from './skeletonmap.js';
import { patchPeopleMaterial } from '../peoplemat.js';

// A rolled cuff and a knitted crown, in head space.
// Shared geometry and materials, one draw for a close pedestrian.
const palette = [0x873930, 0x394765, 0x455042, 0xbb843e, 0x626568, 0x563647];
const wool = [];
let knit;
function knitGeometry() {
  const pos = [],
    color = [],
    idx = [],
    sides = 32;
  function rings(profile, depth, offset) {
    let last = -1;
    for (const [radius, y, shade] of profile) {
      const row = pos.length / 3;
      for (let i = 0; i < sides; i++) {
        const a = (i * 2 * Math.PI) / sides;
        const r = radius * (i % 2 ? 0.99 : 1);
        pos.push(r * Math.cos(a), y, r * depth * Math.sin(a) + offset);
        const c = shade * (i % 2 ? 0.83 : 1);
        color.push(c, c, c);
        if (last >= 0) {
          const j = (i + 1) % sides;
          idx.push(last + i, row + i, row + j, last + i, row + j, last + j);
        }
      }
      last = row;
    }
  }
  rings(
    [
      [0.082, 0.125, 0.36],
      [0.112, 0.126, 0.65],
      [0.115, 0.131, 1],
      [0.114, 0.168, 1.18],
      [0.105, 0.172, 0.75],
      [0.106, 0.182, 1],
      [0.092, 0.216, 1],
      [0.061, 0.242, 1],
      [0.032, 0.251, 0.95],
      [0, 0.254, 0.87],
    ],
    1.18,
    -0.003,
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function winterWear(height, seed, tint) {
  const n = tint ? palette.length : Math.abs(Math.floor(seed * 1777)) % palette.length;
  const material = (wool[n] ??= patchPeopleMaterial(
    new THREE.MeshLambertMaterial({
      color: tint ?? palette[n],
      vertexColors: true,
    }),
  ));
  const mesh = new THREE.Mesh((knit ??= knitGeometry()), material);
  mesh.name = 'Pletená čepice';
  mesh.scale.setScalar(height / 1.78);
  mesh.visible = false;
  return mesh;
}

// Ribbed wool folded diagonally around the neck. Two unequal ends follow
// the chest instead of swinging with the wearer's gaze.
let scarfMat;
export function makeScarf(av, skeleton, clothes, scale) {
  const pos = [],
    colors = [],
    idx = [],
    weights = [],
    bones = [];
  const chest = av.rig.slotBone[SLOT.chest],
    neck = av.rig.slotBone[SLOT.neck];
  const y0 = av.rig.worldP[neck * 3 + 1],
    z0 = av.rig.worldP[neck * 3 + 2];
  const loft = clothes.coat ? 0.024 : 0;
  function sheet(cols, rows, sample) {
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const n = pos.length / 3,
          a = n - cols - 1;
        const [x, y, z, tone, w] = sample(i / cols, j / rows, i, j);
        pos.push(x, y0 + y, z);
        colors.push(tone, tone, tone);
        weights.push(w, 1 - w, 0, 0);
        bones.push(neck, chest, 0, 0);
        if (i && j) idx.push(a - 1, a, n, n, n - 1, a - 1);
      }
  }
  sheet(36, 8, (u, v, i, j) => {
    const a = 2 * Math.PI * u,
      r = 0.084 + 0.016 * Math.sin(v * Math.PI) + 0.007 * Math.sin(v * 10 + a) + loft * (1 - v);
    return [
      r * Math.cos(a),
      -0.029 + 0.103 * v + 0.017 * Math.cos(a + v * 2),
      z0 + r * 1.12 * Math.sin(a) - 0.016,
      j === 3 ? 0.55 : 0.78 + 0.3 * Math.sin(v * 10 + a),
      0.42 + 0.5 * v,
    ];
  });
  for (const sign of [-1, 1])
    sheet(10, 30, (u, v, i, j) => {
      const length = sign < 0 ? 0.32 : 0.405,
        drop = v * length;
      const x = (u - 0.5) * 0.084 + sign * (0.027 + 0.047 * Math.sin(2.2 * v)) - 0.018 * v;
      const fold = 0.006 * Math.cos(u * 11 + v * 2);
      const z =
        THREE.MathUtils.lerp(z0 - 0.121, -0.165 - loft, Math.min(1, drop / 0.102)) -
        0.012 * Math.sin(v * 3) +
        0.014 * v +
        fold +
        sign * 0.012;
      return [
        x,
        0.043 - drop + 0.012 * u * sign,
        z,
        (j === 25 || j === 27 ? 2.8 : 1) * (0.78 + fold * 38),
        0.75 * Math.max(0, 1 - v * 4),
      ];
    });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bones, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  scarfMat ??= patchPeopleMaterial(
    new THREE.MeshLambertMaterial({
      color: clothes.scarf.color,
      side: THREE.DoubleSide,
      vertexColors: true,
    }),
  );
  const mesh = new THREE.SkinnedMesh(g, scarfMat);
  mesh.name = 'Vlněná šála';
  mesh.scale.setScalar(scale);
  mesh.bindMode = 'detached';
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}
