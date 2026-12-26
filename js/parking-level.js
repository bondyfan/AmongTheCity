// A parking polygon can run under a bridge. With no height hint surfaceY
// chooses the highest road, lifting a whole row of stalls onto that bridge.
import { CHUNK, LAYER_Y } from './config.js';
import { bridgeDeckHeight, roadGradeY } from './geo.js';
import { roadSegs, segmentNear } from './roadsegments.js';

const LANDING = 20; // length of the bank held at a bridge joint in geo.js
const EDGE = .35;   // wheel support beyond the paint in CityWorld.surfaceY
const SLAB = 1;     // deck and underside allowance, as in underBridgeY

// Road coordinates relative to the car. [a,b] runs along the centreline.
// Test the strip on both pairs of axes, then its two round end caps.
function touches(a, b, side, radius, cos, sin, half, { hl, hw }) {
  const c = Math.abs(cos), s = Math.abs(sin);
  if (a > half+radius || b < -half-radius || Math.abs(side) > hl*s + hw*c + radius) return false;
  const mid = (a+b)/2, extent = (b-a)/2;
  if (a <= half && b >= -half &&
      Math.abs(mid*cos + side*sin) <= hl + extent*c + radius*s &&
      Math.abs(mid*sin - side*cos) <= hw + extent*s + radius*c) return true;
  for (const end of [a,b]) {
    const u = Math.max(0, Math.abs(end*cos + side*sin) - hl);
    const v = Math.max(0, Math.abs(end*sin - side*cos) - hw);
    if (u*u + v*v <= radius*radius) return true;
  }
  return false;
}

// Only the first metres of a connected approach are part of the landing.
// Sample the full longitudinal projection, including the downhill bumper.
function lowestDeck(r, box, terrain) {
  const { x, z, sin, cos, hl, hw, reach } = box;
  const radius = (r.w ?? 6)/2 + EDGE;
  const seg = roadSegs(r);
  const bank = !r.br && !(r.l > 0);
  let lowest = Infinity;
  for (let k = 0; k < seg.length; k += 10) {
    if (!segmentNear(seg, k, x, z, reach+radius)) continue;
    const length = seg[k+4], start = seg[k+5];
    if (!length) continue;
    const dx = seg[k+2]/length, dz = seg[k+3]/length;
    const px = x-seg[k], pz = z-seg[k+1];
    const s = start + px*dx + pz*dz, side = px*dz - pz*dx;
    if (Math.abs(side) > reach+radius) continue;
    const along = dx*sin + dz*cos, across = dx*cos - dz*sin;
    const half = hl*Math.abs(along) + hw*Math.abs(across);
    for (let n = 0; n < (bank ? r._abut.length : 1); n++) {
      const lo = bank ? Math.max(start, r._abut[n]-LANDING) : start;
      const hi = bank ? Math.min(start+length, r._abut[n]+LANDING) : start+length;
      if (lo > hi || !touches(lo-s, hi-s, side, radius, along, across, half, box)) continue;
      if (!terrain?.heightAt || r === box.street) return -Infinity;
      const a = Math.min(hi, Math.max(lo, s-half));
      const b = Math.max(lo, Math.min(hi, s+half));
      for (const at of [a, (a+b)/2, b]) {
        if (terrain.ready && !terrain.ready(seg[k]+dx*(at-start), seg[k+1]+dz*(at-start))) return -Infinity;
        const grade = r.br ? bridgeDeckHeight(r, at, terrain) : roadGradeY(r, at, terrain);
        if (!Number.isFinite(grade)) return -Infinity;
        lowest = Math.min(lowest, grade + LAYER_Y.road);
      }
    }
  }
  return lowest;
}

// Undefined keeps the ordinary placement. Null means no safe parking here,
// including when the data needed to prove clearance is still missing.
// A number is the verified lower floor. Never cache it on a road or stall.
export function parkingLevel(city, world, st, len = 5, wid = 1.9, street = null) {
  if (!city?.chunkIndex) return;
  const { x, z, h } = st;
  const hl = len/2, hw = wid/2, reach = Math.hypot(hl, hw);
  const margin = 16 + reach; // centreline can be in the next cell, as in surfaceCell
  const i1 = Math.floor((x+margin)/CHUNK), j1 = Math.floor((z+margin)/CHUNK);
  const terrain = world?.terrain;
  let box, seen, lowest = Infinity;
  for (let i = Math.floor((x-margin)/CHUNK); i <= i1; i++) {
    for (let j = Math.floor((z-margin)/CHUNK); j <= j1; j++) {
      const roads = city.chunkIndex.get(i+','+j)?.roads;
      if (!roads) continue;
      for (const r of roads) {
        if (!r.d || !r.p || !(r.br || r.l > 0 || r._abut?.length) || seen?.has(r)) continue;
        (seen ??= new Set()).add(r);
        box ??= { x, z, hl, hw, reach, street, sin:Math.sin(h), cos:Math.cos(h) };
        lowest = Math.min(lowest, lowestDeck(r, box, terrain));
        if (lowest === -Infinity) return null;
      }
    }
  }
  if (lowest === Infinity) return;
  const sx = st.dx ?? x, sz = st.dz ?? z;
  if (!world?.surfaceY || (terrain.ready && (!terrain.ready(x,z) || !terrain.ready(sx,sz)))) return null;
  const grade = street && roadGradeY(street, st.s, terrain);
  const hint = grade == null ? terrain.heightAt(sx,sz) : grade + LAYER_Y.road;
  const y = world.surfaceY(sx,sz,hint).y + (st.lift ?? 0);
  const height = len >= 7 ? 3.5 : 2.2; // box truck or passenger fleet, including vans
  return Number.isFinite(y) && lowest - y > SLAB + height ? y : null;
}

export function settleParking(car, y) {
  if (y == null) return;
  car.y = y;
  car._grounded = true;
  car.mesh?.position?.set?.(car.x, y, car.z);
}

// Only refresh a generated car while it still belongs to this stall.
// Rare kerb cars are unlocked at birth, other cars unlock on first use.
export function untouchedStall(st, moved) {
  const c = st.car;
  return !c.owned && !c.ai && !c.speed && !c.seats?.some(Boolean) && !moved?.has(c.cid)
    && (!c.unlocked || st.open) && c.x === st.x && c.z === st.z && c.heading === st.h;
}
