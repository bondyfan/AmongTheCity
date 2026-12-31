// ---- where grass grows, answered in one array lookup ----------------------
// The first version of the grass asked, per candidate tuft, "is there a road
// within half its width, a car park polygon, a building, water, a green
// polygon?" — a few hundred distance and point-in-polygon tests each, several
// thousand times, in one frame, every time the player walked far enough. That
// is the stutter: the work is not the grass, it is the QUESTION.
//
// It is also the wrong shape of question. A road is a long thin thing and a
// candidate is a point; asking the point about every road is O(points × roads)
// when the answer only varies over the area the road actually covers. So turn
// it round and RASTERISE: walk each feature once, stamping the cells it covers
// into a byte per square metre of chunk. Cost stops depending on how many tufts
// you want and starts depending on how much ground the features cover, which is
// the thing that is actually bounded.
//
// After that the grass asks an array. 14 400 bytes per 120 m chunk, built once,
// reused for every rebuild of the ring that passes over it.
//
// The values are grass HEIGHT in centimetres — 0 means bare, and bare is what
// tarmac, paving, a building footprint and water all are. Height rather than a
// flag because the same raster then carries the difference between a mown verge
// and an unmown meadow, which is most of what stops a field looking like a lawn.

import { atSite, clearForCircuit } from './test-drive/course.js';
import { clearHallPlants } from './anti-strike/hall-site.js';
import { dealerSites, showBays } from './stores/showplaces.js';
import { stampPolygon } from './polygon-grid.js';
import { region } from './regions.js';
import { YardCover } from './grass-yard.js';
import { brookField, nearest as nearestBrook, section as bankSection } from './water/brook.js';
import { channelReach } from './water/brook-survey.js';
import { pavingBorder, onPaving, trimLawn } from './grass-paving.js';
import { trimMemorialPaths } from './staromak/lawn.js';
import { bankHeight } from './grass-slope.js';
import { pointOn } from './corridorgeom.js';
import { centreGrowth, trackFinish, trackRelief } from './forest-track.js';
import { trackBorders } from './forest-track-contact.js';
import { parcelHeight, PASTURE } from './meadow.js';
import { meadowBorders, meadowMargins } from './meadow-border.js';
import { eachGroundRing } from './surface-plan.js';
import { CHUNK, LAYER_Y } from './config.js';
import { chunkKey, bridgeDeckHeight, roadGradeY, polylineLength, streetOf, polygonArea } from './geo.js';
import { sealedGrid, forecourtDrive, SEAL_RES, isHardWay } from './sealed.js';
import { vergeAt, bayAt, BAY_W, KERB_W } from './streets.js';
import { hasHighwayVerge, motorwayVerge, vergeDrops, onMotorwayAsphalt } from './mwground.js';

// Half the diagonal of a raster cell. Resolve only the cells straddling
// an edge against the true survey, retaining the raster for every other cell.
const BORDER = .72;
const RES = 1;                        // m per mask cell
const N = CHUNK / RES;                // 120 cells a side
// Centimetres, and they are the REAL height the blades are built at — not an
// index into a range. A mown Czech lawn is 4–8 cm and that is under a pixel at
// any playable camera, so these are roughly double life size; past that it
// stops being grass and starts being a wheat field, which is what the first
// pass looked like.
// Only a confirmed raised lawn can override the generic kerb margin.
// Crossings, paths and other hard surfaces still write an absolute zero.
const VERGE_ONLY = 255;
const UNMAPPED = 13;                  // ground nobody mapped, kept short
const MOWN = 17;                      // a park, a garden, a verge
export const WOOD_GRASS = 23;         // grass in openings between trees
const czech = region().id === 'cz';
const MEADOW = PASTURE;

const MEADOW_TYPES = new Set(['meadow', 'grassland', 'heath', 'scrub', 'village_green']);
// A pitch is mown to the ground and a cemetery is mostly stone: both read
// wrong with tufts standing in them.
const BARE_GREEN = new Set(['pitch', 'cemetery']);

