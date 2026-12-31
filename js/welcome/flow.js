import { WELCOME_PHASES, welcomeState } from '../savegame.js';
import { startWelcomeRace } from './return.js';
import { soundtrack } from './film/sound.js';
import { openingTimeout, reduceMotion } from './film/cut.js';
import { campaignCard } from './campaign.js';
import { canInteract } from './activity.js';
import { createStory } from './story/controller.js';
import { trainPending } from './organizer-bet.js';
import { STATION_DROPOFF } from './station-meet.js';

// Vite expands literal globs at transform time. Node contract tests supply
// mounts directly and never evaluate Vite's macro, or import a DOM scene.
const files = import.meta.env?.MODE ? import.meta.glob([
  './film/index.js', './discovery/index.js', './kuba/index.js', './next/index.js',
]) : {};

// Start fetching alongside the world. One broken scene cannot block the rest.
export function prepareWelcome(phase = 'film', freeMode = null) {
  const modules = {};
  // A new character with realistic rules now enters through the local
  // welcome profile. Keep the same picture and music for both free slots.
  const opening = phase === 'film' && (freeMode == null || freeMode === 'start' || freeMode === 'replay');
  const reduced = opening && reduceMotion();
  for (const [file, load] of Object.entries(files)) {
    const name = file.split('/')[1];
    if (name === 'film' ? phase !== 'film' : freeMode === 'replay') continue;
    if (freeMode && name === 'discovery') continue;
    // The menu gesture has unlocked the audio context. Fetch and decode
    // alongside the city, but leave playback to the first camera frame.
    if (name === 'film') modules.filmSound = soundtrack(opening && !reduced);
    modules[name] = null;
    load().then(m => {
      if (name === 'film' && !modules.filmSound) return;
      if (name === 'film' && opening) modules.opening = m.prepareOpening(reduced);
      modules[name] = m.mount;
    }).catch(err => {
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
  const campaign = !!state;
  state ??= welcomeState({phase:free?.opening ? 'film' : 'explore'});
  const live = new Map(), failed = new Set();
  let stationPassenger;
  const phases = !campaign ? { film:['film'], explore:['next'] } : launchRace ? withMeet : stages;
  let started = false, disposed = false, leaving = false, filmTime = 0, skipTime = null;
  const filming = () => !disposed && state.phase === 'film';
  const ctx = Object.assign(host, {
    state, setPhase, finishFilm,
    startTrain() { return canInteract(ctx) && trainPending(state) && story?.select(2); },
    takeStationPassenger() {
      const passenger = stationPassenger;
      stationPassenger = null;
      return passenger;
    },
    save() {
      return campaign && !disposed && !leaving && save();
    },
    startRace(choice) {
      if (disposed || leaving || filming() || story?.active || (trainPending(state) && !choice?.live) ||
          (!choice && state.phase !== 'station')) return false;
      if (free) leaving = free.startRace(choice);
      else if (ctx.save()) leaving = startWelcomeRace(state.revision, choice, launchRace);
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
    finishingRide: { get: () => live.has('kuba') && state.phase==='station' },
    active: { get: () => started && !disposed && !leaving && !filming() && active() },
  });
  const story = campaign ? createStory(ctx, modules.story) : null;

  function remove(name) {
    const instance = live.get(name);
    live.delete(name);
    try { instance?.dispose?.(); } catch (err) { console.warn('[welcome] dispose', name, err); }
    if (name === 'film') {
      // Skipping before the module mounts must also cancel the request.
      if (!instance) {
        modules.filmSound?.dispose();
        modules.opening?.dispose();
      }
      delete modules.filmSound;
      delete modules.opening;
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
    if (!campaign || disposed || leaving || !WELCOME_PHASES.includes(phase) || phase === 'film') return;
    if (filming()) finishFilm();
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
    // The existing meet collects the walking passenger on its next update.
    for (const name of live.keys()) if (!names.includes(name)) remove(name);
    for (const name of names) {
      if (!modules[name] || live.has(name) || failed.has(name)) continue;
      try {
        const instance = name === 'film' ? modules.film(ctx, modules.filmSound, modules.opening) : modules[name](ctx);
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
    answer() {
      const kuba = live.get('kuba');
      return !!(canInteract(ctx) && kuba?.ringing && kuba.answer());
    },
    campaign() {
      if (!campaign || disposed || leaving || filming()) return null;
      if (story?.active) return { stage:'done', continuation:story.card() };
      const card = campaignCard(ctx, live.get('kuba'));
      if (card.stage === 'train' || card.stage === 'race' || card.stage === 'done') {
        card.train = () => story.select(2);
        card.trainDone = state.next.transfer === 'done';
        card.returning = state.next.transfer === 'drive' || !!state.next.trainReturn;
        if (card.stage === 'train') card.action = card.train;
      }
      if (card.stage === 'done') card.continuation = story.card();
      return card;
    },
    get marker() {
      if (story?.active) return story.marker;
      const trip = live.get('kuba');
      if (!trip || leaving || state.phase !== 'kuba') return null;
      const riding = state.kuba.picked && !trip.waitingForReboard;
      const dest = riding ? STATION_DROPOFF : trip.target?.();
      return dest && { ...dest, kind:'story', label:trip.waitingInCar ? 'Auto s Kubou' :
        riding ? 'Kuba · výstup na parkovišti' : 'Kuba · vyzvednutí', rim:false };
    },
    startRace:ctx.startRace,
    update(dt, seconds = dt) {
      if (disposed || leaving || !ready()) return;
      if (!started) {
        started = true;
        // A reload mid-film resumes at the station with control.
        if (filming() && !free) ctx.save();
        if (skipTime != null) finishFilm();
        if (disposed) return;
      }
      if (filming()) {
        filmTime += seconds;
        // The long cut includes independent media and live scene clocks.
        // Hidden time never consumes the budget of either version.
        const limit = modules.opening && !modules.opening.reduced ? openingTimeout : 90;
        if (filmTime > limit || (skipTime != null && filmTime - skipTime > 1.5) ||
            (!live.has('film') && (modules.film === undefined || filmTime > 5))) finishFilm();
        else if (!live.has('film') && (!ctx.loanCar || !ctx.trains) && filmTime < 4) return;
      } else if (ctx.active) state.elapsed += seconds;
      if (disposed) return;
      const inStory = story?.active;
      if (inStory) {
        // A mission can use the same car park as the organizer. Only one
        // scene may own its E prompt, passengers and camera at a time.
        if (trainPending(state) && state.next.transfer==='train' && live.has('next'))
          stationPassenger = live.get('next').takePassenger?.();
        for (const name of live.keys()) remove(name);
        if (stationPassenger && ctx.active) stationPassenger.update(dt,false);
      }
      // An ended mission may still be waiting for the driver to step out.
      story?.update(dt);
      if (inStory) return;
      ctx.takeStationPassenger()?.dispose();
      mount();
      call('update', dt);
    },
    afterCamera(dt) {
      if (ready()) {
        if (story?.active) story.afterCamera(dt);
        else call('afterCamera', dt);
      }
    },
    presented() { if (filming() && ready()) call('presented'); },
    use() { return canInteract(ctx) && (story?.active ? story.use() : call('use')); },
    skip() {
      if (!filming() || skipTime != null || (!started && !free)) return;
      skipTime = filmTime;
      if (!started) return remove('film');
      if (live.get('film')?.skip) call('skip');
      else finishFilm();
    },
    dispose() {
      if (disposed) return;
      const release = filming();
      disposed = true;
      story?.dispose();
      ctx.takeStationPassenger()?.dispose();
      for (const name of live.keys()) remove(name);
      if (modules.filmSound || modules.opening) remove('film');
      if (release) cinema(false);
    },
  };
}
