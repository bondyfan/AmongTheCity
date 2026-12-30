// Derive a plot from the front door, neighbouring footprints and road profile.
// Use the same geometry for the renderer and the physics probes in all regions.
import { chunkKey, distPointToSegment, polygonArea, streetOf } from './geo.js';
import { wallDistance } from './tree-clearance.js';
import { classify, entranceOf } from './interiors.js';
import { alongRoad, near, ready, vicinity } from './plot-site.js';
import { isSurveyedGarden, surveyedRuns } from './brozanska-ultra/garden-limits.js';
import { enclose } from './garden-boundary.js';
import { distance, mix } from './garden-parcel.js';
import { dogYard } from './garden-dog-yard.js';
import { sprinklerSite } from './lawn-sprinkler.js';
import { kitchenGarden } from './village-gardens/site.js';
import { waterwaysIn } from './meshes.js';
import { district, VILLAGE, SUBURB } from './czech-districts.js';

const margins = {
  buildings: .64, rails: 3, water: 1, waterways: 1.2, paved: .26, barriers: .85,
  trees: .65, pois: 1.4, furniture: 1, crossings: 3.2, signals: 1.3, signs: 1, venues: 2,
};
const domestic = /^(house|detached|semidetached_house|bungalow|cabin|residential|terrace|allotment_house)$/;
export function gardenHouse(f) {
  if (!f.o?.length || f.sealed || f.y > 0 || f._runway || f.u || f._counter) return false;
  // classify() also guesses 'house' for roofs, service buildings and shelters.
  if (!domestic.test(f.t) && ((f.t && f.t !== 'yes') || f.n)) return false;
  const area = Math.abs(f._area ?? polygonArea(f.o));
  return area >= 28 && area <= 390 && classify(f) === 'house';
}

const street = /^(residential|unclassified|living_street|tertiary|secondary|primary|road)$/;

function front(site, d, village) {
  const roads = [], choices = [];
  for (const r of site.roads) {
    if (!r.p || r.tun || r.tunnel || r.br || !near(r, d.x, d.z, 51 + (r.w || 0) / 2)) continue;
    if (r._runway || /^(runway|taxiway|taxilane|airstrip)$/.test(r.t)) return;
    if (r.d && r._vg === undefined) streetOf(r);
    const q = alongRoad(r, d.x, d.z);
    if (!q) continue;
    roads.push(r);
    if (!r.d || !(street.test(r.t) || village && r.t==='service') ||
        q.gap < (village ? -1.5 : 1.32) || q.gap > (village ? 38 : 15) || !q.dist) continue;
    const nx = (q.x - d.x) / q.dist, nz = (q.z - d.z) / q.dist;
    if (nx * d.nx + nz * d.nz < (village ? .68 : .78) ||
        Math.abs(nx * q.ux + nz * q.uz) > (village ? .48 : .09)) continue;
    choices.push({ nx, nz, gap:q.gap, center:q.dist, road:r });
  }
  choices.sort((a,b) => a.gap-b.gap || a.nx-b.nx || a.nz-b.nz);
  if (!choices.length) {
    // Rear houses and cottages off the mapped road network still have a
    // door. Stay close to it, and do not invent a long paved approach.
    if (village) return {nx:d.nx,nz:d.nz,depth:3.3,center:6,roads,inferred:true};
    return;
  }
  const { nx, nz, gap, center, road } = choices[0];
  // Mapped sidewalks beside the carriageway can extend beyond its verge.
  let edge = gap;
  for (const r of roads) {
    if (r.d) continue;
    const q = alongRoad(r, d.x, d.z);
    if (Math.abs(nx * q.ux + nz * q.uz) < .3 &&
        (q.x-d.x)*nx + (q.z-d.z)*nz > 0) edge = Math.min(edge, q.gap);
  }
  return { nx, nz, depth:Math.min(edge-.42,11), center, roads, road, inferred:edge>11.42 };
}

// Project mapped barriers onto the frontage, clipping each segment to
// the strip from the facade to the road axis. Widened roads sometimes
// cover a surveyed fence, including one side of a gate on Cihelna.
function reserveBarriers(reserved, item, door, {nx,nz,center}) {
  let prev;
  for (const [x,z] of item.p) {
    const u = (x-door.x)*nz - (z-door.z)*nx;
    const t = (x-door.x)*nx + (z-door.z)*nz;
    if (prev && Math.max(t,prev.t)>=0 && Math.min(t,prev.t)<=center) {
      const dt = t-prev.t;
      const at = v => prev.u + (u-prev.u)*Math.max(0,Math.min(1,(v-prev.t)/dt));
      const a = dt ? at(0) : prev.u, b = dt ? at(center) : u;
      const aligned=item.k==='fence' && Math.abs(dt)<.05 && Math.abs(a-b)>1;
      reserved.push([Math.min(a,b)-.86, Math.max(a,b)+.86,'barrier',
        aligned ? Math.min(t,prev.t) : undefined,item]);
    }
    prev = {u,t};
  }
}