// Land-use "grass" includes fields as well as tiny medians. Test width
// on the whole parcel, never its clipped size in an individual chunk.
const wide = new WeakMap();
function openGrass(g) {
  if (!czech || g.t !== 'grass') return false;
  if (wide.has(g)) return wide.get(g);
  let x0=Infinity, x1=-Infinity, z0=Infinity, z1=-Infinity;
  for (const [x,z] of g.o) {
    x0=Math.min(x0,x); x1=Math.max(x1,x);
    z0=Math.min(z0,z); z1=Math.max(z1,z);
  }
  let area = Math.abs(polygonArea(g.o));
  for (const hole of g.i ?? []) area -= Math.abs(polygonArea(hole));
  const field = area > 5500 && area > Math.hypot(x1-x0,z1-z0)*19;
  wide.set(g,field);
  return field;
}

export class GrassMask {
  /** @param city the indexed city; @param ground the sealed-ground raster;
   *  @param terrain lets the mask see the corridor benching (shear zones) */
  constructor(city, ground = null, terrain = null, built = null, ribbonAt = null) {
    this.city = city;
    this.ground = ground;
    this.terrain = terrain;
    this.yards = built && czech ? new YardCover(built,ribbonAt) : null;
    this.masks = new Map();           // chunk key → Uint8Array(N*N)
    this.queue = [];                  // keys waiting to be rasterised
    this._queued = new Set();
  }

  /** Drop everything — a tile arriving changes what the ground is made of. */
  resetQueue() { this._pending = null; this.queue.length = 0; this._queued.clear(); }
  clear() { this.masks.clear(); this.resetQueue(); }

  /**
   * Drop only what a newly arrived tile actually changed. `clear()` threw away
   * every rasterised chunk in memory, and it is wired to EVERY city tile and
   * every ground-raster tile arrival — so one tile landing blanked the grass
   * for the whole world and it came back one 120 m block per frame. That is
   * the "loads in blocks" the player sees, and no amount of distance fading
   * hides it, because the holes are chunk-shaped rather than ring-shaped.
   * Include the one neighbouring row used by motorwayVerge on each side.
   */
  clearTile(tx, tz, tile) {
    if (tx === undefined || tz === undefined || !tile) { this.clear(); return; }
    const c0x = Math.floor((tx * tile) / CHUNK), c1x = Math.floor(((tx + 1) * tile) / CHUNK);
    const c0z = Math.floor((tz * tile) / CHUNK), c1z = Math.floor(((tz + 1) * tile) / CHUNK);
    // A tile arriving halfway through a raster invalidates its scratch
    // buffer as well. Its key stays at the head of the queue.
    if (this._pending) {
      const [x,z]=this.queue[0].split(',').map(Number);
      if (x>=c0x-1 && x<=c1x && z>=c0z-1 && z<=c1z) this._pending=null;
    }
    for (const key of [...this.masks.keys()]) {
      const [cx, cz] = key.split(',').map(Number);
      if (cx >= c0x - 1 && cx <= c1x && cz >= c0z - 1 && cz <= c1z) this.masks.delete(key);
    }
  }

