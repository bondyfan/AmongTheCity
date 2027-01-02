import { Group } from 'three';
import { shots as originalShots, freeShots, byName, inserts, hockey, filmEnd, fallbackStart } from './cut.js';
import { lens, shoulder, validView } from './lens.js';
import { lead } from './terminal/sweep.js';
import { rehearsal } from './rehearsal.js';

function protect(name, fn) {
  try { return fn(); }
  catch (error) { console.warn('[welcome film]', name, error); }
}

export function direct(ctx, factories, { mobile, reduced, sound, overlay, now, sites, opening }) {
  // The station is south (+Z). Set the live on-foot rig once, after the
  // loan car has parked, so the final orbit and a skip both face the city.
  ctx.player.heading = 0;
  if (ctx.player.mesh) ctx.player.mesh.rotation.y = 0;
  ctx.camReset?.();
  const rig = lens(ctx.camera, !!opening);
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
  const stationOnly = !!opening?.reel;
  const warm = opening && !stationOnly ? rehearsal({ ctx, mobile, prepare, release, rig, sites, approach }) : null;
  const extended = !!opening && !reduced;
  // A buffered reel gives us 8.7 seconds to prepare the voices. Prepare
  // the arrival view under the loading cover even on a slow connection.
  const videoFirst = mobile && extended && !!protect('montage', () => opening.montage?.ready?.(0));
  let holdWorld = videoFirst;
  let dialoguePending = !stationOnly && mobile && extended;
  function prepareDialogue() {
    if (!dialoguePending) return;
    dialoguePending = false;
    sound.prepareDialogue?.();
  }
  if (!videoFirst) prepareDialogue();
  const shots = stationOnly ? [byName.street, byName.terminal] : extended ? freeShots : originalShots;
  if (stationOnly) t = byName.street.start;
  const shown = new Set();
  let scoreStarted = stationOnly, paused = false, resumeScore = stationOnly, cue;
  function pictureReady() {
    if (closed || paused || !extended) return;
    if (!scoreStarted) {
      scoreStarted = true;
      protect('score', () => sound.startScore?.());
      prepareDialogue();
    } else if (resumeScore) {
      resumeScore = false;
      protect('score resume', () => sound.resumeScore?.());
    }
  }
  // An actor can be sampled for rehearsal or several physics steps without
  // a render. Only flush the last camera's cue after an actual world draw.
  function presented() {
    if (closed || paused || !cue) return;
    const play = cue;
    cue = null;
    if (ctx.openingPicture?.(false) === false) return;
    pictureReady();
    play();
  }
  let previous;
  let priming = !!warm && !mobile, cursor = 0, insert, flightRoot, flights;
  if (stationOnly) cursor = inserts.findIndex(cut => cut.name === 'station');
  let centrePending = !stationOnly && mobile && extended, centre, centreProgress = 0;
  let platformPending = mobile && extended;
  function prepareCentre(progress) {
    if (!mobile || !extended || (!centrePending && progress <= centreProgress)) return;
    centreProgress = Math.min(1, progress);
    if (centrePending) {
      centrePending = false;
      centre = sites?.prepareCentre?.(progress < 1);
    }
    centre?.advance?.(centreProgress);
  }
  const preparedFlights = new Set();
  function approach(name, target) {
    prepareFlight(name);
    const view = name === 'window' ? flights?.sample(name, .83, target, null)
      : name === 'station' ? flights?.sample(name,.4,prepare(byName.street)?.actor.sample(4.5),target)
      : flights?.sample(name, 0, null, target);
    if (validView(view)) return {view, root:flightRoot};
  }
  function prepareFlight(name) {
    if (!opening?.createFlights || reduced || preparedFlights.has(name)) return;
    preparedFlights.add(name);
    if (!flightRoot) {
      flightRoot = new Group();
      flightRoot.name = 'welcome-film/flights';
      flightRoot.visible = false;
      ctx.scene.add(flightRoot);
      flights = protect('flights', () => opening.createFlights({ ctx, root: flightRoot, mobile, reduced, ground }));
    }
    protect(name, () => flights?.prepare(name));
  }
  function release(shot) {
    shot = byName[shot.name];
    const set = sets.get(shot);
    if (shot.name === 'miru' && t >= shot.end && sets.has(shot)) sites?.releaseCentre?.();
    sets.delete(shot);
    if (!set) return;
    if (shot.name === 'kitchen') protect('lighting', () => sites?.leave());
    set.root.removeFromParent();
    protect(shot.name, () => set.actor.dispose?.());
  }
  function prepare(shot) {
    // The short edit only changes source times. Share the rehearsed set.
    shot = byName[shot.name];
    const prepared = sets.get(shot);
    if (prepared || (prepared === null && t < shot.start)) return prepared;
    const make = factories[shot.name];
    if (centrePending && shot === byName.kitchen) sites?.prepareYard?.();
    if (!make || (sites && !protect(shot.name, () => sites.ready(shot.name)))) return null;
    const root = new Group();
    root.name = 'welcome-film/' + shot.name;
    root.visible = false;
    ctx.scene.add(root);
    const actor = protect(shot.name, () => make({ ctx, root, mobile, reduced, ground, extended }));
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
    if (extended) {
      for (const cut of inserts) {
        if (!cut.name || cut.after !== shots[index].name || t < cut.at - 4) continue;
        if (cut.feature) prepare(cut);
        else if (cut !== hockey) prepareFlight(cut.name);
      }
    }
    if (!next || t < next.start - next.lead) return;
    // Even a readiness check streams the full square. Wait for the
    // second video, once the apartment and window are out of frame.
    if (centrePending && next === byName.palac) return;
    const set = prepare(next);
    // A flat missing during the covered frames may arrive during the train.
    if (next.name !== 'kitchen' || !set || set.posed || t < next.start - (opening ? 2 : .23)) return;
    set.posed = true;
    if (!validView(protect(next.name, () => set.actor.sample(0)))) {
      // Discard incomplete furniture and allow a fresh lookup at the cut.
      release(next);
      sets.set(next, null);
    }
  }
  function begin(cut) {
    const { chapter, name, from, to } = cut;
    if (chapter != null) {
      const movie = opening.montage;
      if (mobile && chapter === 1) sites?.releaseYard?.();
      const playing = protect('montage', () => movie?.play(chapter, () => {
        if (closed || paused) return;
        if (mobile && !scoreStarted && overlay.videoVisible?.() === false) return;
        if (ctx.openingPicture?.(true) === false) return;
        pictureReady();
      }));
      if (chapter < 2) protect('cue', () => movie?.prepare(chapter + 1));
      if (!playing) {
        if (chapter === 0) prepareDialogue();
        if (chapter === 1) prepareCentre(0);
        if (mobile && chapter === 2) protect('decoder', () => movie?.dispose?.());
        return;
      }
      if (chapter === 1) release(byName.kitchen);
      if (mobile && chapter > 0) ctx.releaseFilmView?.();
      sound.pause();
      overlay.insert('montage-' + chapter, true);
      return { cut, elapsed: 0 };
    }
    if (cut === hockey) {
      const room = prepare(byName.kitchen);
      if (room) return { cut, elapsed: 0, room };
      return;
    }
    if (mobile && name === 'window' && !protect('montage', () => opening.montage?.ready?.(1))) {
      // Re-cue a detached decoder before the live camera reaches the cat.
      protect('cue', () => opening.montage?.prepare(1));
      sites?.prepareYard?.()?.prepareDoors();
    }
    const scene = cut.feature && prepare(cut);
    if (cut.feature) {
      if (!scene && cut === byName.pursuit) sites?.releaseJunction?.();
      if (!scene) return;
    } else {
      prepareFlight(name);
      if (!flights) return;
    }
    const outgoing = from && sets.get(byName[from]);
    if (!scene && from && !outgoing?.root.visible) return;
    const incoming = to && prepare(byName[to]);
    const first = outgoing?.root.visible ?
      protect(from, () => outgoing.actor.sample(shots[index].end - shots[index].start)) : null;
    const last = name === 'station' && incoming?.view ? incoming.view
      : to ? protect(to, () => incoming?.actor.sample(0)) : null;
    if (!scene && ((from && !validView(first)) || (to && !validView(last)))) return;
    return { cut, elapsed: 0, scene, first: validView(first) ? first : null,
      last: validView(last) ? last : null, incoming };
  }
  function finishInsert() {
    if (insert.cut.chapter === 1) prepareCentre(0);
    if (insert.cut.chapter === 0 && !scoreStarted) prepareDialogue();
    if (insert.cut === byName.pursuit) sites?.releaseJunction?.();
    if (insert.cut.name === 'window') flights?.endWindow?.();
    if (insert.scene) release(insert.cut);
    else if (insert.cut.chapter != null) {
      warm.end();
      // No more video after the title. Drop its decoder, blob and mix
      // before the station and the first playable frame share the device.
      if (mobile && insert.cut.chapter === 2) protect('decoder', () => opening.montage?.dispose?.());
    }
    else if (flightRoot) flightRoot.visible = false;
    insert = null;
  }
  function betweenShots() {
    if (!extended) return false;
    const due = cut => cut && (cut.at === 0 ||
      (cut.after === shots[index].name && t >= shots[index].end));
    while (insert || due(inserts[cursor])) {
      if (!insert) {
        const cut = inserts[cursor++];
        insert = begin(cut);
        if (!insert) continue;
        // Carry the subframe remainder across both sound marks of the orbit.
        if (cut.name === 'station') insert.elapsed = Math.max(0,t-cut.at);
        t = cut.at || .001;
      }
      const { cut, elapsed, scene, first, last, incoming, room } = insert;
      if (cut.chapter != null) {
        if (mobile && cut.chapter === 0 && (holdWorld || !scoreStarted)) return true;
        if (cut.chapter === 1 && elapsed >= .6)
          prepareCentre((elapsed - .6) / (cut.duration * .55));
        if (mobile && cut.chapter > 0) return true;
        protect('rehearsal', () => warm.underVideo(cut.chapter, elapsed, previous));
        return true;
      }
      if (room) room.root.visible = true;
      const view = protect(cut.name, () => {
        if (room) return room.actor.sample(elapsed - cut.duration);
        if (scene) return scene.actor.sample(elapsed, first, last);
        return flights.sample(cut.name, elapsed / cut.duration, first, last);
      });
      if (validView(view)) {
        if (!shown.has(cut.name)) {
          shown.add(cut.name);
          sound.pause();
          overlay.insert(cut.name, false);
          if (scene && cut.from) release(byName[cut.from]);
        }
        if (room) {
          overlay.cheer?.(elapsed);
          if (view.room) sites?.interior(view.room);
        } else if (scene) {
          scene.root.visible = true;
          if (cut === byName.cigarette) sites?.paving?.(false);
          // Let the woman walk into the outgoing frame before the camera
          // passes to her. Keep the original time-zero mark for the lens.
          if (cut === byName.cigarette && incoming && elapsed >= cut.duration - .65) {
            const step = protect('miru', () => incoming.actor.sample(elapsed - cut.duration));
            incoming.root.visible = validView(step);
          }
        } else {
          flightRoot.visible = true;
          if (cut.name === 'station') {
            const street = sets.get(byName.street);
            if (street) protect('street', () => street.actor.sample(4.5 + elapsed));
          }
          if (incoming) {
            // Move the bus and boarding cast under the arriving camera.
            if (cut.name === 'station')
              protect('terminal', () => incoming.actor.sample(elapsed - cut.duration));
            incoming.root.visible = true;
          }
        }
        // The eye is already outside, but the subject is still in the lit
        // room. Keep its lighting and initial depth range through the turn.
        const byWindow = cut.name === 'window';
        if (byWindow && !view.interior && elapsed > cut.duration * .2) sites?.leave();
        cue = () => protect('insert audio', () => sound.syncInsert?.(cut.name, elapsed));
        // The stop and the kitchen share a dialogue boundary but their
        // sight lines differ by 230 m. Select the destination's lens.
        const time = cut.name === 'island' ? byName.pernerka.start
          : byWindow && !view.far ? byName.kitchen.start : t;
        previous = { view, time };
        rig.frame(view, time);
        if (byWindow || cut === byName.pursuit) sites?.detailCars?.();
        return true;
      }
      finishInsert();
    }
    return false;
  }
  function dispose() {
    if (closed) return;
    closed = true;
    cue = null;
    releasePortrait();
    rig.restore();
    protect('montage', () => opening?.dispose());
    protect('flights', () => flights?.dispose());
    flightRoot?.removeFromParent();
    warm?.dispose();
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
    if (closed || paused) return;
    paused = true;
    resumeScore = scoreStarted;
    cue = null;
    last = null;
    sound.pause();
    if (scoreStarted) protect('score pause', () => sound.pauseScore?.());
    protect('pause', () => opening?.montage?.pause());
  }
  function update(dt) {
    if (closed) return;
    paused = false;
    cue = null;
    rig.restore();
    // The kitchen is held until the end of the drill in the free cut.
    warm?.advance(extended && (shots[index].name === 'pernerka' || shots[index].name === 'mason')
      ? byName.arrival.end : t);
    if (priming) return;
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
    if (insert) {
      insert.elapsed += step;
      if (insert.cut.chapter != null) {
        const active = protect('montage', () => opening.montage.update(step));
        if (active && insert.elapsed < insert.cut.duration + 3) return;
        if (active !== false) protect('decoder', () => opening.montage.dispose?.());
      } else {
        if (insert.elapsed < insert.cut.duration) return;
        if (insert.cut === hockey || insert.cut.name === 'station') t += insert.elapsed - insert.cut.duration;
      }
      finishInsert();
      return;
    }
    if (t === 0) {
      // Decode under the existing cover. Don't spend film time or skip the
      // opening sound while waiting. A slow connection can still join later.
      const delay = waiting + step;
      if ((delay < .35 && sound.pending?.(videoFirst)) ||
          (delay < .75 && (factories.arrival === null || (sites && !sites.ready('arrival'))))) {
        waiting = delay;
        return;
      }
    }
    t += t === 0 && waiting ? Math.min(step, .001) : step;
    if (t >= filmEnd - 1e-8) skip();
  }
  // Sample only the incoming view under a mobile cover. The visible
  // actor will resume on the regular film clock when the reel ends.
  function firstView(shot = shots[0]) {
    const first = prepare(shot);
    if (!first) return;
    const visible = first.root.visible;
    first.root.visible = true;
    const view = protect(shot.name, () => first.actor.sample(0));
    if (!validView(view)) {
      first.root.visible = visible;
      return;
    }
    rig.frame(view, shot.start);
    return rig.restore;
  }
  function afterCamera() {
    if (closed) return;
    if (priming) {
      // Build the animal and yard on a dedicated covered frame, never
      // during the children's dialogue, even when video is unavailable.
      if (extended && opening.createFlights && !preparedFlights.has('window')) {
        prepareFlight('window');
        return;
      }
      priming = !!protect('prime', warm.prime);
      if (!priming) waiting = .001;
      return;
    }
    if (warm && !cursor && !previous) warm.end();
    if (t === 0) {
      // The first aerial view can stall a cold renderer. Let the normal
      // render loop draw it behind the opaque fade while audio decodes.
      if (!waiting || videoFirst) return;
      firstView();
      return;
    }
    let view;
    while (index < shots.length) {
      if (betweenShots()) return;
      const shot = shots[index];
      // A missing or truncated chapter still gets the same route. Spread
      // the outstanding blocks over live frames instead of a single cut.
      if (centre && centreProgress < 1 && shot === byName.palac)
        prepareCentre((t - shot.start) / 2);
      if (t < shot.end) {
        const set = prepare(shot);
        if (set) {
          set.root.visible = true;
          view = protect(shot.name, () => set.actor.sample(t - shot.start));
          if (validView(view) && (shot.name !== 'kitchen' || !sites || sites.interior(view.room ?? view.target))) {
            if (extended && shot === byName.street) {
              // Both groups share the island from the first line of dialogue.
              const platform = prepare(byName.terminal);
              if (platform) {
                platform.view = protect('terminal', () => platform.actor.sample(t-shot.start-lead));
                platform.root.visible = validView(platform.view);
              }
            }
            preRoll(shots[index + 1]);
            break;
          }
          release(shot);
          sets.set(byName[shot.name], null);
        }
        if (shot.name === 'terminal') {
          t = Math.max(t, fallbackStart);
          view = shoulder(ctx, t, reduced);
          break;
        }
        // A missing shot takes its dialogue and captions with it.
        t = shot.end;
        continue; // Its following inserts can still play without this actor.
      }
      release(shot);
      const overrun = Math.max(0, t - shot.end);
      index++;
      if (extended && index < shots.length) t = shots[index].start + overrun;
    }
    if (!view) return skip();
    // Keep the walker's ordinary breathing idle, but avoid the random
    // overhead stretch just as the lens passes the face.
    if (shots[index].name === 'terminal') {
      // The sweep opens the horizon at 7.5 s. Retire only old views
      // behind the camera before that turn, never at the handoff.
      const local = t - byName.terminal.start;
      if (platformPending && local >= 6.5 && local < 7.5) {
        platformPending = false;
        ctx.releaseFilmView?.(30);
      }
      const state = ctx.player._cit?.state;
      if (state !== portrait) releasePortrait();
      if (state?.calm === false) {
        portrait = state;
        state.calm = true;
      }
    }
    if (shots[index] === byName.miru) sites?.paving?.(false);
    if (opening) previous = { view, time: t };
    rig.frame(view, t);
    const time = t;
    if (overlay.show(time, shots[index].name, extended) !== false) cue = () => sound.sync(time);
  }
  return {
    update, afterCamera, presented, skip, dispose, pause,
    primeOpening() {
      if (stationOnly && !closed) {
        prepare(byName.terminal);
        return firstView(byName.street);
      }
      if (!mobile || !extended || closed || cursor || t) return;
      const restore = firstView();
      if (restore) holdWorld = true;
      return restore;
    },
    primeCut() {
      if (!mobile || closed || !insert?.cut.chapter || insert.prepared) return;
      // Let the decoder present its first pictures and the city stream
      // the new cells. A missing set can become ready on a later tick.
      if (insert.elapsed < insert.cut.duration / 5) return;
      const restore = firstView(insert.cut.chapter === 1 ? byName.palac : byName.street);
      if (restore) insert.prepared = true;
      return restore;
    },
    get coversWorld() {
      const chapter = insert?.cut.chapter;
      return !closed && (chapter === 0 ? holdWorld : mobile && chapter > 0);
    },
  };
}
