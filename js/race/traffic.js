// One Monday at noon for the lifetime of this course version. Picking the
// nearest noon would change both the day of the week and every trip seed.
import { DAY_LENGTH, START_TOD } from '../config.js';
import { setRaceTime } from '../worldclock.js';
import { WORLD } from '../worldsettings.js';
import { trafficTimeK } from '../dayrhythm.js';
import { START, FINISH } from '../../server-city/races/course.js';

export const NOON = (7 + .5 - START_TOD) * DAY_LENGTH;
const STEP_MS = 50; // Traffic integrates at 20 Hz.

// Both sides of the station are loaded by boot. Bring in the roads just
// east of Lidl too, before routing any trips. A phone streams a shorter
// distance than a desktop, and a retry already has these tiles in memory.
export async function prepareRaceMap(city) {
  if (!city.tileAt) return false;
  const east = Math.ceil(FINISH.x / city.tile);
  await city.ensureTiles(east * city.tile, 0);
  for (let x = -1; x <= east; x++) {
    for (const z of [-1, 0]) if (city.tileAt(x, z)?.state !== 2) return false;
  }
  return true;
}

// Download the same timetables before the first sweep, including for a
// challenger opening a cold cache. Missing route data means practice only.
export async function prepareBuses(buses) {
  const real = buses.real;
  const urls = new Set([START, FINISH].flatMap(p => real.city.routeFilesNear(p.x, p.z, 4000)));
  try {
    if (!urls.size) return false;
    const signal = AbortSignal.timeout(20000);
    const files = await Promise.all([...urls].sort().map(async url => [url, await real.load(url, signal)]));
    for (const [url, file] of files) real.addFile(url, file);
    return true;
  } catch {
    return false;
  }
}

// The race clock is held at zero until GO. Replay whole simulation steps
// even on slow displays. The ghost is a scene object and never an actor.
export function raceTraffic(traffic, life, parking, blockers) {
  let tick;
  function reset() {
    setRaceTime(NOON);
    traffic.resetTrips();
    life.buses.resetRace();
    life.kerb?.resetRace();
    parking.resetRace();
    tick = -1;
  }
  function advance(ms, car) {
    const end = Math.floor(ms / STEP_MS);
    // Don't replay minutes of background-tab time in a single frame.
    // A gap over 5 s already invalidates the run in validTrace.
    if (end - tick > 100) tick = end - 1;
    while (tick < end) {
      tick++;
      const dt = tick ? STEP_MS / 1000 : 0;
      const seconds = NOON + tick * STEP_MS / 1000;
      setRaceTime(seconds);
      // The campaign HUD may still show night. Keep the course reproducible.
      const hour = (START_TOD + seconds / DAY_LENGTH) % 1;
      parking.update(dt, car, hour, car);
      if (life.kerb) life.kerb.reserved = car;
      life.update(dt, car, hour);
      // The graphics preset, screen aspect and looking behind must not
      // decide which cars are admitted into the simulation.
      traffic.setViewer({ x:car.x, z:car.z, dirX:-Math.sin(car.heading), dirZ:-Math.cos(car.heading) });
      traffic.blockers = blockers();
      traffic.maxCars = Math.round(WORLD.traffic * trafficTimeK(hour) * life.trafficK());
      traffic.update(dt, car, car);
    }
    setRaceTime(NOON + ms / 1000);
    if (ms % STEP_MS) traffic.present(NOON + ms / 1000, car);
  }
  // The organizer belongs to Vehicles, outside the recyclable ambient fleet.
  return {reset, advance, flow:traffic, get cars() { return traffic.cars; }};
}
