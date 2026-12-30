// Time is measured in the same seconds as driveStep. A replay row contains
// [ms, x dm, z dm, y dm, yaw mrad, gate index or -1 for a regular sample].
export const RADIUS = 8;
export const LIMIT = 60 * 60 * 1000;
const INTERVAL = 250;
const CARS = new Set(['octavia', 'fabia', 'bmw', 'mercedes', 'tesla', 'roadster',
  'van', 'truck', 'semi', 'bus', 'trolleybus', 'octaviaCombi', 'golf4', 'picasso',
  'ranger', 'rx7', 'silvia', 'miniHatch', 'compactSUV', 'short4x4']);
const deltaAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const gap = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);

export function matchesCar(route, kind) {
  return CARS.has(kind) && (route.rules.car === 'any' || route.rules.car === kind);
}

export function formatTime(ms) {
  const pad = (x, n = 2) => String(x).padStart(n, '0');
  return Math.floor(ms / 60000) + ':' + pad(Math.floor(ms / 1000) % 60) + ',' + pad(Math.floor(ms) % 1000, 3);
}
export function difference(ms) {
  return (ms > 0 ? '+' : ms < 0 ? '−' : '±') + (Math.abs(ms) / 1000).toFixed(3).replace('.', ',') + ' s';
}

// Check untrusted replays independently of the live race, on both client and
// server. A plausible trace proves neither the driver's identity nor a record.
export function validRun(route, run) {
  if (!run || Object.keys(run).length !== 3 || !matchesCar(route, run.kind) ||
      !Number.isSafeInteger(run.ms) || run.ms < 1 || run.ms > LIMIT) return false;
  const { rows } = run, { points } = route;
  if (!Array.isArray(rows) || rows.length < points.length ||
      rows.length > Math.floor(run.ms / INTERVAL) + points.length) return false;
  let next = 0, travelled = 0, prev;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 6) return false;
    for (let i = 0; i < 6; i++) if (!Number.isSafeInteger(row[i])) return false;
    const [ms, x, z, y, h, marker] = row;
    if (ms < 0 || ms > run.ms || Math.abs(x) > 20000000 || Math.abs(z) > 20000000 ||
        y < -10000 || y > 100000 || Math.abs(h) > 3142) return false;
    if (prev) {
      const dt = ms - prev[0], step = Math.hypot(x - prev[1], z - prev[2]) / 10;
      travelled += step;
      if (dt <= 0 || dt > INTERVAL + 250 || (marker === -1 && dt < INTERVAL) ||
          step > 1 + .13 * dt || travelled > 4 + .126 * ms ||
          Math.abs(y - prev[3]) / 10 > 4 + .08 * dt) return false;
    } else if (ms !== 0 || marker !== 0) return false;
    if (marker !== -1) {
      if (marker !== next || next >= points.length) return false;
      const p = points[next++];
      if (Math.hypot(x / 10 - p.x, z / 10 - p.z) > RADIUS + .08) return false;
    }
    prev = row;
  }
  return next === points.length && prev[0] === run.ms && prev[5] === points.length - 1;
}

// First intersection of the physics segment and the next circle, including
// grazing hits where neither end of the frame is inside the checkpoint.
function crossing(a, b, p) {
  const dx = b.x - a.x, dz = b.z - a.z, x = a.x - p.x, z = a.z - p.z;
  const c = x*x + z*z - RADIUS*RADIUS;
  if (c <= 0) return 0;
  const len = dx*dx + dz*dz, dot = x*dx + z*dz, disc = dot*dot - len*c;
  if (!len || dot >= 0 || disc < 0) return null;
  const k = (-dot - Math.sqrt(disc)) / len;
  return k <= 1 ? k : null;
}

function mix(a, b, k) {
  return { x: a.x + k * (b.x - a.x), z: a.z + k * (b.z - a.z),
    y: a.y + k * (b.y - a.y), heading: a.heading + k * deltaAngle(b.heading - a.heading) };
}
function sample(ms, p, marker) {
  return [ms, Math.round(p.x * 10), Math.round(p.z * 10), Math.round(p.y * 10),
    Math.round(1000 * deltaAngle(p.heading)), marker];
}
const pose = r => ({ x: r[1] / 10, z: r[2] / 10, y: r[3] / 10, heading: r[4] / 1000 });

export function replayAt(run, ms) {
  if (!run || ms < 0 || ms >= run.ms) return null;
  const { rows } = run;
  let lo = 0, hi = rows.length - 1;
  while (hi > lo + 1) {
    const mid = (hi + lo) >> 1;
    if (rows[mid][0] <= ms) lo = mid;
    else hi = mid;
  }
  return mix(pose(rows[lo]), pose(rows[hi]), (ms - rows[lo][0]) / (rows[hi][0] - rows[lo][0]));
}

export function createRace(route, ghost = null) {
  const { points } = route;
  const splits = ghost?.rows.filter(row => row[5] >= 0);
  const rows = [];
  let previous, elapsed = 0, wait = 0, car;
  const race = {
    next: 0, ms: 0, countdown: 0, delta: null, result: null, error: '',
    step(dt, vehicle) {
      if (race.error || race.result || dt === 0) return;
      if (!(dt > 0 && dt <= .25)) return fail('Měření času bylo přerušeno.');
      const v = vehicle;
      if (!v || v.armourKind || !matchesCar(route, v.kind) || (car && car !== v) ||
          ![v.x, v.y, v.z, v.heading, v.speed].every(Number.isFinite))
        return fail('Výzva skončila po změně auta nebo vystoupení.');
      if (!race.next) {
        if (gap(v, points[0]) > RADIUS || Math.abs(v.speed) > .5) {
          wait = race.countdown = 0;
          return;
        }
        wait += dt;
        race.countdown = Math.max(0, Math.ceil(3 - wait - 1e-8));
        if (race.countdown) return;
        car = v;
        rows.push(sample(0, v, 0));
        race.next = 1;
      } else {
        const length = gap(previous, v);
        if (length > 1 + 130 * dt || Math.abs(v.y - previous.y) > 4 + 80 * dt)
          return fail('Skok v poloze auta. Zkus výzvu znovu.');
        const end = elapsed + dt * 1000;
        // A low frame rate can carry the car across two adjacent gates.
        let last = -1;
        while (race.next < points.length) {
          const k = crossing(previous, v, points[race.next]);
          if (k === null || k <= last) break;
          last = k;
          const time = Math.round(elapsed + k * dt * 1000);
          if (time > LIMIT) break;
          if (rows.at(-1)[0] === time && rows.at(-1)[5] === -1) rows.pop();
          rows.push(sample(time, mix(previous, v, k), race.next));
          if (splits) race.delta = time - splits[race.next][0];
          if (++race.next === points.length) {
            race.ms = time;
            const result = { kind: car.kind, ms: time, rows };
            if (validRun(route, result)) race.result = result;
            else fail('Záznam jízdy nesplňuje pravidla výzvy.');
            return;
          }
        }
        if (end > LIMIT) return fail('Vypršel limit jedné hodiny.');
        elapsed = end;
        race.ms = Math.round(end);
        if (race.ms - rows.at(-1)[0] >= INTERVAL) rows.push(sample(race.ms, v, -1));
      }
      previous = { x: v.x, z: v.z, y: v.y, heading: v.heading };
    },
  };
  function fail(message) { race.error = message; }
  return race;
}
