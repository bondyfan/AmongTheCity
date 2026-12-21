import * as THREE from 'three';
import { groundOf, SP } from '../treeshapes.js';
import { surfaces } from './trees-surface.js';
import { foliage, shoots } from './trees-leaves.js';
import { linden, stream } from './trees-form.js';
import { pit } from './trees-pit.js';

const ground = groundOf(SP.LINDEN);

function makeTree(x, y, z, rx, ry, shapes, shoot, skin) {
  const seed = Math.imul(Math.round(x * 10), 601) ^ Math.imul(Math.round(z * 10), 139);
  const rand = stream(seed);
  const variant = Math.floor(rand() * 6);
  if (!shapes.has(variant)) shapes.set(variant, linden(537 + variant * 1204));
  const { wood, buds } = shapes.get(variant);
  const node = new THREE.Group();
  node.name = 'Tilia';
  node.position.set(x, y + 0.06, z);
  const stem = new THREE.Mesh(wood, skin.wood);
  const leaves = foliage(shoot, skin.leaves, buds, seed);
  stem.customDepthMaterial = skin.twigDepth;
  leaves.customDepthMaterial = skin.leafDepth;
  stem.name = 'bark';
  leaves.name = 'foliage';
  for (const mesh of [stem, leaves]) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.scale.set(rx / 1.94, ry / 2.24, rx / 1.94);
    node.add(mesh);
  }
  stem.rotation.y = leaves.rotation.y = (rand() - 0.69) * Math.PI * 2;
  let base;
  return {
    node,
    update(world, climate, distance, band) {
      // The far pass starts casting halfway through the existing blend.
      stem.castShadow = leaves.castShadow = distance < (band.z + band.w) * 0.5;
      if (distance < 14) leaves.geometry = shoot.near;
      if (distance > 16) leaves.geometry = shoot.distant;
      leaves.count = Math.ceil(buds.length * (1 - 0.64 * THREE.MathUtils.smoothstep(distance, 24, 76)));
      leaves.visible = !climate.bare;
      if (distance < 18 && base === undefined) base = pit(world, node, seed, skin.grate);
      base?.update(climate);
    },
    dispose() {
      node.removeFromParent();
      base?.dispose();
      leaves.dispose();
    },
  };
}

export function createLayer({ group }) {
  const shapes = new Map(),
    live = new Map();
  let skin, shoot;
  let owner = null,
    disposed = false;

  function release() {
    owner?.setLindenDetail(false);
    for (const tree of live.values()) tree.dispose();
    live.clear();
    owner = null;
  }

  return {
    update({ trees, climate, world }) {
      if (disposed) return;
      if (trees !== owner) {
        release();
        owner = trees;
        owner?.setLindenDetail(true);
      }
      if (!trees) return;
      const band = trees.uniforms.uTreeNear.value,
        root = trees.root.position;
      let dirty = false;
      for (const tree of live.values()) tree.used = false;
      // Keep one model right through the native fade to the far crown.
      // No intermediate switch to the High model at a fixed distance.
      for (const slot of trees.lindens) {
        const { source, index, matrix } = slot;
        const a = source.instanceMatrix.array,
          j = index * 16,
          m = matrix.elements;
        const cx = root.x + m[12],
          cz = root.z + m[14];
        const d = Math.hypot(cx - band.x, cz - band.y);
        const rx = Math.hypot(m[0], m[1], m[2]);
        const ry = Math.hypot(m[4], m[5], m[6]);
        const x = cx - ground * m[4],
          z = cz - ground * m[6],
          y = m[13] - ground * m[5];
        const key = Math.round(x * 100) * 100000 + Math.round(z * 100);
        let tree = live.get(key);
        const valid =
          source.parent?.visible &&
          source.visible &&
          index < source.count &&
          (a[j] || a[j + 1] || a[j + 2]) &&
          rx > 0 &&
          ry > 0;
        const replace = !!valid && d < band.w;
        if (replace) {
          if (!tree) {
            if (!skin) {
              skin = surfaces(stream(5729));
              skin.grate = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
              shoot = shoots();
            }
            tree = makeTree(x, y, z, rx, ry, shapes, shoot, skin);
            live.set(key, tree);
            group.add(tree.node);
          }
          tree.update(world, climate, d, band);
          tree.used = true;
        }
        if (replace !== slot.replaced) {
          slot.replaced = replace;
          dirty = true;
        }
      }
      for (const [key, tree] of live)
        if (!tree.used) {
          tree.dispose();
          live.delete(key);
        }
      if (dirty) trees.drawLindens();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      release();
      shoot?.near.dispose();
      shoot?.distant.dispose();
      for (const shape of shapes.values()) shape.wood.dispose();
      if (skin) for (const resource of Object.values(skin)) resource.dispose();
      shapes.clear();
    },
  };
}