// Two surveyed endpoints, or a gate cut by the mapped fence renderer,
// can already supply the street edge. Join the other sides just inside
// that line. A wall straight across the entrance must never be treated
// as a gate, even when it is marked as a fence.
function mappedEntrance(reserved,d,{nx,nz,depth}) {
  for (const [l,h,,t,item] of reserved) {
    if (!(t>=1 && t<=depth+.06)) continue;
    for (const [x,z] of item._metalGates ?? []) {
      const s=(x-d.x)*nz-(z-d.z)*nx;
      if (Math.abs(s)<1 && s>l+.86 && s<h-.86 && Math.abs((x-d.x)*nx+(z-d.z)*nz-t)<.8)
        return {depth:t-.04,l:s-2.2,h:s+2.2,gated:item};
    }
    const left=h-.86;
    if (left>-.85 || left< -3) continue;
    for (const [a,,,u] of reserved) {
      const right=a+.86;
      if (Math.abs(u-t)<.03 && right>=.85 && right<=3)
        return {depth:Math.min(t,u)-.04,l:left,h:right};
    }
  }
}

function clearance(site, f, d, face) {
  const { nx, nz, depth, roads } = face;
  const point = (u, t = face.depth) => ({ x:d.x + nx*t + nz*u, z:d.z + nz*t - nx*u });
  const obstacles = [], reserved = [], home = [f];
  for (const [layer, margin] of Object.entries(margins)) {
    for (const item of site[layer]) {
      const r = layer === 'waterways' ? margin + (item.w || 0)/2
        : layer === 'buildings' && /garage|carport/.test(item.t) ? 3.4 : margin;
      if (!near(item, d.x, d.z, r + (layer === 'buildings' ? 64 : 48))) continue;
      const shared = layer === 'buildings' && item !== f && item.o &&
        (domestic.test(item.t) || item.t === 'yes' || !item.t) &&
        item.o.some(([x,z]) => (x-d.x)*nx+(z-d.z)*nz < depth);
      obstacles.push([item, r, layer, shared]);
      if (layer === 'barriers' && item.p && !face.surveyed) reserveBarriers(reserved,item,d,face);
      // Reserve an unmarked garage approach only on the side it can
      // actually be reached from. An L-shaped house can hide the garage.
      if (layer === 'buildings' && /garage|carport/.test(item.t) && item.o &&
          near(item,d.x,d.z,20) && item.o.some(([x,z]) => (x-d.x)*nx+(z-d.z)*nz < depth)) {
        const offsets = item.o.map(([x,z]) => (x-d.x)*nz - (z-d.z)*nx);
        const l=Math.min(...offsets), h=Math.max(...offsets);
        const end=Math.max(...item.o.map(([x,z]) => (x-d.x)*nx+(z-d.z)*nz));
        let hidden=false;
        for (let t=end;t<depth;t+=.5) {
          const p=point((l+h)*.5,t);
          if (near(f,p.x,p.z,.12)) { hidden=true; break; }
        }
        if (!hidden) reserved.push([l-.65,h+.65,'garage']);
      }
    }
  }
  function clear(p, pad = 0, path = false) {
    const u = (p.x-d.x)*nz - (p.z-d.z)*nx;
    if (reserved.some(([a,b]) => u > a-pad && u < b+pad)) return false;
    // Divide a shared frontage by distance to the two footprints. This
    // also protects a shorter neighbour's entry at a bend in a terrace.
    const limit = wallDistance(home,p.x,p.z)+.14;
    for (const [item,r,,shared] of obstacles) {
      if (path && item === f) continue;
      if (near(item, p.x, p.z, (shared ? Math.max(r,limit) : r)+pad)) return false;
    }
    for (const r of roads) {
      const gap = alongRoad(r, p.x, p.z).gap;
      if (gap < pad + (r.d && !street.test(r.t) ? .75 : path ? .015 : .26)) return false;
    }
    return true;
  }
  return { point, clear, obstacles, reserved, roads };
}

