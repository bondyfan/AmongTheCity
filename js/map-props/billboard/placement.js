import { chunkKey, distPointToSegment, pointInPolygon } from '../../geo.js';
import { roadSegs, segmentNear } from '../../roadsegments.js';
import { segDist } from '../../roofclear.js';
import { bayAt, vergeAt, roadRank } from '../../streets.js';
import { crowns } from './canopy.js';

const compass = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ');

function bearing(f, h, aim) {
  if (Number.isFinite(f?.a)) return h;
  if (Number.isFinite(f?.axis)) return f.axis + (Math.cos(aim-f.axis) < 0 ? Math.PI : 0);
  // For a multi-face mast use the surveyed face nearest oncoming traffic.
  let best = -2, yaw = null;
  for (const token of String(f?.meta?.direction ?? '').split(';')) {
    const value = token.trim().toUpperCase(), i = compass.indexOf(value);
    const degrees = i >= 0 ? i * 22.5 : /^\d+(\.\d+)?°?$/.test(value) ? parseFloat(value) : NaN;
    if (!(degrees <= 360)) continue;
    const angle = Math.PI - degrees * Math.PI / 180, score = Math.cos(aim-angle);
    if (score > best) { best = score; yaw = angle; }
  }
  return yaw;
}

function metres(value, min, max, fallback) {
  const m = /^(\d+(?:[.,]\d+)?)\s*m?$/i.exec(String(value ?? '').trim());
  const v = m && Number(m[1].replace(',', '.'));
  return v >= min && v <= max ? v : fallback;
}

// Keep the approach direction and the clearance checks separate. A path can
// rule out a post, but a driver should still see the face from the main road.
function survey(cell, x, z, f) {
  let approach, best = 50;
  const edges = [], points = [], areas = [];
  for (const r of cell.roads ?? []) {
    if (!r.p) continue;
    const segments = roadSegs(r), half = (r.w || 3) / 2;
    for (let i = 0; i < segments.length; i += 10) {
      if (!segmentNear(segments, i, x, z, 55 + half) || !segments[i+4]) continue;
      const a = r.p[i/10], b = r.p[i/10+1], near = {};
      const distance = distPointToSegment(x, z, a[0], a[1], b[0], b[1], near);
      const tx = segments[i+2] / segments[i+4], tz = segments[i+3] / segments[i+4];
      const side = (x-a[0])*tz - (z-a[1])*tx >= 0 ? 1 : -1;
      const along = segments[i+5] + near.t * segments[i+4];
      const lane = half + bayAt(r, along, side);
      if (distance < lane + 10) {
        const verge = vergeAt(r, along, side > 0 ? 1 : 0);
        const walk = verge.t === 1 ? verge.w : 0;
        // A pedestrian can pass under the board, never through its foundation.
        edges.push({ a, b, clear: r.d || r.br ? lane + .65 : 0, foot: lane + walk + .6 });
      }
      if (!r.d || r.br) continue;
      const score = distance - half + (r.t === 'service' ? 8 : 0) - roadRank(r) * .8;
      if (score >= best) continue;
      best = score;
      // Traffic keeps right (-tz,tx). An oneway's stored order is already
      // its driving direction, even on the opposite side of the road.
      approach = { h: Math.atan2(-side * tz, side * tx), turn: r.ow ? -side : 1 };
    }
  }
  function lines(list, pad, closed = false) {
    for (const o of list ?? []) {
      const p = closed ? o.o : o.p;
      if (!p?.length) continue;
      if (closed) areas.push(p);
      for (let i = closed ? 0 : 1; i < p.length; i++) {
        const a = p[i ? i-1 : p.length-1], b = p[i];
        if (distPointToSegment(x,z,a[0],a[1],b[0],b[1]) <= 7 + pad)
          edges.push({ a, b, clear: pad, foot: pad + .16, owner: o });
      }
    }
  }
  lines(cell.rails, 2.8);
  lines(cell.barriers, .48);
  lines(cell.buildings, .52, true);
  lines(cell.water, .55, true);
  function posts(list, radius) {
    for (const o of list ?? []) {
      if (o === f) continue;
      const p = o.p?.[0] ?? o;
      if (Math.hypot(p[0]-x,p[1]-z) > 10) continue;
      const pad = o.k === 'shelter' ? 2.35 : o.k === 'billboard' ? 2.9 : radius;
      points.push({ p, pad });
    }
  }
  posts(cell.trees, 2.1);
  posts(cell.signs, .9);
  posts(cell.crossings, 3.2);
  posts(cell.furniture, .85);
  const trees = crowns[chunkKey(x,z)];
  let nearTree = false;
  for (let i=0; i<trees?.length; i+=3) {
    const p = [trees[i]/10,trees[i+1]/10];
    if (Math.hypot(p[0]-x,p[1]-z)>=8) continue;
    points.push({ p, pad:trees[i+2]/10 });
    nearTree = true;
  }
  return { approach, edges, points, areas, nearTree };
}

