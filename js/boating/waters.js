import { CHUNK } from '../config.js';
import { chunkKey, pointInPolygon, distPointToSegment, bridgeDeckHeight } from '../geo.js';
import { clipRingToRect, waterwaysIn, waterLevelAt } from '../meshes.js';
import { riverFlowAt, isPooled, WEIRS, crestDist } from '../riverpools.js';
import { channels, crossings, FLOW_REACH } from '../water/field.js';
import { MAX_POOL_STEP, poolLevel } from '../pools/level.js';
import { nearPool } from '../pools/catalog.js';
import { ocean, supportsBoats } from './navigation.js';
import { pierApproach } from '../piers/approach.js';

const clamp = x => Math.max(0, Math.min(1,x));
function smooth(a,b,x) {
  const t = clamp((x-a)/(b-a));
  return t*t*(3-2*t);
}

// Same linear coastline sampling and surface swell as mahe/sea.js.
function coast(sea,x,z) {
  const u = sea.uniforms, box = u.uBox.value;
  if (!u.uHas.value) return 0;
  const {width:w,height:h,data} = u.uMap.value.image;
  const a = (x-box.x)/box.z, b = (z-box.y)/box.w;
  if (a<0 || a>1 || b<0 || b>1) return 36;
  const i = Math.max(0,Math.min(w-1,a*w-.5)), j = Math.max(0,Math.min(h-1,b*h-.5));
  const l = Math.floor(i), r = Math.min(w-1,l+1), top = Math.floor(j), bottom = Math.min(h-1,top+1);
  const row = k => data[2*(k*w+l)]*(1-i+l)+data[2*(k*w+r)]*(i-l);
  return .1*(row(top)*(1-j+top)+row(bottom)*(j-top));
}

export function swell(x,z,t,d,wind) {
  return (.215*Math.sin(-.121*x-.078*z-1.19*t)+.096*Math.sin(-.084*x-.217*z-1.51*t))
    *(.16*smooth(.2,2,d)+.84*smooth(2,11,d))*wind;
}

export class Waters {
  constructor(world, sea) {
    this.world = world;
    this.sea = sea;
    this.cache = new WeakMap();
  }

