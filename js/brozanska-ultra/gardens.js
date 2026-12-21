import { Group, Mesh } from 'three';
import { rng } from '../seeded.js';
import { angle, Batch, site, streetPoint, worldPoint } from './gardens/geometry.js';
import { approach, boundary, wheelieBin, wicketPath } from './gardens/frontage.js';
import { border, orchard, planter, shrub, shoots, sprays } from './gardens/plants.js';
import { finishes } from './gardens/surfaces.js';
import { visitor } from './gardens/butterfly.js';
import { serviceCabinet } from './cabinet.js';

const pinks = [0xe76f93, 0xffc7cf, 0xc83255, 0xffefe0, 0xe44566];
const blues = [0xa693d1, 0xfffaf3, 0xe6984c, 0x7d80b7];

// Surveyed plot limits on Brozanská. Keep the corner and the access beside
// each house open. The short wicket paths end on the lawn. The longer
// paved walks use the live entry planes and the height of each threshold.
function yellow(lot, plan) {
  const { anchor, run, gate } = boundary(lot, 1);
  const x = approach(lot, plan);
  const wicket = 5.94;
  gate(wicket, 0.737, -1, true);
  gate(x, 0.941, 1);
  run(anchor(3.21, 6.81), anchor(3.21));
  run(anchor(3.21), anchor(wicket - 0.737));
  run(anchor(wicket + 0.737), anchor(x - 0.941));
  run(anchor(x + 0.941), anchor(25.15));
  run(anchor(25.15), anchor(25.15, 2.88));
  wicketPath(lot, wicket, 1);
  wheelieBin(lot, 19.5, 8.03);
  border(lot, 3.54, 4.76, 1, blues);
  border(lot, 6.87, 14.62, 1, pinks);
  border(lot, 15.77, 20.18, 1, [0xf0cd75, 0xe85261, 0xf7a4aa]);
  border(lot, 23.05, 24.87, 1, blues);
  orchard(lot, 11.86, 10.57, 1.055, 0x798e47, true);
  shrub(lot, 4.2, 8.72, 2.31, 0.91, 0x517438);
  shrub(lot, 3.95, 10.32, 1.49, 0.78, 0x849842);
  shrub(lot, 8.32, 7.88, 0.84, 0.64, 0x557c45);
  shrub(lot, 14.94, 7.59, 1.48, 0.66, 0x83a03c);
  shrub(lot, 15.95, 7.96, 0.89, 0.54, 0x6a893c);
  shrub(lot, 17.74, 7.38, 0.68, 0.52, 0x4f7738);
  shrub(lot, 24.12, 7.83, 1.29, 0.62, 0x497038);
  shrub(lot, 3.98, 7.16, 1.29, 0.56, 0x66833c);
  shrub(lot, 4.49, 7.77, 0.95, 0.42, 0x425e38);
}

function green(lot, plan) {
  serviceCabinet(lot, plan);
  const { anchor, run, gate } = boundary(lot, -1, true);
  // The cut floor recedes beyond .61 m on the hinge side of this door.
  approach(lot, plan, 0.78);
  gate(19.05, 0.796, 1, true);
  run(anchor(17.39, 1.89), anchor(17.39));
  run(anchor(17.39), anchor(18.254));
  run(anchor(19.846), anchor(24.67));
  run(anchor(24.67), anchor(24.67, 4.82));
  wicketPath(lot, 19.05, -1);
  border(lot, 20.22, 24.41, -1, blues);
  shrub(lot, 17.94, -7.2, 0.91, 0.38, 0x658442);
  shrub(lot, 21.32, -7.67, 1.87, 0.78, 0x819043);
  shrub(lot, 23.85, -7.4, 1.49, 0.68, 0x567f43);
  orchard(lot, 22.64, -10.51, 0.85, 0x62743c);
  shrub(lot, 16.66, -7.07, 0.72, 0.44, 0x6a813d);
  shrub(lot, 13.43, -7.18, 0.85, 0.39, 0x4c7049);
}

function bend(lot, plan) {
  const { anchor, run, gate } = boundary(lot, 1);
  const x = approach(lot, plan, 0.91);
  gate(x, 0.95, -1, true);
  run(anchor(46.32, 6.01), anchor(46.32));
  run(anchor(46.32), anchor(50.25));
  run(anchor(50.25), anchor(x - 0.95));
  run(anchor(x + 0.95), anchor(57.1, 0.31));
  run(anchor(57.1, 0.31), anchor(61.1, 0.69));
  const garden = planter(lot, 46.67, 51.29, 7.49, 7.94, 1.85);
  const hedge = planter(lot, 55.37, 60.03, 5.66, 4.36, 1.42);
  border(garden, 46.76, 52.21, 1, pinks);
  shrub(garden, 47.26, 7.42, 1.47, 0.66, 0x577931);
  orchard(garden, 49.94, 8.01, 0.92, 0x758542, true);
  shrub(hedge, 56.09, 5.6, 1.18, 0.68, 0x779331);
  shrub(hedge, 57.23, 5.01, 1.21, 0.81, 0x557336);
  shrub(hedge, 59.22, 4.59, 1.98, 0.83, 0x506f34);
  shrub(garden, 48.33, 7.18, 0.65, 0.52, 0x627c39);
  shrub(garden, 50.81, 7.65, 0.48, 0.37, 0x98a34e);
}

