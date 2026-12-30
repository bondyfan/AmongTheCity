// ==========================================================================
// Road law: the limit of the road you are on, and the police who watch it
//
// Frank, 21 Nov 2026: "musi to ukazovat max povolenou rychlost vpravo dole"
// and "kdyz je v blizkosti 50m policie a jedu vic nez 50% rychlosti max
// povolene tak mi to dat 1 hvezdicku. To stejne kdyz jedu na cervenou."
//
// THE LIMIT is the one the AI drivers already obey: every directed edge of the
// traffic graph carries `speed` (m/s), the posted maxspeed from the tile where
// OSM has one and the Czech class default where it does not (traffic.js
// defaultV and _addEdge). So the sign on the HUD and the drivers around you can
// never disagree about a street. Which edge you are on is the nearest one whose
// carriageway you are inside (half its width plus REACH), preferring the one
// pointing the way you face: the two directions of a street are two edges, and
// at a junction the crossing street is just as near but points across you.
//
// HOW FAST IS A STAR. The first rule (21 Nov 2026) was more than 50 % over the
// limit. Frank changed it on 25 Nov 2026: "když je 50 povolená maximální, tak
// mě chytne až nad 130 a vejš. Už pojedu 120, tak pořád nic ještě. Na dálnici
// to bude zase na... to 90 a vejš. [...] kde je maximální 90, tak tam nad 160
// no, bude platit. [...] jinak všechny ostatní rychlosti bude platit jako
// dvojnásobná. Nebo 130, záleží, co je míň. Ale když je někde maximálně 30, tak
// tam bude platit nad 100 už." So policeLimit() is his table: 30 -> 100,
// 50 -> 130, 90 -> 160, a motorway 90 over its limit (read so; 220 at 130),
// and any other limit min(2 x limit, 130). A star only strictly ABOVE it, and
// the HUD's speed turns red only there too (js/lawhud.js).
//
// THE WITNESS is the police and nobody else: a patrol car in the traffic, a
// pursuit unit, or an officer on foot within WITNESS_R (50 m). No police, no
// star, the same rule as every other crime here (no star without a witness).
//
// A RED LIGHT is the stop line of a signal that shows red for your approach,
// read from the same controller and the same shared clock the AI drivers stop
// for (traffic.lightOf). Once you are on an approach before its line the edge
// is WATCHED, projected every step, so the line cannot be skipped when the
// nearest edge flips to the crossing street inside a big junction box.
//
// ONE STAR, NO MORE. A traffic offence tops the heat up to STAR_CAP (inside
// the first star's band, js/wanted.js STAR_AT 18..45) and never past it: a
// police unit comes for you and nobody shoots at one star (js/policetune.js).
// Speeding past three patrols in a row is still one
// star, kept fresh. Already wanted for worse, it adds nothing.
//
// LOCAL STATE ONLY. Like the whole wanted level, this is about what YOU did on
// your screen: it reads the shared world (edges, lights, patrols) and writes
// only your own heat, so co-op has nothing to agree about.
// ==========================================================================

import { bridgeDeckHeight, roadGradeY } from './geo.js';
import { sameLevel } from './levelsep.js';
import { crewPresent, onFoot, seesIncident } from './police-presence.js';

const LANE_DT = 0.1;          // s between lane lookups; the stop line is watched every step
const REACH = 3;              // m past a carriageway's half width that still counts as on it
const ALIGN = 0.35;           // cos: within about 70° of the lane's own direction
const OVER_HOLD = 0.6;        // s it has to last (a bump over a crest is not speeding)
export const WITNESS_R = 50;  // m: police nearer than this saw it
const EYES_DT = 0.25;         // s between police scans while speeding
const RED_V = 2;              // m/s: rolling through, not creeping onto the line
// m past the AI's hold point that counts as through the light. The hold point
// (traffic.js sigStop) is a couple of metres short of the painted line, so a
// player who stops with the bumper on the paint is not charged; 3 m past it
// the car's middle is over the line and its nose in the crossing.
export const SIGNAL_BUFFER = 3;
const MARGIN = .5;            // m beyond a road's edge where enforcement ends
const LAW_CD = 8;             // s between two charges of the same offence
export const STAR_CAP = 30;   // heat a traffic offence tops up to: one star
const LIMIT_HOLD = 0.25;      // s a new limit must last before the sign changes
const LIMIT_KEEP = 3;         // s the sign survives with no road under you

