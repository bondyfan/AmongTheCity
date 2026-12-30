import { CHUNK, LAYER_Y } from './config.js';
import { chunkKey } from './geo.js';
import { hash32, rnd01 } from './crowdsites.js';
import { worldPoint } from './sports/plan.js';
import { strip, inside, clearStrip, isLawn } from './outdoor-space.js';

const key = (x,z) => hash32(Math.round(x*10),Math.round(z*10),0xb411);
const dist2 = (a,b) => (a.x-b.x)**2+(a.z-b.z)**2;

// The pitch drape in meshes.js uses the higher of the raw and shaped soil.
export function playHeight(world,field,x,z) {
  const g = world.terrain, y = g.heightAt(x,z);
  return field.game ? Math.max(y,g.raw?.heightAt(x,z) ?? y)+.082 : y+LAYER_Y.green;
}

function level(world,s,field) {
  const mid = playHeight(world,field,s.x,s.z);
  for (let i=-5; i<=5; i++) {
    for (const side of [-.42,.42]) {
      const along = i*(s.a-.4)/5;
      const x = s.x+s.dx*along-s.dz*side, z = s.z+s.dz*along+s.dx*side;
      const y = playHeight(world,field,x,z);
      if (!Number.isFinite(y) || Math.abs(y-mid) > .16 || Math.abs((world.walkY?.(x,z) ?? y)-y) > .23 ||
          world.collide?.({x,z},.49,{aboveY:y+.3,yLo:y+.08,yHi:y+1.4,interior:true})) return false;
    }
  }
  return true;
}

export function playLane(world,f,seed) {
  const b = f._sport;
  if (!b?.pieces?.length || f.point) return null;
  // Search along either surveyed axis, keeping swing travel, the slide
  // runout, sandpit and the entirety of each toy footprint out of play.
  for (const turn of [0,1]) {
    const dx = turn ? -b.dz : b.dx, dz = turn ? b.dx : b.dz;
    const span = (turn ? b.W : b.L)/2, width = (turn ? b.L : b.W)/2;
    for (const half of [3.95,2.95]) {
      if (span < half || width < 1) continue;
      for (let j=0; j<16; j++) {
        const across = (j%2 ? -1 : 1)*(seed&1 ? 1 : -1)*(width-1)*((Math.floor(j/2)+1)/8);
        for (const k of [0,.62,-.62]) {
          const along = k*(span-half);
          const u = turn ? -across : along, v = turn ? along : across;
          if (b.pieces.some(p => Math.abs(u-p.u) < p.a+(turn ? .96 : half) &&
                                  Math.abs(v-p.v) < p.d+(turn ? half : .96))) continue;
          const [x,z] = worldPoint(b,u,v);
          const s = strip(x,z,dx,dz,half,.96);
          if (inside(s,f) && clearStrip(world.city.chunkIndex,s,{field:f}) && level(world,s,f)) return s;
        }
      }
    }
  }
  return null;
}

function lawnLane(world,cell,seed) {
  for (const r of cell.roads ?? []) {
    if (r.d || r.br || r.l || r.tunnel || !['footway','pedestrian'].includes(r.t)) continue;
    for (let i=1;i<r.p.length;i++) {
      const [x,z] = r.p[i-1], [ex,ez] = r.p[i], d = Math.hypot(ex-x,ez-z);
      if (d < 7 || d > 65) continue;
      const dx = (ex-x)/d, dz = (ez-z)/d;
      for (const sign of [-1,1]) {
        const off = sign*(2.85+(r.w || 2)/2);
        const s = strip((x+ex)/2-dz*off,(z+ez)/2+dx*off,dx,dz,3.54,.96);
        if (world.city.chunkIndex.get(chunkKey(s.x,s.z)) !== cell) continue;
        for (const f of cell.green) {
          if (!isLawn(f) || !inside(s,f) || !clearStrip(world.city.chunkIndex,s,{field:f})) continue;
          if (level(world,s,f)) return { ...s, seed, field:f };
        }
      }
    }
  }
  return null;
}

export function playChance(field,hour,weekend) {
  if (hour < 8 || hour > 20.25) return 0;
  const school = !weekend && hour < 13.5;
  const factor = school ? .28 : hour > 19 ? .57 : 1;
  return factor*(field ? .86 : .065);
}

// One candidate per lawn cell and per piece of surveyed playground land.
// Key caches by the streamed mesh. The longer-lived city index must never
// retain a mesh (or its resources) after this chunk has left the scene.
export class PlaySites {
  constructor(world) {
    this.world = world;
    this.plans = new WeakMap();
  }
  cache(built) {
    let m = this.plans.get(built);
    if (!m) this.plans.set(built,m=new Map());
    return m;
  }
  nearby(focus,hour,weekend,day) {
    const world = this.world, index = world.city.chunkIndex, seen = new Set(), out = [];
    const include = (s) => { if (s && dist2(s,focus) < 84**2) out.push(s); };
    for (let i=Math.floor((focus.x-90)/CHUNK); i<=Math.floor((focus.x+90)/CHUNK); i++)
      for (let j=Math.floor((focus.z-90)/CHUNK); j<=Math.floor((focus.z+90)/CHUNK); j++) {
        const id = i+','+j, cell = index.get(id);
        if (!cell?.green?.length) continue;
        for (const f of cell.green) {
          const b = f._sport;
          if (!b?.pieces || seen.has(b) || dist2(b,focus) > 112**2 || f.point) continue;
          seen.add(b);
          const seed = key(b.x,b.z);
          if (rnd01(hash32(seed,day)) >= playChance(true,hour,weekend)) continue;
          const built = world.built?.get(f._home);
          if (!built?.userData?.sports?.[f._id]) continue;
          const cache = this.cache(built);
          if (!cache.has(b)) {
            const s = playLane(world,f,seed);
            cache.set(b,s && {...s,field:f,seed});
          }
          include(cache.get(b));
        }
        const seed = key(i,j);
        const built = world.built?.get(id);
        if (!built || rnd01(hash32(seed,day)) >= playChance(false,hour,weekend)) continue;
        const cache = this.cache(built);
        if (!cache.has(cell)) cache.set(cell,lawnLane(world,cell,seed));
        include(cache.get(cell));
      }
    return out.sort((a,b)=>Number(!!b.field.game)-Number(!!a.field.game) || dist2(a,focus)-dist2(b,focus) || a.seed-b.seed);
  }
}
