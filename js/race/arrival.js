import { START_TOD, DAY_LENGTH } from '../config.js';
import * as wallet from '../wallet.js';
import { tickets } from '../tickets.js';
import { NOON, prepareBuses, prepareRaceMap } from './traffic.js';

export const RACE_WEATHER = Object.freeze({season:'summer', weather:'clear'});

// M3 pauses the campaign at the station checkpoint. Keep the same sun too:
// a winter evening can still be broad daylight on the summer race course.
export function missionDay(choice, savedTime, solar) {
  return choice.organizerBet?.mission && Number.isFinite(savedTime) ? {hour:savedTime, solar} : null;
}

// choose() isolates career writes, but the live inventory is already mounted.
// The bag normally writes through on clear(), so detach its save first.
export function resetRaceInventory({bag,traders},footCombat,player,keepBalance=false) {
  bag.store = null;
  bag.clear();
  if (!keepBalance) wallet.reset();
  tickets.restore(null);
  footCombat?.restoreWeapons([],player);
  traders?.pocket.restore(0);
}

const noon = (START_TOD + NOON / DAY_LENGTH) % 1;
const mix = (a,b,t) => a + (b-a)*t;
export function ease(x,a=0,b=1) {
  const u = Math.max(0,Math.min(1,(x-a)/(b-a)));
  return u*u*(3-2*u);
}

// Only the sky scrubs. Signals and bus departures must never simulate
// the intervening hours. Even a start at noon catches low, raking light.
export function raceLight(from, t, reduced) {
  const day = from > .8 ? 1 : 0;
  const end = noon + day;
  if (reduced) return mix(from,end,ease(t,0,.8));
  const low = from > noon && !day ? .76 : day + .245;
  const turn = Math.abs(from-end) < .23 ? low : mix(from,end,.44);
  return mix(mix(from,turn,ease(t,0,.31)),end,ease(t,.27,.8));
}

// Write into the live climate used by sky, wind, shadows, rain and road
// materials. The summer sample must not inherit the soil's long thaw.
export function dissolve(out, from, to, t, reduced) {
  const u = ease(t,.06,.77);
  const gust = reduced ? 0 : ease(t,.03,.35)*(1-ease(t,.36,.78));
  for (const key of ['snow','autumn','spring','wet','rain','flakes','fog','soilWet','wind','cloud']) {
    out[key] = mix(from[key] ?? 0,to[key] ?? 0,u);
  }
  out.wind = mix(out.wind,1.65,gust);
  out.cloud = mix(out.cloud,.64,gust*.68);
  out.bare = t < .47 ? from.bare : to.bare;
  // Change crops once with the foliage. Each new date rebuilds the crop atlas.
  out.cropDay = t < .47 ? from.cropDay : to.cropDay;
  out.soilTime = to.soilTime;
  if (from.solar && to.solar) {
    out.solar = {};
    for (const key of Object.keys(to.solar)) out.solar[key] = mix(from.solar[key],to.solar[key],u);
  } else out.solar = u < .5 ? from.solar : to.solar;
}

export async function prepareArrival(city,buses,opponentReady=true) {
  let timer;
  try {
    const data = Promise.all([prepareRaceMap(city),prepareBuses(buses),opponentReady]);
    const timeout = new Promise(resolve => { timer = setTimeout(()=>resolve([false]),20500); });
    return (await Promise.race([data,timeout])).every(Boolean);
  } catch {
    return false; // same unranked practice as a cold start with missing tiles
  } finally { clearTimeout(timer); }
}

// Advance only on presented frames. Hold the skyline until the map is
// settled, then the headlight until the existing starter owns the camera.
export function arrivalClock(reduced, preparation, activate) {
  let ranked, active = false, t = 0, wait = 0;
  preparation.then(ok => { ranked = ok; }, () => { ranked = false; });
  return {
    get t() { return t; },
    get waiting() { return wait > .7; },
    step(seconds, ready, built=true) {
      if (!(seconds > 0)) return false;
      const dt = Math.min(seconds,.085);
      const next = Math.min(1,t+dt/(reduced ? .85 : 4.65));
      t = !active && (ranked === undefined || !built) ? Math.min(next,.46) : next;
      if (!active && t >= .47) {
        active = true;
        activate(ranked);
      }
      wait = t < next || (t===1 && !ready) ? wait+dt : 0;
      return t===1 && ready;
    },
  };
}