  /**
   * Centimetres of grass at (x, z). Returns −1 for "not built yet", which is
   * NOT the same as 0: the caller leaves the ground alone rather than deciding
   * it is bare, and the chunk goes on the queue.
   */
  heightAt(x, z, raised = false, edge = null) {
    if (edge) {
      edge.distance = edge.second = Infinity;
      edge.dynamic = false; edge.floor = NaN; edge.track = false;
      edge.gradeX = edge.gradeZ = 0;
    }
    const key = chunkKey(x, z);
    const m = this.masks.get(key);
    if (!m) { this.request(key); return -1; }
    const cx = Math.floor(x / CHUNK) * CHUNK, cz = Math.floor(z / CHUNK) * CHUNK;
    let i = ((x - cx) / RES) | 0, j = ((z - cz) / RES) | 0;
    if (i < 0) i = 0; else if (i >= N) i = N - 1;
    if (j < 0) j = 0; else if (j >= N) j = N - 1;
    const index = j * N + i, cm = m[index];
    if (edge) {
      edge.dynamic = !!(m.yard?.[index] || m.cut?.[index]);
      edge.forest = m.woodEdge?.[index]===0;
      edge.bank = m.bank?.[index]===0;
    }
    if (cm && m.edges) {
      let centre = 0, floor = 0;
      // Only cells touching a road edge need a sub-metre test. The centre
      // sample alone can leave a staircase of bare cells next to a diagonal.
      for (let link=m.edges.get(index); link; link=link.next) {
        const {ax,az,dx,dz,len2} = link.segment;
        const t = Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/len2));
        const ex=x-ax-t*dx, ez=z-az-t*dz;
        const d=Math.hypot(ex,ez);
        const half=roadLimit(link.segment,t,ex,ez,raised);
        if (edge && d>0) {
          // A fan aligned with one kerb can still reach the crossing road.
          const gap=d-half;
          if (gap<edge.distance) {
            edge.second=edge.distance;
            edge.distance=gap;
            edge.nx=ex/d;
            edge.nz=ez/d;
          } else if (gap<edge.second) edge.second=gap;
        }
        if (d<=half) {
          const strip = link.segment.strip;
          if (!strip || !edge || raised || d>.33) return 0;
          const s = link.segment.start + t*link.segment.length;
          centre = centreGrowth(strip.road,x,z,s,d);
          if (!centre) return 0;
          const grade = roadGradeY(strip.road,s,this.terrain);
          if (grade==null) return 0;
          floor = grade + LAYER_Y.footway + trackRelief(half,strip.gauge,strip.kind,d);
        }
      }
      if (centre) {
        if (m.brookZone?.[index]===0 || m.paving?.[index] || m.yard?.[index]) return 0;
        edge.track = true;
        edge.distance = .38;
        edge.floor = floor;
        return centre;
      }
    }
    if (cm && m.paving?.[index] && !raised) {
      // The centre of a one-metre cell can be on the opposite side of
      // a diagonal verge. Covered paving does not suppress a mapped lawn.
      const lawn=m.lawns?.find(g=>inside(g.o,x,z) && !g.i?.some(h=>inside(h,x,z)));
      if (lawn) {
        if (edge) trimLawn(edge,x,z,lawn);
      } else {
        if (edge) edge.dynamic=true;
        if (onPaving(this.yards.ground(key),x,z,m.paving[index],edge)) return 0;
      }
    }
    if (raised && cm) return 24;
    if (cm && m.yard?.[index] && !this.yards.lawn(key,x,z,m.yard[index]===2)) return 0;
    // At a crest the tessellated park and the height field can diverge
    // just outside the cut. Follow the same triangles across that join
    // for the foreground, without indexing distant level chunks.
    if (cm && m.cut && (m.cut[index] || edge?.detail)) {
      const bank = m.cut[index] & BRIDGE_BANK;
      const y=bankHeight(this.yards,key,m.owners,x,z,bank ? edge : null);
      if (m.cut[index] && !Number.isFinite(y)) return 0;
      if (bank && edge && edge.gradeX**2+edge.gradeZ**2 > 1.5**2) return 0;
      if (edge && Number.isFinite(y)) edge.floor=y;
    }
    if (cm && cm!==VERGE_ONLY && m.brookZone?.[index]===0) {
      // The one metre mask is too coarse for a winding bank. Test roots in
      // its narrow margin and seat the dry fringe on the actual slope.
      const q=nearestBrook(m.brook,x,z);
      if(q && q.shore<q.bank) {
        const k=q.shore/q.bank;
        if(k<.51+.105*Math.sin(x*3.1+z*.91) || !this.terrain)return 0;
        if(edge)edge.floor=bankSection(q,x,z,this.terrain,this.terrain.heightAt(x,z)).y-.042;
        return Math.max(6,Math.round(cm*(.25+.75*k)));
      }
    }
    return cm === VERGE_ONLY ? 0 : cm;
  }

  request(key) {
    if (this.masks.has(key) || this._queued.has(key)) return;
    this._queued.add(key);
    this.queue.push(key);
  }

  /** Rasterise queued chunks until the budget runs out. Returns how many. */
  step(budgetMs = 2) {
    const t0 = performance.now();
    let n = 0;
    while (this.queue.length && performance.now() - t0 < budgetMs) {
      const key=this.queue[0];
      this._pending ??= this._raster(key);
      if (!this._pending.next().done) continue;
      this._pending=null;
      this.queue.shift();
      this._queued.delete(key);
      n++;
    }
    return n;
  }

  _build(key) {
    for (const _ of this._raster(key)) { /* synchronous callers need the whole mask */ }
  }

  // Yield between features and during expensive road cuts. Only publish
  // a complete tile so partial paving never leaks into the blade buffer.
  *_raster(key) {
    const cell = this.city.chunkIndex.get(key);
    const m = new Uint8Array(N * N);
    if (!cell) { this.masks.set(key,m); return; }                      // off the mapped world: no grass
    const [ci, cj] = key.split(',').map(Number);
    const x0 = ci * CHUNK, z0 = cj * CHUNK;

    // 1. Ground nobody mapped is a field — that is what the ground renders as,
    //    and a green floor with no blades in it is the thing this exists to fix.
    m.fill(UNMAPPED);

    // 2. Green polygons say how tall, and two of them say "none".
    for (const g of cell.green) {
      yield;
      if (!g.o || g.o.length < 3) continue;
      const h = BARE_GREEN.has(g.t) ? 0 : MEADOW_TYPES.has(g.t) || openGrass(g) ? MEADOW
        : czech && (g.t === 'forest' || g.t === 'wood') ? WOOD_GRASS : MOWN;
      fillPolygon(m, x0, z0, g.o, g.i, this.ultra ? parcelHeight(g,h) : h);
    }
    // A recreation area may have been indexed after its pitch.
    for (const g of cell.green) if (BARE_GREEN.has(g.t) && g.o?.length>=3)
      fillPolygon(m, x0, z0, g.o, g.i, 0);

    // 3. …and everything built on top of it says none. These come LAST because
    //    no beats yes: OSM draws a park straight over the path through it, and
    //    a tuft standing in the tarmac is worse than a bare verge.
    for (const p of cell.paved) if (p.o?.length >= 3) {
      yield;
      if (this.yards && p.t==='yard' && !p.s) {
        fillPolygon(m.yard ??= new Uint8Array(N*N), x0,z0,p.o,p.i,1);
      } else fillPolygon(m, x0, z0, p.o, p.i, 0);
    }
    for (const w of cell.water) if (w.o?.length >= 3) fillPolygon(m, x0, z0, w.o, w.i, 0);
    if(cell.brooks?.length) {
      m.brook=brookField(cell,x0,z0);
      m.brookZone=new Uint8Array(N*N).fill(1);
      for (const w of cell.brooks) stampLine(m.brookZone,x0,z0,w.p,channelReach(w)-3);
    }
    for (const w of cell.pools ?? []) if (w.outdoor) {
      fillPolygon(m, x0, z0, w.o, w.i, 0);
      stampLine(m, x0, z0, [...w.o, w.o[0]], .8);
    }
    for (const b of cell.buildings) if (b.o?.length >= 3) fillPolygon(m, x0, z0, b.o, b.i, 0);
    // Geometry and vegetation read the same rings, including the inlaid
    // stone between slabs. A half-cell diagonal covers off-centre roots.
    eachGroundRing(this.city, key, ring => {
      fillPolygon(m, x0, z0, ring, null, 0);
      stampLine(m, x0, z0, [...ring, ring[0]], 0.78);
    });
    // …and so does a courtyard that is a paved square, not a lawn: the hole of
    // a footprint holding one of PAVED_COURTS (Prague Castle's 2nd courtyard)
    if (x0 < PAVED_BOX[2] && x0 + CHUNK > PAVED_BOX[0] && z0 < PAVED_BOX[3] && z0 + CHUNK > PAVED_BOX[1]) {
      for (const b of cell.buildings) for (const h of b.i ?? []) {
        if (h.length >= 3 && PAVED_COURTS.some((p) => inside(h, p[0], p[1]))) fillPolygon(m, x0, z0, h, null, 0);
      }
    }
    // (a kerbed street's pavement reaches a couple of metres past its
    // carriageway, js/streets.js: no tufts through the paving)
    const border=this.ultra && meadowBorders(this.city.chunkIndex,ci,cj,cell);
    if (border) yield* meadowMargins(m,x0,z0,border,cell,stampLine);
    const ways = border ? border.roads : trackBorders(this.city.chunkIndex,ci,cj,cell.roads);
    const rails = border ? border.rails : cell.rails;
    for (const r of ways) {
      yield;
      const hw = (r.w ?? 3) / 2;
      if (r._serviceLoop) {
        const [x,z]=r._isl;
        stampLine(m,x0,z0,[[x,z],[x,z]],r._serviceLoop+BORDER);
      }
      if (r.br && this.terrain) {
        stampLine(m, x0, z0, r.p, hw + .6, -1, hw + .6, r, this.terrain);
        continue;
      }
      if (r.br) stampLine(m, x0, z0, r.p, hw + .6);
      else {
        const street = r.d && streetOf(r) ? r : null;
        const margin = street ? 7 + (r._bays ? BAY_W : 0) : 0;
        const trail = this.terrain && !r.d && r.t==='track' && hw>=1.2 && trackFinish(r,hw);
        const strip = trail && trail.kind!==4 ? {road:r,...trail} : null;
        stampLine(m, x0, z0, r.p, hw + margin + BORDER + (border ? 1.7 : 0), -1, hw, null, null, street ?? true, strip, !!border);
      }
      // The unmarked shoulder is gravel or paving, beyond it the bank
      // grows grass. A mapped lawn already tells us where that starts.
      if (hasHighwayVerge(r) && !r.br) stampLine(m, x0, z0, r.p, hw + 2.6, UNMAPPED);
    }
    for (const r of rails) {
      if (border && !r.br) stampLine(m,x0,z0,r.p,5,-1,2.6,null,null,true);
      else stampLine(m, x0, z0, r.p, 2.6, -1, 2.6, r.br ? r : null, this.terrain);
    }
    // On a slope leaves from the upper side can stick through a solid
    // wall above the lower path. Trim both sides along the actual line.
    for (const b of cell.barriers ?? []) {
      if (b.k !== 'wall' && b.k !== 'citywall' && b.k !== 'retaining') continue;
      const gap = (b._rim ? .21 : .06) + .21;
      stampLine(m, x0, z0, b.p, gap + BORDER, -1, gap, null, null, true);
    }
    // THE SHEAR ZONE. The chunk ground inside a road's corridor is benched to
    // the deck — flat over w/2 + 4.5 m, rising back at 55 % over a 5 m flare
    // (meshes.js clampUnderRoadsGen). A blade's height comes from the raw
    // height field, so on a road cut into a hillside every blade on the uphill
    // side of the bench stands on ground that is not there any more — "tráva
    // je nad realným terénem", floating up to the whole depth of the cut. The
    // blades that would float are cleared here, with the bench's own formula;
    // where the bench never bites (flat ground, embankments) nothing changes
    // and the verges keep their grass.
    if (this.terrain) {
      for (const r of ways) {
        if (!r.br && r.p?.length > 1) yield* shearLine(m, x0, z0, r, (r.w ?? 3) / 2 + 4.5, this.terrain);
      }
      for (const r of rails) {
        if (!r.br && r.p?.length > 1) yield* shearLine(m, x0, z0, r, 2.2 + 4.5, this.terrain);
      }
      if (this.yards) markBanks(m,this.city.chunkIndex,ci,cj);
      if (m.cut) {
        (m.owners ??= new Set()).add(key);
        for (const g of cell.green) if (g._home) m.owners.add(g._home);
      }
    }
    // …and so does ground the map never drew but plainly paved anyway: the
    // inside of a town square, which OSM plots as a web of footways on sett and
    // concrete and no area at all. Only UNMAPPED cells may be overruled here —
    // where OSM drew a lawn the lawn wins, because this is for the silence
    // between features and not an argument with the map.
    yield;
    const survey = this.ground?.rectsIn && cell.roads?.some(forecourtDrive) && !this.yards?.ground(key).material
      ? this.ground.rectsIn(x0,z0) : null;
    const sealed = sealedGrid(cell, ci, cj, this.terrain, this.city, null, survey);
    yield;
    if (sealed) {
      const step = SEAL_RES / RES;                    // mask cells per sealed cell
      const border = this.yards && pavingBorder(sealed);
      if (border) m.lawns=cell.green.filter(g=>g.t==='grass' && g.o?.length>=3);
      for (let j = 0; j < N; j++) {
        const sj = (j / step) | 0;
        for (let i = 0; i < N; i++) {
          const k = j * N + i;
          if (m[k] !== UNMAPPED && !(m[k]===MOWN && m.lawns?.length)) continue;
          const s=sj*(N/step)+((i/step)|0);
          if (border?.[s]) (m.paving ??= new Uint8Array(N*N))[k]=border[s];
          else if (sealed[s] && m[k]===UNMAPPED) m[k] = 0;
        }
      }
    }
    // …and a Prague square is wider than any closing. The Old Town Square is
    // a hundred metres of sett with a handful of named pedestrian ways across
    // it and no area at all, so the closing above left it a field with tufts
    // all over it. In Prague a hard pedestrian way NAMED as a square (náměstí)
    // paves the unmapped ground for SQUARE_REACH round it; a mapped lawn still wins.
    if (x0 < PRAHA_X1 && x0 > PRAHA_X0) {
      for (const r of cell.roads) {
        if (r.t === 'pedestrian' && isHardWay(r) && r.n && SQUARE_NAME.test(r.n)) stampLine(m, x0, z0, r.p, SQUARE_REACH, UNMAPPED);
      }
      if (czech) trimMemorialPaths(m,x0,z0,N,RES);
    }
    // …and the classifier's sealed ground says none too. The raster is 4 m
    // cells; asking at each mask metre keeps its edges where it drew them.
    // (except in a motorway's verge, where the mesher drops those cells and
    // draws the field: js/mwground.js)
    if (this.ground) {
      let verge;
      for (let j = 0; j < N; j++) {
        if (j%12===0) yield;
        for (let i = 0; i < N; i++) {
          // Inferred four-metre rectangles sit BELOW mapped lawns. A
          // neighbouring roof or pavement must not erase the entire lawn.
          if (m[j * N + i] !== UNMAPPED || !(this.ground.classAt(x0 + i + 0.5, z0 + j + 0.5) > 0)) continue;
          if (verge === undefined) verge = motorwayVerge(cell, ci, cj, this.city);
          // (the band holds the carriageway too: no tufts on its asphalt)
          // With a photo the renderer omits the inferred plate. Only
          // positive evidence of green there can reopen a classified cell.
          if (verge && onMotorwayAsphalt(cell, x0 + i + 0.5, z0 + j + 0.5)) m[j * N + i] = 0;
          else if (!vergeDrops(verge, ci, cj, x0 + i + 0.5, z0 + j + 0.5)) {
            if (this.yards) (m.yard ??= new Uint8Array(N*N))[j*N+i]=2;
            else m[j*N+i]=0;
          }
        }
      }
    }
    if (czech && atSite(x0+CHUNK/2,z0+CHUNK/2,CHUNK/2+120)) {
      for (let j=0;j<N;j++) {
        if (j%8===0) yield;
        for (let i=0;i<N;i++) {
          const x=x0+(i+.5)*RES,z=z0+(j+.5)*RES;
          if (clearForCircuit(x,z,.85)) m[j*N+i]=0;
          else if (atSite(x,z) && m[j*N+i]) m[j*N+i]=MOWN;
        }
      }
    }
    if (czech) clearHallPlants(m,N,RES,x0,z0);
    const dealers=dealerSites(ci,cj);
    if (dealers) clearDealerPaving(m,x0,z0,dealers);
    this.masks.set(key,m);
  }
}