export const OFFENCES = Object.freeze({
  rychlost: Object.freeze({ key: 'rychlost', heat: 26, say: 'Policie tě viděla: překročení rychlosti' }),
  cervena: Object.freeze({ key: 'cervena', heat: 26, say: 'Policie tě viděla: jízda na červenou' }),
});

/** km/h on the sign for an edge of the traffic graph (its `speed` is m/s). */
export function limitKmh(e) {
  const v = e?.speed;
  return v > 0 ? Math.round(v * 3.6) : 0;
}

// Frank's named rows (25 Nov 2026); everything else is the general rule
const NAMED = Object.freeze({ 30: 100, 50: 130, 90: 160 });
const MOTORWAY_OVER = 90;     // km/h over a motorway's limit ("to 90 a vejš", as read)
const OTHER_CAP = 130;        // "dvojnásobná. Nebo 130, záleží, co je míň"

/**
 * The speed (km/h) above which police who see you give a star, for a road
 * with this limit. `motorway` is the road class (traffic edge road.t).
 * Infinity with no known limit: no sign, no offence.
 */
export function policeLimit(limit, motorway = false) {
  if (!(limit > 0)) return Infinity;
  if (motorway) return limit + MOTORWAY_OVER;
  return NAMED[limit] ?? Math.min(2 * limit, OTHER_CAP);
}

/** Strictly above the police threshold for this road. */
export function speeding(kmh, limit, motorway = false) {
  return kmh > policeLimit(limit, motorway);
}

/** What a traffic offence adds to `heat`: up to STAR_CAP, never more than its own price. */
export function topUp(heat, price, cap = STAR_CAP) {
  const room = cap - (heat > 0 ? heat : 0);
  return room > 0 ? Math.min(price, room) : 0;
}

/**
 * The closest point of edge e's polyline to (x, z): out.d its distance, out.s
 * the arclength there, (out.dx, out.dz) the unit direction of that segment.
 */
export function projectEdge(e, x, z, out) {
  const p = e.pts;
  let best = Infinity, bs = 0, bdx = 0, bdz = 0, run = 0;
  for (let i = 0; i < p.length - 1; i++) {
    const ax = p[i][0], az = p[i][1], vx = p[i + 1][0] - ax, vz = p[i + 1][1] - az;
    const L2 = vx * vx + vz * vz;
    if (L2 < 1e-9) continue;
    const L = Math.sqrt(L2);
    let t = ((x - ax) * vx + (z - az) * vz) / L2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + vx * t - x, ez = az + vz * t - z, d2 = ex * ex + ez * ez;
    if (d2 < best) { best = d2; bs = run + L * t; bdx = vx / L; bdz = vz / L; }
    run += L;
  }
  out.d = Math.sqrt(best); out.s = bs; out.dx = bdx; out.dz = bdz;
  return out;
}

// the edge's bounding box, cached on it (edges never move)
function bb(e) {
  if (e._lawBB) return e._lawBB;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, z] of e.pts) { if (x < a) a = x; if (z < b) b = z; if (x > c) c = x; if (z > d) d = z; }
  return (e._lawBB = [a, b, c, d]);
}

const _p = { d: 0, s: 0, dx: 0, dz: 0 };
// The same arclength and deck as the traffic on this edge. Never borrow
// the speed limit or signal of a crossing road on another level.
function onLevel(e, s, y, terrain, x, z) {
  if (!Number.isFinite(y) || !terrain || !e.road?.p) return true;
  const along = e.off0 + e.offSign * s;
  const height = e.road.br ? bridgeDeckHeight(e.road, along, terrain)
    : roadGradeY(e.road, along, terrain) ?? terrain.heightAt(x,z);
  return sameLevel(height, y);
}

function inRoad(e, d) { return d <= (e.road?.w ?? 6) / 2 + MARGIN; }