  // Use only the granite actually placed on the island. Bin the footprints
  // once when the async island layer arrives, including neighbouring cells.
  indexRocks(group) {
    if(!group || this.rocks) return;
    this.rocks=new Map();
    for(const mesh of group.children) for(const [x,z,r] of mesh.userData.items) {
      const radius=r*1.12;
      for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
        const key=chunkKey(x+i*CHUNK,z+j*CHUNK);
        if(!this.rocks.has(key)) this.rocks.set(key,[]);
        this.rocks.get(key).push([x,z,radius]);
      }
    }
  }

  // Local ring cuts are sufficient for occupancy. The original feature
  // remains the source of levels, current direction and mooring sites.
  local(x,z) {
    const key = chunkKey(x,z), city = this.world.city, cell = city.chunkIndex.get(key);
    if (!cell?.water?.length && !this.sea) return null;
    if (!cell) return null;
    const saved = this.cache.get(cell);
    if (saved && saved.n===cell.water.length && saved.m===cell.roads.length &&
        saved.first===cell.water[0]) return saved;
    const a = Math.floor(x/CHUNK)*CHUNK, b = Math.floor(z/CHUNK)*CHUNK;
    const cut = r => clipRingToRect(r,a-1,b-1,a+CHUNK+1,b+CHUNK+1);
    const near = pad => (p,q) => Math.min(p[0],q[0])<=a+CHUNK+pad && Math.max(p[0],q[0])>=a-pad
      && Math.min(p[1],q[1])<=b+CHUNK+pad && Math.max(p[1],q[1])>=b-pad;
    const parts = [];
    for (const f of cell.water) {
      const o = f.o && cut(f.o);
      if (o) parts.push({f,o,i:f.i?.map(cut).filter(Boolean)});
    }
    const { piers } = crossings(cell.roads,near(6));
    const rec = {parts,cell,key,piers,near,n:cell.water.length,m:cell.roads.length,first:cell.water[0]};
    this.cache.set(cell,rec);
    return rec;
  }

  at(x,z) {
    const pools = this.world.city.chunkIndex.get(chunkKey(x,z))?.pools;
    if (pools) for (const p of pools) {
      if (nearPool(p,x,z) && pointInPolygon(x,z,p.o) && !p.i?.some(h=>pointInPolygon(x,z,h))) return p;
    }
    const local = this.local(x,z);
    if (local) for (const p of local.parts) {
      if (pointInPolygon(x,z,p.o) && !p.i?.some(h=>pointInPolygon(x,z,h))) return p.f;
    }
    if (!this.sea || coast(this.sea,x,z)<=.001) return null;
    const terrain = this.world.terrain;
    return !terrain.ready(x,z) || terrain.heightAt(x,z)<0 ? ocean : null;
  }

  level(w,x,z) {
    if (w?.pool) return poolLevel(w,this.world.terrain);
    return w===ocean ? 0 : waterLevelAt(w,x,z,this.world.terrain);
  }

  wave(w,x,z,t,wind=1) {
    if (w===ocean) {
      const u=this.sea.uniforms;
      return u.uQuality.value ? swell(x,z,t,coast(this.sea,x,z),u.uWind.value) : 0;
    }
    const swellY=.007*Math.sin(x*.115+z*.071+t*.55)+.004*Math.sin(-x*.047+z*.132-t*.41);
    if(w?.pool)return .25*swellY;
    // The same two wind waves as the local, finely subdivided surface.
    return swellY+wind*(.029*Math.sin(.73*x+.91*z-3.45*t)+.018*Math.sin(-1.35*x+.47*z-3.98*t));
  }

  // The inferred ground classification can say "paving" for a whole river.
  // Check real road ribbons (including footbridges) and the rider's level.
  deck(x,z,y) {
    const pier = this.world.piers?.floor(x,z);
    if (Number.isFinite(pier) && y >= pier-.55) return true;
    const cell = this.world.city.chunkIndex.get(chunkKey(x,z)), pt = {};
    if (!cell) return false;
    for (const r of cell.roads) {
      if (!(r.d || r.br || r.rb || r.t==='footway' || r.t==='cycleway' || r.t==='path') || !r.p || r.tunnel) continue;
      if (this.world.piers && pierApproach(r,x,z)) continue;
      let s = 0;
      for (let i=1;i<r.p.length;i++) {
        const a=r.p[i-1], b=r.p[i], l=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if (distPointToSegment(x,z,a[0],a[1],b[0],b[1],pt)<(r.w || 3)*.5+.55) {
          if (!r.br || y >= bridgeDeckHeight(r,s+l*pt.t,this.world.terrain)-.75) return true;
        }
        s+=l;
      }
    }
    return cell.paved?.some(p=>p.o && pointInPolygon(x,z,p.o) && !p.i?.some(h=>pointInPolygon(x,z,h))) ?? false;
  }

  entry(x,z,y) {
    if (!this.world.terrain.ready(x,z)) return null;
    const w = this.at(x,z);
    if (!w || (!w.pool && this.deck(x,z,y))) return null;
    const level = this.level(w,x,z);
    if (w.pool && (y>level+.45 || y<level-MAX_POOL_STEP-.25)) return null;
    // Keep tunnels, station passages and other underground floors dry.
    if (this.world.stationPassages?.inside(x,z,y)) return null;
    // The existing carved riverbed can be several metres below its pool.
    // Starting there (a loaded save, for example) still calls for a swim.
    if (w!==ocean && y<level-1.8 && y<this.world.terrain.heightAt(x,z)-.45) return null;
    return w;
  }

  clear(x,z,w,pad=.4,onFoot=false) {
    if (this.at(x,z)!==w) return false;
    if (w?.pool) return true;
    if (this.world.piers?.blocked(x,z,onFoot?0:pad)) return false;
    if (!onFoot && w!==ocean && this.world.naturalBanks) {
      const bank=this.world.naturalBanks.heightAt(x,z);
      if (Number.isFinite(bank) && bank>this.level(w,x,z)-.13) return false;
    }
    if (w===ocean && this.rocks) {
      const cell=this.rocks.get(chunkKey(x,z));
      if(cell) for(const [cx,cz,r] of cell)
        if((x-cx)**2+(z-cz)**2<(r+pad)**2) return false;
    }
    const local = this.local(x,z);
    if (local) for (const p of local.piers)
      if ((x-p[0])**2+(z-p[1])**2 < (pad+(p.length>2 ? 2.4 : 1.05))**2) return false;
    if (w!==ocean && isPooled(w)) for (const weir of WEIRS)
      if (crestDist(weir,x,z)<pad+2) return false;
    return true;
  }

  // The sea has a real seabed and a pool has vertical walls. Inland LiDAR
  // often records the water surface. Continue the rendered bank underwater
  // with an estimated slope, using deeper carved beds where available.
  depth(w,x,z,level) {
    if (w.pool) return 1.65;
    const terrain=this.world.terrain;
    const bed=terrain.ready(x,z) ? level-terrain.heightAt(x,z) : 2;
    if (w===ocean) return Math.max(0,bed);
    const bank=this.world.wetlandBank ?? this.world.naturalBanks;
    const y=bank?.heightAt(x,z);
    if (Number.isFinite(y)) return Math.max(0,level-y);
    const edges=this.bankEdges(w,x,z,7);
    const hit=this.nearestEdge ??= {};
    let d=7, dx=0, dz=0;
    if (edges) for (const [a,b] of edges) {
      const r=distPointToSegment(x,z,a[0],a[1],b[0],b[1],hit);
      if (r<d) { d=r; dx=hit.x-x; dz=hit.z-z; }
    }
    // Measure from the submerged toe, not from the polygon behind it.
    if (d<7 && Number.isFinite(bank?.heightAt(x+dx,z+dz))) {
      let lo=0,hi=1;
      for (let i=0;i<6;i++) {
        const k=(lo+hi)*.5;
        if (Number.isFinite(bank.heightAt(x+dx*k,z+dz*k))) hi=k;
        else lo=k;
      }
      d*=hi;
    }
    return Math.max(bed,.12+d*.44);
  }

  // Clipping a ring would add artificial banks on cell boundaries. Share
  // original edges (including holes) between swimmers and spawn surveys.
  bankEdges(w,x,z,r) {
    const local=this.local(x,z), part=local?.parts.find(p=>p.f===w);
    if (!part) return null;
    if (!part.banks || part.pad<r) {
      part.pad=Math.max(40,r);
      const near=local.near(part.pad);
      part.banks=[];
      for (const ring of [w.o,...(w.i??[])]) {
        for (let i=0,j=ring.length-1;i<ring.length;j=i++)
          if (near(ring[j],ring[i])) part.banks.push([ring[j],ring[i]]);
      }
    }
    return part.banks;
  }

  openDisc(w,x,z,r) {
    const terrain=this.world.terrain;
    if (!terrain.ready(x,z) || !this.clear(x,z,w,Math.min(r,2))) return false;
    if (w===ocean) {
      // The coast is a height/mask field, including inland salt pools.
      for (let k=0;k<8;k++) {
        const px=x+r*Math.cos(k*Math.PI/4), pz=z+r*Math.sin(k*Math.PI/4);
        if (!terrain.ready(px,pz) || this.at(px,pz)!==w) return false;
      }
      return true;
    }
    const edges=this.bankEdges(w,x,z,r);
    if (!edges) return false;
    for (const [a,b] of edges)
      if (distPointToSegment(x,z,a[0],a[1],b[0],b[1])<r) return false;
    return true;
  }

  // Keep the eye on this side of a steep bank. Apply the correction to the
  // final camera, not the spring's previous position (a feedback loop).
  camera(eye,x,y,z,level,aboard) {
    eye.y=Math.max(eye.y,level+.42);
    const dx=eye.x-x,dz=eye.z-z;
    for(let i=1;i<=10;i++) {
      const k=i/10, px=x+dx*k, pz=z+dz*k;
      if(this.at(px,pz)) continue;
      if(aboard) {
        // A ray to the helm alone can clear the bank and still hide the
        // entire stern behind grass or a tree. Keep the boom over water.
        let lo=k-.1, hi=k;
        for(let j=0;j<5;j++) {
          const mid=(lo+hi)*.5;
          if(this.at(x+dx*mid,z+dz*mid)) lo=mid;
          else hi=mid;
        }
        const span=Math.hypot(dx,dz);
        const safe=Math.max(0,lo*span-Math.min(.55,(1-lo)*span));
        const fraction=span>0?safe/span:0;
        eye.x=x+dx*fraction;
        eye.z=z+dz*fraction;
        eye.y+=Math.min(3.2,(span-safe)*.64);
        break;
      }
      const rise=this.world.terrain.heightAt(px,pz)+.24-y;
      if(rise<=(eye.y-y)*k) continue;
      const lift=5;
      eye.y=Math.max(eye.y,y+Math.min(lift,rise/k));
      if(rise>lift*k) {
        eye.x=x+dx*Math.max(.1,k-.11);
        eye.z=z+dz*Math.max(.1,k-.11);
        break;
      }
    }
  }

  flow(w,x,z,majorOnly=false) {
    if (!w || w===ocean || w.pool) return {fx:0,fz:0};
    const out=riverFlowAt(w,x,z,{});
    if (out.fx || out.fz) return out;
    const local=this.local(x,z);
    const part=local?.parts.find(p=>p.f===w);
    if (!part) return out;
    const city=this.world.city;
    // The map's default survey widths are 2.5 m (stream), 6 m (canal)
    // and 12 m (river). The polygon still has to pass the width survey.
    const key=majorOnly?'major':'lines';
    if (!part[key] || part.generation?.deref()!==city._wwChunks || !city._wwChunks) {
      const ways=waterwaysIn(city,local.key);
      if (part.generation?.deref()!==city._wwChunks) part.lines=part.major=null;
      part[key]=channels(w,majorOnly?ways?.filter(a=>a.w>=10):ways,local.near(FLOW_REACH));
      part.generation=new WeakRef(city._wwChunks);
    }
    let best=FLOW_REACH, p={};
    for (const s of part[key]) {
      const d=distPointToSegment(x,z,s.x,s.z,s.x+s.dx,s.z+s.dz,p);
      if (d>=best || !s.len) continue;
      best=d;
      out.fx=s.dx/s.len; out.fz=s.dz/s.len;
      out.cx=p.x; out.cz=p.z;
    }
    return out;
  }

  bank(x,z,reach=85,boatsOnly=false) {
    let best=reach, result=null;
    const seen=new Set(), q={};
    for (let a=-1;a<=1;a++) for (let b=-1;b<=1;b++) {
      const cell=this.world.city.chunkIndex.get(chunkKey(x+a*CHUNK,z+b*CHUNK));
      for (const w of cell?.water ?? []) {
        if (seen.has(w) || !w.o || (boatsOnly && !supportsBoats(w))) continue;
        seen.add(w);
        for (const ring of boatsOnly?[w.o]:[w.o,...(w.i??[])]) {
          for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
            const [ax,az]=ring[j], [bx,bz]=ring[i];
            const d=distPointToSegment(x,z,ax,az,bx,bz,q), len=Math.hypot(bx-ax,bz-az);
            if (d>=best || len<.01) continue;
            let nx=(bz-az)/len, nz=(ax-bx)/len;
            if (this.at(q.x+nx*1.6,q.z+nz*1.6)!==w) { nx=-nx; nz=-nz; }
            if (this.at(q.x+nx*1.6,q.z+nz*1.6)!==w) continue;
            result={x:q.x,z:q.z,nx,nz,w}; best=d;
          }
        }
      }
    }
    if (this.sea && this.sea.uniforms.uHas.value) {
      const wet=this.at(x,z)===ocean;
      for (let i=0;i<24;i++) {
        const dx=Math.cos(i*Math.PI/12), dz=Math.sin(i*Math.PI/12);
        for (let r=2;r<=best+2;r+=4) {
          if ((this.at(x+dx*r,z+dz*r)===ocean)===wet) continue;
          let l=Math.max(0,r-4), h=r;
          for(let n=0;n<6;n++) {
            const s=(l+h)/2;
            if ((this.at(x+dx*s,z+dz*s)===ocean)===wet) l=s; else h=s;
          }
          if (h<best) {
            best=h;
            result={x:x+h*dx,z:z+h*dz,nx:wet?-dx:dx,nz:wet?-dz:dz,w:ocean,beach:true};
          }
          break;
        }
      }
    }
    return result;
  }
}