// Showroom asphalt streams separately from the map's parking polygons.
// Clear the stalls, their pull-out strips and the paved approach just once
// per affected chunk, including a cell margin for blades at the edge.
function clearDealerPaving(m,x0,z0,dealers) {
  function strip(x,z,nx,nz,half,lo,hi) {
    const point=(u,v)=>[x+nz*u+nx*v,z-nx*u+nz*v];
    fillPolygon(m,x0,z0,[point(-half,lo),point(half,lo),point(half,hi),point(-half,hi)],null,0);
  }
  for (const p of dealers) {
    const a=p.lot[0]/10000,nx=Math.sin(a),nz=Math.cos(a);
    let reach=9.6;
    for (const b of showBays(p)) {
      strip(b.x,b.z,b.nx,b.nz,2.52,-6.62,6.62);
      reach=Math.max(reach,(b.x-p.x)*nx+(b.z-p.z)*nz+6);
    }
    if (p.front!=null) strip(p.x,p.z,nx,nz,5.9,-2.5,Math.min(23.6,reach)+1.9);
    else strip(p.x,p.z,nx,nz,4.95,-3.75,3.75);
  }
}

// ---- rasterisers -----------------------------------------------------------
// Both write into the chunk's own N×N grid and clip to it, so a feature
// straddling two chunks stamps the part that belongs to each and nothing else.