// the visitor's state: module scratch rather than a closure per lookup
const _q = { x: 0, z: 0, fx: 0, fz: 0, best: null, score: Infinity, s: 0, d: 0, aligned: false };
function visit(e) {
  if (!e || !e.pts || e.pts.length < 2) return;
  const q = _q, half = (e.road?.w ?? 6) / 2 + REACH, box = bb(e);
  if (q.x < box[0] - half || q.x > box[2] + half || q.z < box[1] - half || q.z > box[3] + half) return;
  projectEdge(e, q.x, q.z, _p);
  if (_p.d > half) return;
  const dot = q.fx * _p.dx + q.fz * _p.dz;
  const aligned = dot >= ALIGN;
  // A parallel service road just outside the carriageway must not beat
  // the road under the wheels, even if its direction matches exactly.
  const sc = _p.d + (inRoad(e,_p.d) ? 0 : 20) + 5*(1-Math.abs(dot)) + (aligned ? 0 : .5);
  if (sc >= q.score || !onLevel(e,_p.s,q.y,q.terrain,q.x,q.z)) return;
  q.score = sc; q.best = e; q.s = _p.s; q.d = _p.d; q.aligned = aligned;
}
/**
 * The lane under (x, z) for a driver facing (fx, fz). `edgesNear(x, z, fn)`
 * calls fn for every candidate edge (traffic.edgesNear). Writes
 * { e, s, d, aligned } into out and returns it, or returns null off every
 * carriageway.
 */
export function nearestLane(edgesNear, x, z, fx, fz, out, y, terrain) {
  const q = _q;
  q.y = y; q.terrain = terrain;
  q.x = x; q.z = z; q.fx = fx; q.fz = fz; q.best = null; q.score = Infinity;
  edgesNear(x, z, visit);
  const best = q.best;
  q.best = q.terrain = null;
  if (!best) return null;
  out.e = best; out.s = q.s; out.d = q.d; out.aligned = q.aligned;
  return out;
}

/** Is a policeman or a police car within r of (x, z)? */
export function policeNear(x, z, r, traffic, police, y) {
  const los = police?.officers?.los;
  if (traffic?.patrols) for (const c of traffic.patrols) {
    // Bare positional patrols are also supported by the graph API.
    if (!c || c.pursuit || !crewPresent(c, 'ai' in c ? c.ai : c)) continue;
    if (seesIncident(c,x,z,r,y,los)) return true;
  }
  const units = police?.units;
  if (units) for (const u of units) {
    if (!u || u.release || !crewPresent(u.car ?? u,u)) continue;
    if (seesIncident(u.car ?? u,x,z,r,y,los)) return true;
  }
  const out = police?.officers?.out;
  if (out) for (const o of out) {
    if (onFoot(o) && seesIncident(o,x,z,r,y,los)) return true;
  }
  return false;
}

const _lane = { e: null, s: 0, d: 0, aligned: false };

export class RoadLaw {
  /**
   * traffic  js/traffic.js (edgesNear, lightOf, patrols)
   * police   js/police.js (units, officers.out), optional
   * wanted   js/wanted.js's namespace (heat, stars, add)
   * toast    (text, opts) for the one line that says why the star came
   */
  constructor({ traffic = null, police = null, wanted = null, toast = null } = {}) {
    this.traffic = traffic;
    this.police = police;
    this.wanted = wanted;
    this.toast = toast;
    this.limit = 0;           // km/h on the sign, 0 = no sign
    this.motorway = false;    // …and whether that road is a motorway (its threshold)
    this._key = 0;            // limit and class as one number for the hold
    this._t = 0;
    this._laneAt = 0;
    this._laneT = -1e9;       // when we last stood on a road
    this._cand = 0; this._candT = 0;
    this._overT = 0; this._eyesAt = 0;
    this._watch = null;
    this._passed = null;
    this._car = null;
    this._enforce = false;
    this._cd = { rychlost: -1e9, cervena: -1e9 };
    this._near = (x, z, fn) => this.traffic?.edgesNear(x, z, fn);   // made once
  }

