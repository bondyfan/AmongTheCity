import { Group } from 'three';
import { tod } from '../worldclock.js';
import { office } from './life/lobby.js';
import { bistro, guests } from './life/terrace.js';
import { promenade } from './life/promenade.js';

const POST = 141558276,
  BISTRO = 141562443;

// Only hide rendered ground-floor instances in the two surveyed shells.
// Leave simulation pieces, room counts, damage, ray tests and materials alone.
// The streamer can replace all buffers when rooms finish. A damage sync can
// also rewrite a buffer in place, in which case that new data must win.
function mask(model, detail) {
  const change = [];
  const version = model._ver,
    shell = model._shell,
    glass = model._glass;
  const office = model.f._id === POST;
  for (const mesh of office ? [shell, model._solid, glass] : [glass]) {
    if (!mesh) continue;
    const attr = mesh.instanceMatrix,
      a = attr.array,
      saved = [];
    for (let i = 0; i < mesh.count * 16; i += 16) {
      const h = a[i + 13] - model.plan.y0;
      if (h < 0 || h > model.plan.sH - 0.05) continue;
      for (let j = 0; j < detail.sides.length; j++) {
        const e = detail.sides[j],
          dx = a[i + 12] - e.x,
          dz = a[i + 14] - e.z;
        const u = dx * e.c + dz * e.s,
          depth = dz * e.c - dx * e.s;
        if (u < -0.001 || u >= detail.spans[j] || depth < -0.22 || depth > 0.265) continue;
        // Width axis parallel to this wall. Skip any perpendicular return,
        // interior wall, furniture or horizontal slab sharing the batch.
        if (Math.abs(a[i] * e.s - a[i + 2] * e.c) > 0.001 || Math.abs(a[i + 5]) < 0.001) continue;
        if (
          mesh !== glass &&
          (Math.hypot(a[i + 8], a[i + 10]) > 0.51 || (Math.abs(depth - 0.25) > 0.003 && depth > 0))
        )
          continue;
        saved.push([i, a.slice(i, i + 12)]);
        a.fill(0, i, i + 12);
        break;
      }
    }
    if (saved.length) {
      attr.needsUpdate = true;
      change.push({ attr, saved });
    }
  }
  return {
    stale: () => shell !== model._shell || glass !== model._glass || version !== model._ver,
    restore() {
      if (version !== model._ver) return;
      for (const { attr, saved } of change) {
        for (const [i, mat] of saved) if (attr.array[i + 5] === 0) attr.array.set(mat, i);
        attr.needsUpdate = true;
      }
    },
  };
}

function release(group) {
  group.removeFromParent();
  const resources = new Set();
  group.traverse((o) => {
    if (!o.isMesh) return;
    resources.add(o.geometry);
    resources.add(o.material);
    if (o.material.map) resources.add(o.material.map);
  });
  for (const r of resources) r.dispose();
  group.clear();
}

function closed(area) {
  return area && Math.hypot(area.x - 1287, area.z + 572) < area.r + 6;
}

function site(ctx, id) {
  let model, root, detail, cover, party;
  const light = { night: { value: 0 }, power: { value: 1 } };
  function clear() {
    party?.visit(false);
    cover?.restore();
    if (root) release(root);
    root = detail = model = cover = party = null;
  }
  function update({ world, camera, sky, climate, settings, now, peds }) {
    // Generic buildings only. A store claiming this lot owns its entire front.
    const next = world.stores?.recs?.has(id) ? null : world.interiors?.models.get(id);
    if (model && (model !== next || !model.group?.parent || model.damaged || model.hasCracks)) clear();
    if (!next?.shelled || !next.group?.parent || !next._glass || next.damaged || next.hasCracks) return;
    if (!model) {
      const door = next.plan?.entrance;
      if (door?.i !== (id === POST ? 27 : 16) || door.w < 2) return;
      model = next;
      root = new Group();
      root.name = 'miru-life:' + id;
      ctx.group.add(root);
      detail = id === POST ? office(root, model.plan, light) : bistro(root, model, world, light);
      if (detail.seats) party = guests(detail.seats, root, detail.sides[0]);
    }
    if (!cover || cover.stale()) {
      cover?.restore();
      cover = mask(model, detail);
    }
    root.visible = model.group.visible;
    // A visual timetable only. These models do not have a sales schedule.
    const hour = tod() * 24;
    const serving = hour >= 8 && hour < 21;
    light.night.value = sky.nightK ?? 0;
    light.power.value = serving ? 1 - light.night.value * 0.32 : 0.145;
    if (detail.far) {
      detail.far.visible = !model.interiorBuilt || model.roomsHidden;
      return;
    }
    const blocked = closed(peds?.keepOut) || closed(world.interiors.keepOut) || model.quiet;
    const dry = !climate.bare && climate.snow < 0.08 && climate.rain < 0.18 && settings.season !== 'winter';
    const outside = root.visible && !blocked && dry && serving;
    detail.tables.visible = outside;
    const eye = camera.position;
    const alive =
      root.visible &&
      serving &&
      !blocked &&
      settings.peds !== 0 &&
      Math.hypot(eye.x - 1287, eye.z + 572, eye.y - 221) < 55;
    const busy = alive && dry;
    detail.cups.visible = busy;
    party.visit(busy, now, alive);
  }
  return { update, clear };
}

export function createLayer(ctx) {
  const post = site(ctx, POST),
    cafe = site(ctx, BISTRO),
    street = promenade();
  return {
    update(frame) {
      post.update(frame);
      cafe.update(frame);
      street.update(frame, tod() * 24);
    },
    dispose() {
      street.dispose();
      post.clear();
      cafe.clear();
    },
  };
}