const BRIDGE_BANK = 2;
// Slopes can cross the cell boundary beyond the road mask's margin.
function markBanks(m,index,ci,cj) {
  const seen = new Set();
  for (let i=ci-1; i<=ci+1; i++) for (let j=cj-1; j<=cj+1; j++) {
    for (const r of index.get(i+','+j)?.roads ?? []) {
      if (!r._abut?.length || !r.d || r.br || seen.has(r)) continue;
      seen.add(r);
      for (const at of r._abut) markBank(m,ci*CHUNK,cj*CHUNK,r,at);
    }
  }
}

// At an abutment the bank continues down the sides and underneath the
// span. Include one survey interval past the lip, even outside the cut
// of the upper road. Only the rendered triangles know the lower slope.
function markBank(m,x0,z0,r,at) {
  const {x,z} = pointOn(r,at);
  const radius = (r.w ?? 3)/2 + 20;
  if (x+radius<x0 || x-radius>x0+CHUNK) return;
  const j0 = Math.max(0,Math.ceil((z-radius-z0)/RES-.5));
  const j1 = Math.min(N-1,Math.floor((z+radius-z0)/RES-.5));
  for (let j=j0; j<=j1; j++) {
    const dx=Math.sqrt(Math.max(0,radius**2-(z0+(j+.5)*RES-z)**2));
    const a=Math.max(0,Math.ceil((x-dx-x0)/RES-.5));
    const b=Math.min(N-1,Math.floor((x+dx-x0)/RES-.5));
    if (b<a) continue;
    (m.cut ??= new Uint8Array(N*N)).fill(BRIDGE_BANK,j*N+a,j*N+b+1);
    if (r._home) (m.owners ??= new Set()).add(r._home);
  }
}

