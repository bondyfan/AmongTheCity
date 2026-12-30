import { hash32, rnd01 } from './crowdsites.js';
import { DW } from './dwell.js';
import { MOBILE } from './mobile.js';
import { getSettings } from './settings.js';
import { WORLD } from './worldsettings.js';
import { peopleReady } from './characters/avatars.js';
import { PavementIndex } from './pedestrian-walks.js';
import { planPause } from './outdoor-pauses.js';

const TRIP = 900;
const RANGE = 205;
const EMPTY = [];
const pose = {};
const random = (seed, salt) => rnd01(hash32(seed, salt));
const mod = (n, d) => n - d * Math.floor(n / d);

// A shared phase distributes parties around both directions of a walk.
// Different strides and companions, one pace per strip so faster groups
// cannot spend minutes overtaking slower ones on the same walking line.
function parties(route, sys, trail) {
  const { span, path, id } = route;
  const speed = 1.15 + random(id, 4) * 0.42;
  const n = Math.floor(span / route.gap + random(id, 11));
  const groups = [], taken = [];
  const start = random(id, 3);
  const steps = [{ r: path, off: 0, dir: 1, base: 0, len: span }];
  // On a narrow walk leave a lane for the oncoming group. Stagger the
  // whole party along the path so nobody has to jump back at a pinch point.
  const narrow = path.p.reduce((n, p) => n + (p[4] < 0.93), 0) > path.p.length * 0.12;
  for (let i = 0; i < n; i++) {
    const seed = hash32(id, i, 0x68a);
    const count =
      1 + (random(seed, 1) < (route.busy ? 0.72 : 0.42) ? 1 : 0) + (route.busy && random(seed, 2) < 0.17 ? 1 : 0);
    const phase = ((i + start + 0.46 * (random(seed, 7) - 0.5)) / n) * 2 * span;
    const pass = narrow ? 0.32 : 0.63 + random(seed, 8) * 0.08;
    const members = [];
    for (let j = 0; j < count; j++) {
      const jitter = random(seed, j + 16) - 0.5;
      const row = narrow ? -j * 1.04 + jitter * 0.17 : j === 2 ? -1.12 : jitter * 0.49;
      let offset = j ? 0.35 : -0.35;
      if (narrow) offset = jitter * 0.09;
      else if (count === 1 || j === 2) offset = (random(seed, 9) - 0.5) * 0.26;
      members.push({
        key: 'w' + (id >>> 0) + '/' + (i * 3 + j),
        seed: hash32(seed, j, 12),
        earlier: j ? members.map(m => m.seed) : null,
        phase: phase + row,
        offset,
        pass,
        steps,
        span,
        speed,
      });
    }
    if (!trail && count === 1) members[0].pause = planPause(sys, members[0], taken);
    groups.push({ members, threshold: random(seed, 10), turnover: random(seed, 13) * TRIP, rank: random(seed, 14) });
  }
  return groups;
}

// One flat interval in a solo walk's folded line. Subtract the time spent
// stopped from the stride clock, even across a negative-time wrap.
export function groupArc(s, wt, out) {
  const f = s.flow ?? s;
  let walked = f.phase + wt * f.speed;
  let t = mod(walked, f.span * 2);
  out.kind = DW.WALK;
  out.i = out.tIn = out.tOut = 0;
  if (f.pause) {
    const {at,duration} = f.pause;
    const hold = duration*f.speed, period = f.span*2+hold;
    const turn = Math.floor(walked/period);
    const u = walked - turn*period;
    t = u - Math.max(0,Math.min(hold,u-at));
    walked = turn*f.span*2 + t;
    if (u >= at && u < at+hold) {
      out.kind = DW.PAUSE;
      out.i = turn;
      out.tIn = (u-at)/f.speed;
      out.tOut = duration-out.tIn;
    }
  }
  out.arc = t < f.span ? t : f.span * 2 - t;
  out.sign = t < f.span ? 1 : -1;
  out.walked = walked;
  out.v = out.kind === DW.WALK ? 1 : 0;
  out.ref = -1;
  return out;
}

// Adjacent walkers keep their relative sides through the turn. Only the
// passing offset changes sign, eased over the last few strides at each end.
export function groupPose(f, arc, sign, out) {
  const r = f.steps[0].r,
    c = r._pedCum;
  let lo = 0,
    hi = c.length - 1;
  while (hi - lo > 1) {
    const k = (lo + hi) >> 1;
    if (c[k] < arc) lo = k;
    else hi = k;
  }
  const a = r.p[lo],
    b = r.p[hi],
    t = (arc - c[lo]) / (c[hi] - c[lo]);
  const dx = a[2] + (b[2] - a[2]) * t,
    dz = a[3] + (b[3] - a[3]) * t;
  const width = a[4] + (b[4] - a[4]) * t;
  const turn = Math.min(1, Math.min(arc, f.span - arc) / (f.pass * 2));
  const bias = Math.min(f.pass, Math.max(0, width - Math.abs(f.offset)));
  const lateral = f.offset * Math.min(1, width / 0.35) + bias * turn * sign;
  out.x = a[0] + (b[0] - a[0]) * t - dz * lateral;
  out.z = a[1] + (b[1] - a[1]) * t + dx * lateral;
  out.dx = dx * sign;
  out.dz = dz * sign;
  return out;
}

function schedule(f, gen) {
  return {
    key: f.key,
    seed: hash32(f.seed, gen),
    gen,
    flow: f,
    steps: f.steps,
    speed: f.speed,
    span: f.span,
    side: f.offset,
    lat: 0,
    stops: EMPTY,
    cross: EMPTY,
    body: null,
    held: f.heldGen === gen ? 1 : 0,
  };
}

