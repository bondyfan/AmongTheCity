import { byName, hockey, supper } from './cut.js';
import { validView } from './lens.js';

// One real frame at a time, in the ordinary world pass behind the opaque
// cover or movie. The offsets are local actor times, never dialogue times.
// Finish on the incoming view so the streamer and shadows have settled.
const train = [['arrival', 3.32], ['arrival', 2.5], ['arrival', 0]];
const plans = [
  [['kitchen', supper.end - supper.start, 'window'], ['mason', 0], ['pernerka', 0], ...train],
  [['pursuit', 0], ['miru', 0], ['cigarette', 1.55], ['cigarette', 0], ['palac', 2.85], ['palac', 0]],
  // Spread the platform, square and horizon across distinct uploads
  // under the title. Do not request the whole station in a single draw.
  [['terminal', 0, null, 50], ['terminal', 4.1, null, 115], ['terminal', 4.1], ['terminal', 5.85],
    ['terminal', 0, 'station', 180], ['terminal', 0], ['street', 1.58], ['street', 0]],
];

// Each person's tile has its own UV transform, but the same source image.
// In reflections a cold copy of that HTML image cost ~22 ms per pedestrian.
// Share one decoded frame during the film instead of pinning every GPU copy.
function decodeAtlas(ctx) {
  let closed = false, source, image, decoded;
  function prepare(tile) {
    if (source || !tile.sharedAtlas || !tile.image?.naturalWidth ||
        typeof createImageBitmap !== 'function') return;
    source = tile.source;
    image = source.data;
    createImageBitmap(image, { premultiplyAlpha:'none' }).then(frame => {
      if (closed || source.data !== image) return frame.close();
      source.data = decoded = frame;
    }).catch(() => { /* The original image remains usable. */ });
  }
  function dispose() {
    closed = true;
    if (!decoded) return;
    if (source.data === decoded) {
      source.data = image;
      // Same pixels. Don't trigger a second upload at handoff.
      const cache = ctx.filmCache?.();
      if (cache) for (const [asset, entry] of cache.items)
        if (asset.source === source && entry.image === decoded) entry.image = image;
    }
    decoded.close();
    decoded = null;
  }
  return { prepare, dispose };
}

// ResourceCache retires unused uploads after 120 frames. The train alone
// can outlast that. Renew only existing entries touched by a rehearsal,
// within a bounded budget. A model disposal always wins over a reservation.
function keepUploads(ctx, mobile) {
  const held = new Map();
  const atlas = decodeAtlas(ctx);
  const limit = (mobile ? 56 : 160) * 1024 * 1024;
  let bytes = 0, pending, last = 0;
  function mark(shot, offset) {
    const cache = ctx.filmCache?.();
    // The existing street may already exceed the entire budget. Reserve
    // space for uploads triggered by the new angle before anything else.
    if (cache) pending = { shot, offset, previous: new Set(cache.items.keys()), frames: 2 };
  }
  function advance(t) {
    const cache = ctx.filmCache?.();
    if (!cache) return;
    if (pending) {
      const { shot, previous } = pending;
      const shared = [];
      function reserve(asset, entry, budget = limit) {
        const size = (entry.vertices?.size || 0) + (entry.indices?.size || 0) +
          (entry.texture ? entry.texture.width * entry.texture.height * 6 : 0);
        if (!size || bytes + size > budget) return;
        if (entry.texture && size > 6 * 1024 * 1024) return;
        held.set(asset, { size, end: shot.end });
        bytes += size;
      }
      for (const [asset, entry] of cache.items) {
        if (asset.sharedAtlas) atlas.prepare(asset);
        if (entry.used !== cache.frame || (!asset.isBufferGeometry && !asset.isTexture)) continue;
        const known = held.get(asset);
        if (known) {
          known.end = Math.max(known.end, shot.end);
          continue;
        }
        if (!previous.has(asset)) reserve(asset, entry);
        else if (asset.isBufferGeometry &&
            ((shot === byName.arrival && pending.offset === 0) || shot === byName.kitchen || shot === byName.street))
          shared.push(asset);
      }
      // Station blocks already resident at boot age out during the opening
      // montage. Keep half the budget free for that wide shot, instead of
      // spending it all on the apartment's distant shadow casters.
      const budget = shot === byName.kitchen ? limit / 2 : limit;
      for (const asset of shared) reserve(asset, cache.items.get(asset), budget);
      // Reflections may see the actors one frame after the main camera.
      if (!--pending.frames) pending = null;
    }
    if (cache.frame - last < 55) return;
    last = cache.frame;
    for (const [asset, job] of held) {
      if (job.end <= t || !cache.items.has(asset)) {
        held.delete(asset);
        bytes -= job.size;
      } else cache.get(asset);
    }
  }
  return { advance, mark, clear() { held.clear(); pending = null; atlas.dispose(); } };
}

export function rehearsal({ ctx, mobile, prepare, release, rig, sites, approach }) {
  const uploads = keepUploads(ctx, mobile);
  const kitchen = byName.kitchen;
  let frame = 0, current, next = 0, due = 0;

  function hide() {
    if (!current) return;
    current.set.root.visible = false;
    if (current.flyover) current.flyover.root.visible = false;
    if (current.shot === kitchen) sites?.leave();
    current = null;
  }

  function pose(shot, offset, flight, far) {
    hide();
    const set = prepare(shot);
    if (!set) return;
    const to = shot.feature && shot.to && prepare(byName[shot.to])?.actor.sample(0);
    const view = shot.feature ? set.actor.sample(offset, null, to ?? null) : set.actor.sample(offset);
    // The camera is outside the window. The subject selects the lit flat.
    if (!validView(view) || (shot === kitchen && sites && !sites.interior(view.room ?? view.target))) {
      release(shot);
      return;
    }
    const flyover = flight && approach?.(flight, view);
    if (flyover) flyover.root.visible = true;
    set.posed = true;
    set.root.visible = true;
    const camera = flyover?.view ?? view;
    current = { shot, set, flyover, view: far ? { ...camera, far } : camera, time: shot.start + offset };
    // The mobile train is immediately visible. Let the normal cache age
    // out unused uploads instead of retaining a second set for later cuts.
    if (!mobile || shot === kitchen) uploads.mark(shot, offset);
  }
  function draw() {
    if (current?.shot === byName.miru || current?.shot === byName.cigarette) sites?.paving?.(true);
    if (current) rig.frame(current.view, current.time);
  }

  // Split texture generation, flat promotion/cast, and GPU uploads across
  // separate covered frames. Never delay the start for unavailable data.
  function prime() {
    const set = prepare(kitchen);
    if (!set) return false;
    if (frame === 1) {
      if (!validView(set.actor.sample(0))) {
        release(kitchen);
        return false;
      }
      set.posed = true;
    }
    if (frame >= 2) {
      pose(kitchen, [-hockey.duration, .55, 2.36][frame - 2]);
      draw();
    }
    return ++frame < 5;
  }

  function underVideo(chapter, elapsed, previous) {
    // On phones the director pre-rolls the other sets closer to their cuts.
    const plan = mobile && chapter === 0 ? train : plans[chapter];
    if (next < plan.length && elapsed >= due) {
      const [name, offset, flight, far] = plan[next++];
      pose(byName[name], offset, flight, far);
      due = elapsed + (chapter === 2 ? .21 : .6);
    }
    if (current) draw();
    else if (previous) rig.frame(previous.view, previous.time);
  }
  function end() {
    hide();
    next = 0;
    due = .45;
  }
  return { prime, underVideo, end, advance: uploads.advance, dispose: uploads.clear };
}