/**
 * Clear cells whose raw ground stands above the corridor bench — the cap is
 * clampUnderRoadsGen's own: gy + lay − 0.05, rising at 55 % past the flat band.
 * Only cells still carrying grass pay for a terrain read, and only those whose
 * raw height clears the cap pay for the road profile.
 */
const SHEAR_FLARE = 5, SHEAR_OVER = 0.3;
function* shearLine(m, x0, z0, r, hw, terrain) {
  const pts = r.p;
  r._len ??= polylineLength(pts);
  const reach = hw + SHEAR_FLARE, reach2 = reach * reach;
  let along = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const ax = pts[k][0], az = pts[k][1], bx = pts[k + 1][0], bz = pts[k + 1][1];
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - x0) / RES));
    const i1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + reach - x0) / RES));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - reach - z0) / RES));
    const j1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + reach - z0) / RES));
    const dx = bx - ax, dz = bz - az;
    const L = Math.hypot(dx, dz), len2 = dx * dx + dz * dz || 1e-9;
    if (i1 >= i0 && j1 >= j0) {
      for (let j = j0; j <= j1; j++) {
        if ((j-j0)%6===0) yield;
        const pz = z0 + (j + 0.5) * RES;
        for (let i = i0; i <= i1; i++) {
          if (!m[j * N + i]) continue;
          const px = x0 + (i + 0.5) * RES;
          let t = ((px - ax) * dx + (pz - az) * dz) / len2;
          if (t < 0) t = 0; else if (t > 1) t = 1;
          const ex = px - (ax + dx * t), ez = pz - (az + dz * t);
          const d2 = ex * ex + ez * ez;
          if (d2 > reach2) continue;
          const d = Math.sqrt(d2);
          const gy = roadGradeY(r, along + L * t, terrain);
          if (!Number.isFinite(gy)) continue;
          const cap = gy + LAYER_Y.road - 0.05 + (d > hw ? (d - hw) * 0.55 : 0);
          if (terrain.heightAt(px, pz) > cap + SHEAR_OVER)
            (m.cut ??= new Uint8Array(N*N))[j*N+i]=1;
        }
      }
    }
    along += L;
  }
}

