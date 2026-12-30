import { beginChallenge } from './state.js';
import { createRace, matchesCar, validRun } from './race.js';
import { CARS, gap } from '../routes/validation.js';

// The room controls its own environment. A course can require those settings,
// but receiving or accepting a challenge must never change the world.
export function worldMatches(route, room) {
  const r = route.rules;
  if (!room) return r.weather === 'auto' && r.hour === null && r.traffic && r.police;
  const s = room.settings;
  return room.region === route.region && !!s && (r.weather === 'auto' || r.weather === s.weather) &&
    (r.hour === null || r.hour === s.hour) && s.traffic === r.traffic && s.police === r.police;
}

export function startError(ctx, route, room) {
  if (!ctx.profileKey() || ctx.signal.aborted || ctx.graphicsApi !== 'webgpu' ||
      ctx.regionId() !== route.region) return 'Zkontroluj profil, region a WebGPU.';
  if (ctx.isBusy({ except: 'challenges' }) || ctx.inInterior?.()) return 'Nejdřív dokonči současnou aktivitu.';
  if (!worldMatches(route, room)) return 'Pravidla vyžadují odpovídající soukromý svět.';
  if (ctx.worldMap?.followUid) return 'Nejdřív na mapě ukonči sledování hráče.';
  const { car } = ctx.game;
  if (!car || ctx.player.inCar !== car || ctx.player.seat !== 0 || ctx.player.exiting || ctx.player.doorAnim ||
      car.armourKind || !matchesCar(route, car.kind)) {
    return route.rules.car === 'any' ? 'Nejdřív usedni za volant auta.' : 'Potřebuješ řídit ' + CARS[route.rules.car] + '.';
  }
  return '';
}

export function personalBests(ctx) {
  // Include all gates and rules. A foreign route can reuse somebody else's id.
  const key = route => 'atc:challenges:v1:' + JSON.stringify([
    ctx.profileKey(), ctx.account()?.uid ?? null, route,
  ]);
  return {
    load(route) {
      if (!ctx.profileKey()) return null;
      try {
        const run = JSON.parse(localStorage.getItem(key(route)));
        return validRun(route, run) ? run : null;
      } catch { return null; }
    },
    save(route, run) {
      if (!ctx.profileKey() || !validRun(route, run)) return false;
      try {
        const previous = this.load(route);
        if (!previous || run.ms < previous.ms) localStorage.setItem(key(route), JSON.stringify(run));
        return true;
      } catch { return false; }
    },
  };
}

export function startSession(ctx, route, ghost, room, makeView, finish) {
  const problem = startError(ctx, route, room);
  if (problem) throw Error(problem);
  const release = beginChallenge();
  if (!release) throw Error('Už jedeš jinou výzvu.');
  const race = createRace(route, ghost);
  const map = ctx.worldMap, before = map?.waypoint;
  const profile = ctx.profileKey(), driver = ctx.game.car;
  let pin, gate = -1, view, stopped = false;

  function stop(reason, notify = true) {
    if (stopped) return;
    stopped = true;
    release();
    try {
      if (pin && pin === map?.waypoint && !map.followUid) map.setWaypoint(before?.x ?? null, before?.z);
    } finally {
      view?.dispose();
      if (notify) finish(reason, race.result, race.delta);
    }
  }
  function show() {
    const target = route.points[race.next];
    if (gate !== race.next) {
      gate = race.next;
      if (map && (!pin || map.waypoint === pin)) {
        map.setWaypoint(target.x, target.z);
        pin = map.waypoint;
      }
    }
    view.update(race, target, gap(target, driver), driver);
  }
  try {
    view = makeView(ctx, route, ghost);
    show();
  } catch (error) { stop('', false); throw error; }
  return {
    stop,
    roomChanged(next) {
      if (next?.id !== room?.id || !worldMatches(route, next)) stop('Svět nebo pravidla se změnily.');
    },
    step(dt) {
      if (stopped) return;
      if (ctx.profileKey() !== profile || ctx.signal.aborted) return stop('', false);
      if (ctx.game.car !== driver || ctx.player.inCar !== driver || ctx.player.seat !== 0 ||
          ctx.player.exiting || ctx.isBusy({ except: 'challenges' }) || ctx.graphicsApi !== 'webgpu')
        return stop('Výzva přerušena. Zkus ji znovu z mobilu.');
      race.step(dt, driver);
      if (race.error || race.result) return stop(race.error);
      show();
    },
  };
}
