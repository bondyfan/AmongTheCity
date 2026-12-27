// ---- mwsolid.js: the D11's barriers are solid ----
// Driven cars query once per collision step. The lines are the very plan the
// mesher draws (js/mwplan.js barrierPlan), memoised per chunk cell, so a car
// scrapes along the rail it sees and never along an invisible one.
//
// HEIGHT. A barrier only stops a probe at its own level: a car on an overpass
// crosses over the D11's rails, a car on the road under a viaduct passes
// beneath the viaduct's median. So a probe must say where it is: `opts.y`
// (vehicles.js wallPass passes the car's height) or `opts.yLo` (a walker's
// feet). A caller that gives neither (spawn placement, parking nudges) is not
// stopped by barriers at all, rather than by a guess.
//
// Standalone discs retain a backstop against crossing a thin rail in one
// frame. Driven cars use their whole body and the substeps in wallPass.

import { barrierPlan, hasInterchangeSlip, K_MEDIAN, MEDIAN_H, RAIL_H, STRIDE } from './mwplan.js';
import { d11Locate } from './d11.js';
import { carBarrierContact } from './mwcontact.js';
import { hullReach } from './carhull.js';
import { CHUNK } from './config.js';

const OVERHANG = 12;             // shoulder, rail and half a station beyond the owner's rect
const BACK = 1.0;                // m: how far behind its face a barrier still holds (a 30 fps frame at 130)
const MEMO_MAX = 48;
const memo = new Map();          // chunk key -> { cell, n, loads, plan }
const _loc = { road: '', cw: '', km: 0, off: 0, dx: 0, dz: 0 };

function planFor(city, terrain, key) {
  const cell = city.chunkIndex.get(key);
  if (!cell) return null;
  const n = cell.roads?.length ?? 0, loads = terrain._loads ?? 0;
  let m = memo.get(key);
  // a tile arriving changes the cell's road list, a height map its profiles
  if (m && m.cell === cell && m.n === n && m.loads === loads) return m.plan;
  m = { cell, n, loads, plan: barrierPlan(cell, key, terrain, 0, city) };
  memo.delete(key);
  memo.set(key, m);
  if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value);
  return m.plan;
}

/** Forget every memoised plan (tests; a world rebuild). */
export function resetBarrierMemo() { memo.clear(); }

// A station belongs to its road centre's cell. At a seam the visible
// rail can be in a cell with no motorway in its index at all. Read each
// owner's actual mesh plan once, including across that boundary.
const runs = [];
function nearby(world, pos, reach) {
  if (!world?.terrain || !world.city?.chunkIndex) return null;
  const motorway = d11Locate(pos.x, pos.z, _loc);
  const r = reach + OVERHANG;
  const x1 = Math.floor((pos.x + r) / CHUNK), z1 = Math.floor((pos.z + r) / CHUNK);
  runs.length = 0;
  for (let x = Math.floor((pos.x - r) / CHUNK); x <= x1; x++) {
    for (let z = Math.floor((pos.z - r) / CHUNK); z <= z1; z++) {
      const key = x + ',' + z;
      if (!motorway && !hasInterchangeSlip(world.city.chunkIndex.get(key))) continue;
      const plan = planFor(world.city, world.terrain, key);
      if (plan?.length) runs.push(...plan);
    }
  }
  return runs;
}

export function barrierContact(world, car, out) {
  const plan = nearby(world, car, hullReach(car));
  return !!plan?.length && Number.isFinite(car.y) && carBarrierContact(plan, car, out);
}

/**
 * Push the probe {x, z} out of every D11 barrier it touches at its level.
 * Returns true when it moved. `world` is the CityWorld (city, terrain).
 */
export function barrierCollide(world, pos, radius, opts) {
  // a person climbs over a 0.8 m rail or a step barrier: only vehicles (and
  // whatever else asks without the walker's interior flag) are held by it
  if (opts?.interior || opts?.wholeCarBarriers) return false;
  const y = opts?.y ?? opts?.yLo;
  if (y === undefined || y === null || !world?.terrain) return false;
  const plan = nearby(world, pos, radius);
  if (!plan?.length) return false;
  let pushed = false;
  for (const run of plan) {
    const v = run.v, n = v.length / STRIDE;
    const half = run.k === K_MEDIAN ? 0.25 : 0.08, H = run.k === K_MEDIAN ? MEDIAN_H : RAIL_H;
    const reach = radius + half + BACK + 4;
    for (let i = 0; i < n - 1; i++) {
      const a = i * STRIDE, b = a + STRIDE;
      const ax = v[a], az = v[a + 1];
      if (Math.abs(pos.x - ax) > reach || Math.abs(pos.z - az) > reach) continue;
      const bx = v[b], bz = v[b + 1], ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1e-9;
      let t = ((pos.x - ax) * ex + (pos.z - az) * ez) / L2;
      if (t < 0 || t > 1) continue;                 // the next piece answers (no rounded ends to snag)
      const deck = v[a + 2] + (v[b + 2] - v[a + 2]) * t;
      if (y > deck + H + 0.2 || y < deck - 2.5) continue;
      const nx = v[a + 3], nz = v[a + 4];
      const px = ax + ex * t, pz = az + ez * t;
      const sd = (pos.x - px) * nx + (pos.z - pz) * nz;   // + on the road side
      if (run.k === K_MEDIAN && sd < 0) continue;  // the other half owns that side
      const front = half + radius, back = -(half + BACK + radius);
      if (sd >= front || sd <= back) continue;
      // nearer the face than the back of the thick band: back to the road
      const to = sd > (front + back) / 2 ? front : back;
      pos.x += nx * (to - sd); pos.z += nz * (to - sd);
      pushed = true;
    }
  }
  return pushed;
}