/** Even-odd scanline fill of a ring with holes, at the row centres. */
export function fillPolygon(m, x0, z0, outer, holes, value) {
  stampPolygon(m,N,RES,x0,z0,outer,holes,value);
}

/** Stamp a corridor of half-width `hw` around a polyline. */
// Prague's old town, by x: the only place the square rule above runs
const PRAHA_X0 = -110000, PRAHA_X1 = -85000;
// Courtyards inside a building's footprint that are paved (js/landmarks-hrad.js
// models the castle round them): a point in each, and the box they lie in.
const PAVED_COURTS = [[-97228.4, -6512.8]];
const PAVED_BOX = [-97400, -6700, -97000, -6350];
const inside = (r, x, z) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};
const SQUARE_NAME = /náměstí/i, SQUARE_REACH = 45;

// Sidewalks and bus bays vary along a street. A raised grass triangle
// already has an exact footprint, so it only needs to clear the kerb.
function roadLimit(segment,t,ex,ez,raised) {
  const {street,half,start,length,dx,dz} = segment;
  if (!street) return half;
  const e = ex*dz-ez*dx >= 0 ? 1 : -1;
  const s = start+t*length, v = vergeAt(street,s,e>0 ? 1 : 0);
  return half + bayAt(street,s,e) + (raised && v.t===2 ? Math.min(KERB_W,v.w) : v.w);
}