const plots = [
  [141563488, 21.49, 8.85, yellow],
  [141563563, 14.99, -8.1, green],
  [141567566, 53.73, 11.14, bend],
];

function plant({ world, contacts, group }, plan, draw, shapes, skin) {
  const node = new Group();
  node.name = draw.name;
  node.position.set(1618.75, 0, -3755.06);
  node.rotation.y = angle;
  const lot = { ...site(world, contacts), rand: rng(plan.id), buds: [], perches: [] };
  const kinds = ['stone', 'metal', 'wire', 'wood', 'flowers'];
  for (const kind of kinds) lot[kind] = new Batch();
  draw(lot, plan);
  const batches = {};
  for (const kind of kinds) {
    if (!lot[kind].indices.length) continue;
    const mesh = (batches[kind] = new Mesh(lot[kind].finish(), skin[kind]));
    mesh.name = kind;
    mesh.castShadow = kind !== 'wire';
    mesh.receiveShadow = true;
    node.add(mesh);
  }
  const leaves = sprays(lot, shapes, skin);
  const count = leaves.count;
  const butterfly = lot.perches.length > 5 ? visitor(node, lot.perches, skin.flowers) : null;
  const clear = lot.clear;
  node.add(leaves);
  group.add(node);
  node.updateMatrix();
  node.matrixAutoUpdate = false;
  const center = batches.wood.geometry.boundingSphere.center.clone().applyMatrix4(node.matrix);
  return {
    plan,
    update(frame) {
      const { camera, climate } = frame;
      const d = camera.position.distanceTo(center);
      butterfly?.update(frame, d < 28);
      leaves.visible = !climate.bare;
      batches.flowers.visible = !climate.bare && climate.autumn < 0.82;
      leaves.castShadow = d < 55;
      if (d < 15) leaves.geometry = shapes.near;
      if (d > 17) leaves.geometry = shapes.distant;
      leaves.count = Math.round(count * (1 - 0.64 * Math.min(1, Math.max(0, (d - 26) / 49))));
    },
    dispose() {
      node.removeFromParent();
      clear();
      butterfly?.dispose();
      for (const mesh of Object.values(batches)) mesh.geometry.dispose();
      leaves.dispose();
    },
  };
}

export function createLayer(ctx) {
  let skin,
    shapes,
    disposed = false,
    grass,
    previous;
  const live = new Map();
  const paved = (x, z) =>
    (x > 1557 && x < 1619 && z > -3780 && z < -3747 && ctx.contacts.floor(x, z, Infinity) > -Infinity) ||
    previous?.(x, z);
  function restoreGrass() {
    if (grass?.localPaving === paved) grass.setLocalPaving(previous);
    grass = previous = null;
  }
  return {
    update(frame) {
      if (disposed) return;
      const { world, sky } = frame;
      let added = false,
        changed = false;
      for (const [id, x, z, draw] of plots) {
        let garden = live.get(id);
        const model = world.interiors?.models.get(id);
        const plan =
          frame.weight > 0 && frame.settings.preset === 'ultra' && model?.shelled && !model.damaged && model.plan;
        if (garden && plan !== garden.plan) {
          garden.dispose();
          garden = null;
          live.delete(id);
          changed = true;
        }
        if (!garden) {
          if (added || !plan?.entrance || !plan.floors?.[0]) continue;
          const door = streetPoint(plan.entrance.x, plan.entrance.z, plan.y0);
          if (Math.hypot(door.x - x, door.z - z) > 0.18) continue;
          const [sx, , sz] = worldPoint(door);
          if (!world.terrain.ready(sx, sz)) continue;
          skin ??= finishes();
          shapes ??= shoots();
          garden = plant(ctx, plan, draw, shapes, skin);
          live.set(id, garden);
          added = changed = true;
        }
        garden.update(frame);
      }
      if (skin) skin.clock.value = sky.time;
      // Refill only when the set of occupied walks changes. Preserve any
      // pre-existing hook, and do not overwrite a newer owner's callback.
      if (grass !== frame.grass || changed) {
        restoreGrass();
        if (live.size && frame.grass?.setLocalPaving) {
          grass = frame.grass;
          previous = grass.localPaving;
          grass.setLocalPaving(paved);
        }
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      restoreGrass();
      for (const garden of live.values()) garden.dispose();
      live.clear();
      for (const map of [shapes, skin]) if (map) for (const item of Object.values(map)) item.dispose?.();
    },
  };
}