function streetRuns(f, d, face, { point, clear, obstacles, reserved }) {
  const { nx, nz, depth } = face;
  if (reserved.some(([a,b]) => a < 0 && b > 0)) return;
  // Do not fence a house behind a first row of buildings or existing walls.
  const approach = Math.ceil(depth / .45);
  for (let i=1; i<=approach; i++) {
    const p = point(0, depth*i/approach);
    if (obstacles.some(([item,r]) => item !== f && (item.o || item.k) && near(item,p.x,p.z,r))) return;
  }
  // Restrict each side to the house's own frontage. Leave both the normal
  // approach to the door and the shortest path from the pavement open.
  const skew = depth * (d.nx*nz - d.nz*nx) / (d.nx*nx + d.nz*nz);
  const runs = [], posts = [];
  for (const side of [-1,1]) {
    const start = Math.max(1.05, d.w/2 + .31) + Math.max(0, side*skew);
    let extent = 0;
    for (const [x,z] of f.o) {
      if ((x-d.x)*nx + (z-d.z)*nz < -4) continue;
      extent = Math.max(extent, side*((x-d.x)*nz - (z-d.z)*nx));
    }
    const end = Math.min(10, extent - .22);
    if (end-start < 1.12) continue;
    // Keep only the longest clear part on each side. This trims driveways,
    // paths and existing walls without filling gaps with isolated posts.
    const n = Math.ceil((end-start)/.32), step = (end-start)/n;
    let first = 0, lo = 0, hi = 0;
    for (let i=0; i<=n; i++) {
      if (!clear(point(side*(start+step*i)))) first = i+1;
      else if (i-first > hi-lo) { lo=first; hi=i; }
    }
    if ((hi-lo)*step < 1.1) continue;
    const u = side*(start+step*hi);
    const post = point(side*(start+step*lo));
    if (!lo) posts.push(post);
    runs.push([post, point(u)]);
    if (hi !== n || depth < 2.4) continue;
    let length = 0;
    for (let i=1; i<=Math.min(11, (depth-.85)/.32); i++) {
      if (!clear(point(u,depth-.32*i))) break;
      length=.32*i;
    }
    if (length >= 1.2) runs.push([point(u), point(u,depth-length)]);
  }
  const gates = posts.length === 2 && Math.abs(skew)<.6
    ? [{ post:posts[f._id & 1], at:point(0) }] : [];
  return { runs, gates };
}

function split(runs, ground, custom, whole) {
  const sections = [];
  for (const run of runs) {
    const [a,b]=run;
    const length = distance(a,b);
    const count = Math.ceil(length / (run.side ? 2.65 : custom ? 2.23 : 2.12));
    let previous = ground(a);
    for (let i=1; i<=count; i++) {
      const p = ground(mix(a,b,i/count));
      const pair=[previous,p];
      if (run.side) pair.side=true;
      if (custom || Math.abs(previous.y-p.y) < (whole ? .34 : .22) * length/count) sections.push(pair);
      else if (whole) return [];
      previous = p;
    }
  }
  return sections;
}

// The footpath is a thin finish above the turf, entirely inside the
// opening. Reject the whole walk if even one row runs into an obstacle.
function approach({ depth, surveyed }, { point, clear }, ground) {
  if (depth < 1.16) return [];
  const length = depth - (surveyed ? .83 : .45);
  const path = [], count = Math.ceil(length/.55);
  for (let i=0; i<=count; ++i) {
    const t = .65 + length*i/count;
    const row = [];
    for (const u of [-.62,0,.62]) {
      const p = point(u,t);
      if (!clear(p,0,true)) return [];
      const q = ground(p);
      q.y += .083;
      if ((i && Math.abs(q.y-path[i-1][row.length].y)>.14) ||
          (row.length && Math.abs(q.y-row.at(-1).y)>.12)) return [];
      row.push(q);
    }
    path.push(row);
  }
  return path;
}

function planting(sections, d, face, site, ground, gate) {
  const {nx,nz} = face, beds = [];
  for (const [a,b] of sections) {
    if (Math.abs((b.x-a.x)*nx+(b.z-a.z)*nz) > .52*distance(a,b)) continue;
    const p = mix(a,b,.5);
    p.x -= nx*.79;
    p.z -= nz*.79;
    // Keep shrubs off the open leaf, both paths to the threshold and
    // the side returns. A bed uses at most .53 m around its centre.
    if (Math.abs((p.x-d.x)*nz-(p.z-d.z)*nx)<1.42 ||
        Math.abs((p.x-d.x)*d.nz-(p.z-d.z)*d.nx)<1.47 ||
        gate && distance(p,gate[1])<.85 || !site.clear(p,.5)) continue;
    if (sections.some(([l,r]) => distPointToSegment(p.x,p.z,l.x,l.z,r.x,r.z)<.67)) continue;
    const q = ground(p);
    if (Math.abs(q.y-(a.y+b.y)*.5)<.29) beds.push(q);
  }
  return beds;
}

