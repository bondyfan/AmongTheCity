import { WELCOME_PHASES, welcomeState } from '../savegame.js';
import { startWelcomeRace } from './return.js';
import { soundtrack } from './film/sound.js';

// Vite expands literal globs at transform time. Node contract tests supply
// mounts directly and never evaluate Vite's macro, or import a DOM scene.
const files = import.meta.env?.MODE ? import.meta.glob([
  './film/index.js', './discovery/index.js', './kuba/index.js', './next/index.js',
]) : {};

// Start fetching alongside the world. One broken scene cannot block the rest.
export function prepareWelcome(phase = 'film', freeMode = null) {
  const modules = {};
  for (const [file, load] of Object.entries(files)) {
    const name = file.split('/')[1];
    if (name === 'film' ? phase !== 'film' : freeMode && (freeMode === 'replay' || name !== 'next')) continue;
    // The menu gesture has unlocked the audio context. Fetch and decode
    // alongside the city, but leave playback to the first camera frame.
    if (name === 'film') modules.filmSound = soundtrack();
    modules[name] = null;
    load().then(m => { modules[name] = m.mount; }, err => {
      console.warn('[welcome]', name, err);
      delete modules[name];
    });
  }
  return modules;
}

const stages = {
  film: ['film'], explore: ['discovery', 'kuba'], kuba: ['kuba'],
  station: ['next'], life: ['next'],
};
// In-world activities coexist with the call. Keep the ringing phone's
// interaction ahead of the greeter when both are in reach.
const withMeet = {...stages, explore:[...stages.explore,'next'], kuba:['kuba','next']};

/** host is the live careerHost, including its accessors. */
export function createWelcome(host, { state, modules, ready, active, cinema, save, launchRace, free }) {
  // Ordinary free play shares the director and the organizer. Never attach
  // a phone call, mission rewards or a welcome revision to its saved game.
  if (free) state = welcomeState({phase:free.opening ? 'film' : 'explore'});
  const live = new Map(), failed = new Set();
  const phases = free ? { film:['film'], explore:['next'] } : launchRace ? withMeet : stages;
  let started = false, disposed = false, leaving = false, filmTime = 0, skipTime = null;
  let beforeStation;
  const filming = () => !disposed && state.phase === 'film';
  const ctx = Object.assign(host, {
    state, setPhase, finishFilm,
    save() {
      beforeStation = null;
      return !free && !disposed && !leaving && save();
    },
    startRace(choice) {
      if (disposed || leaving || filming() || (!choice && state.phase !== 'station')) return false;
      if (free) {
        leaving = free.startRace(choice);
        return leaving;
      }
      // Older meet panels select station immediately before handing over.
      // Save the original free-play phase, including an unanswered call.
      if (choice && beforeStation) {
        state.phase = beforeStation.phase;
        if (beforeStation.passed !== undefined) state.next.passed = beforeStation.passed;
      }
      if (!ctx.save()) return false;
      leaving = true;
      leaving = startWelcomeRace(state.revision, choice, launchRace);
      if (leaving && choice) {
        remove('kuba');
        remove('discovery');
      }
      return leaving;
    },
  });
  Object.defineProperties(ctx, {
    elapsed: { get: () => state.elapsed },
    phase: { get: () => state.phase },
    active: { get: () => started && !disposed && !leaving && !filming() && active() },
  });

  function remove(name) {
    const instance = live.get(name);
    live.delete(name);
    try { instance?.dispose?.(); } catch (err) { console.warn('[welcome] dispose', name, err); }
    if (name === 'film' && modules.filmSound) {
      // Skipping before the module mounts must also cancel the request.
      if (!instance) modules.filmSound.dispose();
      delete modules.filmSound;
    }
  }

  function finishFilm() {
    if (!filming()) return;
    state.phase = 'explore';
    remove('film');
    cinema(false);
    ctx.camReset();
    if (free) {
      disposed = free.opening === 'replay';
      free.finish();
      return;
    }
    ctx.save();
  }

  function setPhase(phase) {
    if (free || disposed || leaving || !WELCOME_PHASES.includes(phase) || phase === 'film') return;
    if (filming()) finishFilm();
    beforeStation = phase === 'station' ? {phase:state.phase,passed:state.next.passed} : null;
    state.phase = phase;
    // Reconcile instances on the next step, outside the caller's callback.
  }

  function fail(name, err) {
    console.warn('[welcome]', name, err);
    failed.add(name);
    remove(name);
    if (name === 'film') finishFilm();
  }

  function mount() {
    const names = phases[state.phase];
    // Re-mount the meet after Kuba leaves the car. His disposal hands
    // the walking passenger to the next mount in this same update.
    if (state.phase==='station' && live.has('kuba') && state.kuba.outcome==='delivered') remove('next');
    for (const name of live.keys()) if (!names.includes(name)) remove(name);
    for (const name of names) {
      if (!modules[name] || live.has(name) || failed.has(name)) continue;
      try {
        const instance = name === 'film' ? modules.film(ctx, modules.filmSound) : modules[name](ctx);
        live.set(name, instance);
        if (!phases[state.phase].includes(name)) remove(name);
        else if (name === 'film' && !instance?.update && !instance?.afterCamera) finishFilm();
      } catch (err) { fail(name, err); }
    }
  }

  function call(method, dt) {
    if (!started || disposed || leaving) return false;
    for (const [name, instance] of live) {
      if (!phases[state.phase].includes(name)) continue;
      try {
        if (instance?.[method]?.(dt) === true && method === 'use') return true;
      } catch (err) { fail(name, err); }
    }
    return false;
  }

  if (filming()) cinema(true);
  return {
    get filming() { return filming(); },
    startRace:ctx.startRace,
    update(dt, seconds = dt) {
      if (disposed || leaving || !ready()) return;
      if (!started) {
        started = true;
        // A reload mid-film resumes at the station with control.
        if (filming() && !free) ctx.save();
      }
      if (filming()) {
        filmTime += seconds;
        if (filmTime > 90 || (skipTime != null && filmTime - skipTime > 1.5) ||
            (!live.has('film') && (modules.film === undefined || filmTime > 5))) finishFilm();
        else if (!live.has('film') && (!ctx.loanCar || !ctx.trains) && filmTime < 4) return;
      } else if (ctx.active) state.elapsed += seconds;
      if (disposed) return;
      mount();
      call('update', dt);
    },
    afterCamera(dt) { if (ready()) call('afterCamera', dt); },
    use() { return ctx.active && call('use'); },
    skip() {
      if (!filming() || !started || skipTime != null) return;
      skipTime = filmTime;
      if (live.get('film')?.skip) call('skip');
      else finishFilm();
    },
    dispose() {
      if (disposed) return;
      const release = filming();
      disposed = true;
      for (const name of live.keys()) remove(name);
      if (modules.filmSound) remove('film');
      if (release) cinema(false);
    },
  };
}