export function crowdBudget(settings, mobile = MOBILE) {
  const quality = settings.preset === 'custom' ? settings.customBase : settings.preset;
  if (mobile) return 124;
  if (quality === 'low') return 210;
  if (quality === 'medium') return 450;
  return 660;
}

export class WalkingGroups {
  constructor() {
    this.index = new PavementIndex();
    this.active = new Set();
    this.candidates = [];
    this.tick = 0;
  }

  sweep(sys, wt, fx, fz, jumped) {
    const knob = Math.max(0, Math.min(1, sys.max / WORLD.peds));
    const cap = Math.round(Math.min(crowdBudget(getSettings()), peopleReady() ? Infinity : 52) * knob);
    const candidates = this.candidates;
    candidates.length = 0;
    this.tick++;
    const q = sys.keepOut,
      peers = sys.street?.frame?.sets?.[1];
    if (cap > 0)
      for (const route of this.index.nearby(sys, fx, fz, RANGE)) {
        if (sys.terrain?.clearWay?.(route.path) === false) continue;
        if (q && (route.x - q.x) ** 2 + (route.z - q.z) ** 2 < (q.r + route.span * 0.5 + 3) ** 2) continue;
        const day =
          sys._kStreet +
          Math.max(0, sys._kVenue - sys._kStreet) * (route.busy ? Math.max(0.78, route.trade) : route.trade);
        const share = day * knob;
        const trail = sys.forest.uses(route.path, 0, route.span);
        const localShare = trail ? sys.forest.share : sys.villages.groupShare(sys, route);
        for (const g of (route.groups ??= parties(route, sys, trail))) {
          const a = groupArc(g.members[0], wt, pose);
          groupPose(g.members[0], a.arc, a.sign, pose);
          const d2 = (pose.x - fx) ** 2 + (pose.z - fz) ** 2;
          if (d2 > RANGE ** 2) continue;
          g.gen = Math.floor((wt + g.turnover) / TRIP);
          const shared = peers && g.members.some((f) => peers.get(f.key)?.gen === g.gen);
          // A party that cannot enter in front of the player must not consume
          // the space needed by the next block just beyond the visible area.
          if (!jumped && !shared && !this.active.has(g) && !sys._hidden(pose.x, pose.z, fx, fz)
              && !sys.forest.leaving.has(g.members[0].key)) continue;
          // Keep small, stable subsets of the outlying streets too, even
          // when several busy squares are in range of the same observer.
          const place = route.square && route.span > 45 ? 0.46 : route.busy ? 0.78 : 1;
          g.score = (1200 + Math.min(d2, 145 ** 2)) * (0.13 + g.rank) * place;
          // Prioritise the nearby people the other player can interact with
          // even on clients that cannot draw the full distant crowd.
          if (shared) g.score *= 0.01;
          if (g.threshold < share) {
            g.skipWalk = g.threshold >= share * localShare;
            candidates.push(g);
          }
        }
      }
    candidates.sort((a, b) => a.score - b.score || a.members[0].seed - b.members[0].seed);
    let room = cap;
    for (const g of candidates) {
      if (room < g.members.length) continue;
      room -= g.members.length;
      // Leave the original party's places empty, even at the device cap.
      if (g.skipWalk) continue;
      g.wanted = this.tick;
    }

    // Only the explicit off switch or a story exclusion can empty a visible
    // pavement. A party losing its place to a nearer one leaves out of view.
    let live = 0;
    for (const g of this.active) {
      const stale = g.wanted !== this.tick;
      let keep = false;
      for (const f of g.members) {
        const s = sys._pool.get(f.key);
        if (!s || s.flow !== f) continue;
        const b = s.body;
        if (stale || s.gen !== g.gen) {
          if (b && b.state !== 'walk') {
            sys._toGhost(s);
            continue;
          }
          // Leave a stride before the boundary. The body still has its
          // previous position here and the next sweep can be 250 ms away.
          if (
            b &&
            cap &&
            !jumped &&
            (!q || (b.x - q.x) ** 2 + (b.z - q.z) ** 2 >= (q.r + 1.6) ** 2) &&
            !sys._hidden(b.x, b.z, fx, fz)
          ) {
            if (g.skipWalk) {
              sys.forest.leave(sys, s);
              continue;
            }
            keep = true;
            live++;
            continue;
          }
          if (s.held) f.heldGen = s.gen;
          if (b) sys._detach(s);
          else sys._pool.delete(s.key);
        } else {
          keep = true;
          if (b) live++;
        }
      }
      if (!keep) this.active.delete(g);
    }

    for (const g of candidates) {
      if (g.wanted !== this.tick) continue;
      for (const f of g.members) {
        let s = sys._pool.get(f.key);
        if (s && s.flow !== f) continue;
        if (!s) {
          s = schedule(f, g.gen);
          if (sys.forest.leaving.size) sys.forest.resume(s);
          if (s.body) live++;
          sys._pool.set(f.key, s);
          this.active.add(g);
        }
        if (s.body || s.held || live >= cap) continue;
        const a = groupArc(s, wt, pose);
        groupPose(f, a.arc, a.sign, pose);
        if (sys.street?.covers(1, s, pose)) continue;
        if (!jumped && !peers?.has(s.key) && !sys._hidden(pose.x, pose.z, fx, fz)) continue;
        sys.sharedHealth?.(s);
        if (s.held) continue;
        if (sys._attach(s, wt)) live++;
      }
    }
  }
}