// null means a tile is still in flight. false is a definitive absence.
export function gardenPlan(world, f, region) {
  if (!gardenHouse(f)) return false;
  const { city, terrain } = world;
  if (!ready(city, ...f.o[0], 40)) return null;
  const cell = city.chunkIndex.get(chunkKey(...f.o[0]));
  const d = entranceOf(f, cell?.roads, cell?.buildings);
  if (!d || d.len < 3) return false;
  if (!ready(city, d.x, d.z, 68)) return null;
  const local = vicinity(city, d.x, d.z, 68, waterwaysIn);
  const custom = region === 'cz' && surveyedRuns({id:f._id, entrance:d});
  if (region==='cz' && !custom) {
    for (const other of local.buildings) {
      if (!isSurveyedGarden(other._id)) continue;
      const c=city.chunkIndex.get(chunkKey(...other.o[0]));
      const manual=surveyedRuns({id:other._id,entrance:entranceOf(other,c?.roads,c?.buildings)});
      if (manual) for (const run of manual.runs) local.barriers.add({p:run.map(p=>[p.x,p.z])});
    }
  }
  const village = region==='cz' && [VILLAGE,SUBURB].includes(district(f));
  const frontage = front(local,d,village);
  const face = custom ? { ...custom, surveyed:true, roads:frontage?.roads ?? [] } : frontage;
  if (!face || face.depth < (village ? -2.2 : .9)) return false;
  face.village=village;
  const site = clearance(local,f,d,face);
  site.city=city;
  let waiting = false;
  function ground({x,z}) {
    const y = terrain.heightAt(x,z);
    if (terrain.ready?.(x,z) === false || !Number.isFinite(y)) waiting = true;
    return {x,y,z};
  }
  if (!custom) {
    // Set back from parking bays, a rising verge and bends. Never leave a
    // disconnected set of sides if the remaining street edge is unusable.
    let boundary;
    const original=face.depth;
    face.mapped=mappedEntrance(site.reserved,d,face);
    const options=face.mapped ? [face.mapped.depth] :
      village ? [original,Math.min(original-.72,3.3),-2.15] : [original];
    for (const depth of options) {
      if (depth< -2.2) continue;
      face.depth=depth;
      boundary=enclose(f,d,face,site,gardenHouse,ground);
      if (!boundary && village && !waiting) {
        face.compact=true;
        boundary=enclose(f,d,face,site,gardenHouse,ground);
        face.compact=false;
      }
      if (boundary || waiting) break;
    }
    if (boundary) {
      const sections=split(boundary.runs,ground,false,true);
      if (waiting) return null;
      if (sections.length) {
        const {poly,drives,gate,openings}=boundary;
        const beds=planting(sections.filter(pair=>!pair.side),d,face,site,ground,gate)
          .filter(p=>!drives.some(([a,b])=>distPointToSegment(p.x,p.z,a.x,a.z,b.x,b.z)<.87));
        const plan={sections,drives,gate,openings,poly,closed:true,door:d,nx:face.nx,nz:face.nz,
          beds,path:face.inferred ? [] : approach(face,site,ground)};
        plan.yard=dogYard(region,f,site,plan,ground);
        plan.sprinkler=sprinklerSite(region,f._id,plan,site,ground);
        if (village) plan.kitchen=kitchenGarden(f,site,plan,ground,world.ground);
        if (plan.yard) {
          // Moving leaves replace the decorative open ones at every access.
          plan.gate=undefined;
          plan.drives=[];
        }
        return waiting ? null : plan;
      }
    }
    face.depth=original;
    if (original<.75 || face.inferred) return waiting ? null : false;
  }
  if (waiting) return null;
  const boundary = custom || streetRuns(f,d,face,site);
  if (!boundary?.runs.length) return false;
  const sections = split(boundary.runs, ground, custom);
  if (waiting) return null;
  if (!sections.length) return false;
  // An open leaf swings into the lot and away from the pedestrian.
  let gate;
  for (const {post,at} of boundary.gates) {
    if (!sections.some(pair=>pair.some(p=>distance(p,post)<.01))) continue;
    const outward = mix(post,at,-.17);
    const tip = ground({x:outward.x-face.nx*1.25,z:outward.z-face.nz*1.25});
    const base = ground(post);
    if (Math.abs(tip.y-base.y) < .14 && [1/3,2/3,1].every(t=>site.clear(mix(base,tip,t)))) {
      gate = [base,tip];
      break;
    }
  }
  const beds = planting(sections,d,face,site,ground,gate);
  const path = approach(face,site,ground);
  if (waiting) return null;
  return { sections, gate, beds, path, door:d, nx:face.nx, nz:face.nz };
}
