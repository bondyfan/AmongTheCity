import { Group } from 'three';
import { shots, filmEnd, fallbackStart } from './cut.js';
import { lens, shoulder, validView } from './lens.js';

function protect(name, fn) {
  try { return fn(); }
  catch (error) { console.warn('[welcome film]', name, error); }
}

export function direct(ctx, factories, { mobile, reduced, sound, overlay, now, sites }) {
  // The station is south (+Z). Set the live on-foot rig once, after the
  // loan car has parked, so the final orbit and a skip both face the city.
  ctx.player.heading = 0;
  if (ctx.player.mesh) ctx.player.mesh.rotation.y = 0;
  ctx.camReset?.();
  const rig = lens(ctx.camera);
  const sets = new Map();
  let portrait;
  function releasePortrait() {
    if (portrait) portrait.calm = false;
    portrait = null;
  }
  let t = 0, index = 0, last = null, closed = false, waiting = 0;
  const ground = (x, z) => {
    const world = ctx.world;
    const floor = world?.terrain?.heightAt?.(x, z) ?? ctx.player.y;
    const surface = world?.heightAt?.(x, z, floor + 1);
    return Number.isFinite(surface) ? surface : floor;
  };
  function release(shot) {
    if (shot.name === 'miru') sites?.releaseCentre?.();
    const set = sets.get(shot);
    sets.delete(shot);
    if (!set) return;
    if (shot.name === 'kitchen') protect('lighting', () => sites?.leave());
    set.root.removeFromParent();
    protect(shot.name, () => set.actor.dispose?.());
  }
  function prepare(shot) {
    const prepared = sets.get(shot);
    if (prepared || (prepared === null && t < shot.start)) return prepared;
    const make = factories[shot.name];
    if (!make || (sites && !sites.ready(shot.name))) return null;
    const root = new Group();
    root.name = 'welcome-film/' + shot.name;
    root.visible = false;
    ctx.scene.add(root);
    const actor = protect(shot.name, () => make({ ctx, root, mobile, reduced, ground }));
    if (typeof actor?.sample !== 'function') {
      root.removeFromParent();
      protect(shot.name, () => actor?.dispose?.());
      sets.set(shot, null);
      return null;
    }
    const set = { root, actor };
    sets.set(shot, set);
    return set;
  }
  function preRoll(next) {
    if (!next || t < next.start - next.lead) return;
    const set = prepare(next);
    // The real flat is furnished lazily. Pose its cast once while the train
    // settles, without showing them or switching the camera's room lighting.
    if (next.name !== 'kitchen' || !set || set.posed || t < next.start - .23) return;
    set.posed = true;
    if (!validView(protect(next.name, () => set.actor.sample(0)))) {
      // Discard incomplete furniture and allow a fresh lookup at the cut.
      release(next);
      sets.set(next, null);
    }
  }
  function dispose() {
    if (closed) return;
    closed = true;
    releasePortrait();
    rig.restore();
    for (const shot of sets.keys()) release(shot);
    protect('locations', () => sites?.dispose?.());
    protect('mix', () => sound.dispose());
    protect('overlay', () => overlay.dispose());
  }
  function skip() {
    if (closed) return;
    dispose();
    ctx.finishFilm();
  }
  function pause() {
    if (closed) return;
    last = null;
    sound.pause();
  }
  function update(dt) {
    if (closed) return;
    rig.restore();
    const stamp = now();
    // Physics is capped at 50 ms. Use visible wall time for speech on
    // slower devices, but never run through a tab switch or a long stall.
    // Taking the longer of two clocks every frame accumulates their jitter.
    // A real time step is authoritative between two consecutive updates.
    const elapsed = last == null ? 0 : stamp - last;
    last = stamp;
    const physics = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    // Audio continues through a slow first frame of the flat. Keep a full
    // second of headroom to avoid repeating the spoon or the start of a line.
    const step = elapsed > 0 ? Math.min(elapsed, Math.max(1, physics)) : physics;
    if (t === 0) {
      // Decode under the existing cover. Don't spend film time or skip the
      // opening sound while waiting. A slow connection can still join later.
      const delay = waiting + step;
      if ((delay < .35 && sound.pending?.()) ||
          (delay < .75 && (factories.arrival === null || (sites && !sites.ready('arrival'))))) {
        waiting = delay;
        return;
      }
    }
    t += t === 0 && waiting ? Math.min(step, .001) : step;
    if (t >= filmEnd - 1e-8) skip();
  }
  function afterCamera() {
    if (closed) return;
    if (t === 0) {
      // The first aerial view can stall a cold renderer. Let the normal
      // render loop draw it behind the opaque fade while audio decodes.
      if (!waiting) return;
      const first = prepare(shots[0]);
      if (first) {
        first.root.visible = true;
        const opening = protect('arrival', () => first.actor.sample(0));
        if (validView(opening)) rig.frame(opening, 0);
      }
      return;
    }
    let view;
    while (index < shots.length) {
      const shot = shots[index];
      if (t < shot.end) {
        const set = prepare(shot);
        if (set) {
          set.root.visible = true;
          view = protect(shot.name, () => set.actor.sample(t - shot.start));
          if (validView(view) && (shot.name !== 'kitchen' || !sites || sites.interior(view.eye))) {
            preRoll(shots[index + 1]);
            break;
          }
          release(shot);
          sets.set(shot, null);
        }
        if (shot.name === 'terminal') {
          t = Math.max(t, fallbackStart);
          view = shoulder(ctx, t, reduced);
          break;
        }
        // A missing shot takes its dialogue and captions with it.
        t = shot.end;
      }
      release(shot);
      index++;
    }
    if (!view) return skip();
    // Keep the walker's ordinary breathing idle, but avoid the random
    // overhead stretch just as the lens passes the face.
    if (shots[index].name === 'terminal') {
      const state = ctx.player._cit?.state;
      if (state !== portrait) releasePortrait();
      if (state?.calm === false) {
        portrait = state;
        state.calm = true;
      }
    }
    rig.frame(view, t);
    overlay.show(t, shots[index].name);
    sound.sync(t);
  }
  return { update, afterCamera, skip, dispose, pause };
}