  /** One step. `car` is the car you drive, or null on foot, as a passenger, in the air. */
  update(dt, car) {
    const step = dt > 0 ? dt : 0;
    this._t += step;
    if (this._car !== car || !car || !this.traffic?.edgesNear) {
      this._set(0, false); this._watch = this._passed = null; this._overT = 0;
      this._car = car; this._laneAt = 0; this._enforce = false;
      if (!car || !this.traffic?.edgesNear) return;
    }
    const fx = -Math.sin(car.heading ?? 0), fz = -Math.cos(car.heading ?? 0);
    const terrain = this.traffic.world?.terrain;
    // Permission to clear a junction lasts until the car leaves its approaches,
    // even after a turn or a phase change. A different controller is independent.
    const passed = this._passed;
    if (passed && (car.x-passed.x)**2 + (car.z-passed.z)**2 > passed.radius**2) this._passed = null;
    const sample = this._t >= this._laneAt;
    if (sample) {
      this._laneAt = this._t + LANE_DT;
      const lane = nearestLane(this._near, car.x, car.z, fx, fz, _lane, car.y, terrain);
      this._enforce = false;
      if (lane) {
        this._laneT = this._t;
        this._sign(limitKmh(lane.e), lane.e.road?.t === 'motorway');
        const e = lane.e;
        this._enforce = !this._cand && inRoad(e,lane.d);
        if (lane.aligned && inRoad(e,lane.d) && e.sig && e.sig !== this._passed &&
            lane.s < e.sigStop + SIGNAL_BUFFER) this._watch = e;
      } else {
        this._cand = 0;
        if (this._t - this._laneT > LIMIT_KEEP) this._set(0, false);
      }
    }

    // ---- the stop line of a watched approach ----
    const e = this._watch;
    if (e) {
      projectEdge(e, car.x, car.z, _p);
      const forward = fx*_p.dx + fz*_p.dz;
      if (!e.sig || !inRoad(e,_p.d) || forward < ALIGN) this._watch = null;
      else if (_p.s >= e.sigStop + SIGNAL_BUFFER) {
        // Consume the crossing even on green, at a crawl or without a witness.
        // A red that begins while waiting inside the junction is too late.
        this._watch = null;
        if (e.sig.radius > 0) this._passed = e.sig;
        if (car.speed*forward > RED_V && this.traffic.lightOf?.(e) === 2 &&
            onLevel(e,_p.s,car.y,terrain,car.x,car.z)) this._offence('cervena', car);
      }
    }

    // ---- above the police threshold for this road ----
    const kmh = (car.vGround ?? Math.abs(car.speed ?? 0)) * 3.6;
    if (this._enforce && speeding(kmh, this.limit, this.motorway)) this._overT += step;
    else this._overT = 0;
    if (sample && this._overT >= OVER_HOLD && this._t >= this._eyesAt) {
      this._eyesAt = this._t + EYES_DT;
      this._offence('rychlost', car);
    }
  }

  /** km/h above which the police give a star on the road under the sign. */
  get threshold() { return policeLimit(this.limit, this.motorway); }

  // the sign changes only once a new limit (or road class) has lasted
  // LIMIT_HOLD, the first one at once
  _sign(lim, mw) {
    const key = mw ? -lim : lim;
    if (key === this._key) { this._cand = 0; return; }
    if (this.limit === 0) { this._set(lim, mw); return; }
    if (this._cand !== key) { this._cand = key; this._candT = this._t; return; }
    if (this._t - this._candT >= LIMIT_HOLD) this._set(lim, mw);
  }
  _set(lim, mw) {
    this.limit = lim; this.motorway = lim > 0 && mw;
    this._key = this.motorway ? -lim : lim; this._cand = 0;
  }

  /** Charge one offence if the police are there to see it. Returns the heat added. */
  _offence(kind, car) {
    if (this._t < this._cd[kind]) return 0;
    if (!policeNear(car.x, car.z, WITNESS_R, this.traffic, this.police, car.y)) return 0;
    this._cd[kind] = this._t + LAW_CD;
    const W = this.wanted;
    if (!W) return 0;
    const before = W.stars?.() ?? 0;
    const amt = topUp(W.heat?.() ?? 0, OFFENCES[kind].heat);
    if (amt <= 0) return 0;
    const got = W.add(amt, kind, null, 'road') || 0;
    if (got > 0 && before === 0) this.toast?.(OFFENCES[kind].say, { icon: '🚓', kind: 'warn', ms: 3200 });
    return got;
  }
}