/** Clear the cells within hw of a polyline (only those holding `only`, when given). */
export function stampLine(m, x0, z0, pts, hw, only = -1, kerb = hw, bridge = null, terrain = null, exact = false, strip = null, shoulder = false) {
  let along = 0;
  if (!pts || pts.length < 2) return;
  const hw2 = hw * hw;
  for (let k = 0; k < pts.length - 1; k++) {
    const ax = pts[k][0], az = pts[k][1], bx = pts[k + 1][0], bz = pts[k + 1][1];
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - hw - x0) / RES));
    const i1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + hw - x0) / RES));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - hw - z0) / RES));
    const j1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + hw - z0) / RES));
    const start = along;
    const street = exact && exact!==true ? exact : null;
    const length = (bridge && terrain) || street || strip ? Math.hypot(bx-ax,bz-az) : 0;
    along += length;
    if (i1 < i0 || j1 < j0) continue;
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1e-9;
    const segment = exact ? {ax,az,dx,dz,len2,half:kerb,street,start,length,strip} : null;
    const single = segment && {segment,next:null};
    const inside2 = Math.max(0, kerb-BORDER)**2;
    for (let j = j0; j <= j1; j++) {
      const pz = z0 + (j + 0.5) * RES;
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * RES;
        let t = ((px - ax) * dx + (pz - az) * dz) / len2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const ex = px - (ax + dx * t), ez = pz - (az + dz * t);
        const d2 = ex * ex + ez * ez, index = j * N + i;
        if (d2 <= hw2 && m[index] && (only < 0 || m[index] === only)) {
          if (segment) {
            if (!strip && d2 < inside2) m[index] = 0;
            else {
              if (street) {
                const limit = roadLimit(segment,t,ex,ez,false), d = Math.sqrt(d2);
                if (d>limit+(shoulder ? 2.42 : 1)) continue;
                if (d<limit-1.) { m[index] = VERGE_ONLY; continue; }
              }
              const edges = m.edges ??= new Map();
              const other = edges.get(index);
              edges.set(index,other ? {segment,next:other} : single);
            }
            continue;
          }
          // A span seals the head of the ramp, never a separate lawn below.
          if (length && bridgeDeckHeight(bridge, start + t*length, terrain)
            > terrain.heightAt(px,pz) + 1.25) continue;
          m[index] = d2 > kerb * kerb ? VERGE_ONLY : 0;
        }
      }
    }
  }
}

export const _test = { N, RES, UNMAPPED, MOWN, MEADOW, fillPolygon, stampLine };