function fits(site, x, z, yaw, width, span, wall = null) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const point = u => [x + c*u, z - s*u];
  const a = point(-width/2), b = point(width/2);
  for (const { p, pad } of site.points)
    if (distPointToSegment(p[0],p[1],...a,...b) < pad) return false;
  for (const e of site.edges) {
    const clear = wall && e.owner === wall ? .12 : e.clear;
    if (clear && segDist(a,b,e.a,e.b) < clear) return false;
    for (const u of span) {
      if (distPointToSegment(x+c*u,z-s*u,e.a[0],e.a[1],e.b[0],e.b[1]) < e.foot) return false;
    }
  }
  return !site.areas.some(p => pointInPolygon(x,z,p));
}

// A wall advertising panel needs an actual facade long and tall enough
// for its mounting rails. Do not invent a pair of legs on the sidewalk.
function wallPanel(site, buildings, x, y, z, width, height, terrain, exact) {
  let result, best = 1.8;
  for (const edge of site.edges) {
    const { a, b, owner } = edge;
    if (!owner?.o || !buildings.includes(owner) || owner.h < height+3) continue;
    const q = {}, d = distPointToSegment(x,z,a[0],a[1],b[0],b[1],q);
    const length = Math.hypot(b[0]-a[0], b[1]-a[1]);
    if (d >= best || length < .1) continue;
    let yaw = Math.atan2(a[1]-b[1], b[0]-a[0]);
    if (pointInPolygon(q.x + .1*Math.sin(yaw), q.z + .1*Math.cos(yaw), owner.o)) yaw += Math.PI;
    if (exact !== null && Math.cos(yaw-exact) < .5) continue;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    // OSM often splits an otherwise straight wall at the sign itself.
    // Test both mounting ends against the whole facade, including corners.
    const backed = u => pointInPolygon(q.x + u*c - .08*s, q.z - u*s - .08*c, owner.o);
    if (!backed(-width/2) || !backed(width/2)) continue;
    const px = q.x + .17*s, pz = q.z + .17*c;
    if (!fits(site,px,pz,yaw,width,[],owner)) continue;
    const bottom = (terrain?.heightAt(px,pz) ?? y) + 2.7;
    if (!Number.isFinite(bottom)) continue;
    result = { x:px, z:pz, yaw, width, height, bottom, feet:[], span:[] };
    best = d;
  }
  return result;
}

export function place(x, y, z, h, rnd, f, cell, terrain) {
  const meta = f?.meta ?? {};
  if (meta.indoor === 'yes' || meta.location === 'indoor') return null;
  const site = survey(cell ?? {}, x, z, f);
  const road = site.approach;
  const normal = road?.h ?? h;
  const aim = road ? normal + road.turn * 1.16 : normal;
  const exact = bearing(f,h,aim);
  const angles = exact !== null ? [exact] : road
    ? [aim, normal + road.turn * .64, normal] : [h];
  const total = metres(meta.height, 5, 20, 0);
  const width = metres(meta.width, 3.5, 8, total >= 10 ? 7.2 : 5.1);
  const height = metres(meta.height, width*.38, width*.58, width * 2.4/5.1);
  if (/^wall(_mounted)?$/.test(meta.support))
    return wallPanel(site,cell?.buildings ?? [],x,y,z,width,height,terrain,exact);
  const single = /^(pole|column|mast|high_mast|post|pedestal)$/.test(meta.support)
    || width > 6 || total > 6 || (!meta.support && rnd(13) < .33);
  const span = single ? [0] : [-width*.29, width*.29];
  // Try the surveyed position first. A small setback allows for a widened
  // in-game kerb. Never push a point across the street or onto a new site.
  const options = [[0,0]];
  if (road) for (const d of [.85,1.7]) options.push([-d*Math.sin(normal),-d*Math.cos(normal)]);
  // A canopy trunk can coincide with the surveyed centre. Prefer the
  // street-facing side of its crown and recheck all clearances there.
  if (site.nearTree) for (const d of [1.7,2.55,3.55])
    options.push([d*Math.sin(angles[0]),d*Math.cos(angles[0])]);
  for (const [dx,dz] of options) {
    const px = x + dx, pz = z + dz;
    if ((dx || dz) && site.edges.some(e=>e.clear && segDist([x,z],[px,pz],e.a,e.b)<.01)) continue;
    for (const yaw of angles) {
      if (!fits(site, px, pz, yaw, width, span)) continue;
      const level = u => terrain?.heightAt(px + Math.cos(yaw)*u, pz - Math.sin(yaw)*u) ?? y;
      const feet = span.map(level);
      const high = Math.max(...feet, level(-width/2), level(width/2), level(0));
      if (!Number.isFinite(high) || high - Math.min(...feet) > 2.2) continue;
      const clearance = single ? 3.25 : 2.56;
      const bottom = high + (total ? Math.max(clearance,total-height) : clearance + rnd(15)*.36);
      return { x:px, z:pz, yaw, width, height, bottom, feet, span };
    }
  }
  return null;
}
