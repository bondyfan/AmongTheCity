import { CHUNK, INTERIOR, LAYER_Y } from '../config.js';
import { distPointToSegment, pointInPolygon, streetOf } from '../geo.js';
import { bayAt, inZone, vergeAt } from '../streets.js';
import { rng } from '../seeded.js';
import { FLAGSTONE, LEAVES, TIMBER, ZINC, along, tint, v } from '../brozanska-ultra/houses/geometry.js';

const layers = ['roads','rails','water','waterways','buildings','paved','trees','pois','furniture','crossings','barriers','signals'];

// Wait for both owners at a seam. No plot ever depends on which tile
// happened to be published first. Also used for the opposite-wall survey.
export function ready(city, x, z, radius) {
  if (!city?.tileAt || !city.tile) return true;
  const T = city.tile;
  for (let i=Math.floor((x-radius)/T);i<=Math.floor((x+radius)/T);i++)
    for (let j=Math.floor((z-radius)/T);j<=Math.floor((z+radius)/T);j++) {
      const tile = city.tileAt(i,j);
      if (tile && tile.state!==2) return false;
    }
  return true;
}

function vicinity(city, x, z) {
  const local = {};
  for (const layer of layers) local[layer] = new Set();
  for (let i=Math.floor((x-20)/CHUNK);i<=Math.floor((x+20)/CHUNK);i++)
    for (let j=Math.floor((z-20)/CHUNK);j<=Math.floor((z+20)/CHUNK);j++) {
      const cell = city.chunkIndex?.get(i+','+j);
      if (cell) for (const layer of layers) for (const f of cell[layer] ?? []) local[layer].add(f);
    }
  return local;
}

function alongRoad(r, x, z) {
  const hit = {};
  let best = Infinity, run = 0, info;
  for (let i=1;i<r.p.length;i++) {
    const [a,b]=r.p[i-1], [c,d]=r.p[i], L=Math.hypot(c-a,d-b);
    if (!L) continue;
    const dist = distPointToSegment(x,z,a,b,c,d,hit);
    if (dist<best) {
      best = dist;
      const side = (x-a)*(d-b)-(z-b)*(c-a)>0 ? 1 : -1;
      const s = run+hit.t*L;
      const bay = bayAt(r,s,side), verge = vergeAt(r,s,side>0?1:0);
      const half = (r.w ?? (r.d?6:2))*.5+bay;
      const width = r.d && !inZone(r,s) ? verge.w : 0;
      const walk = !r.d ? /^(footway|pedestrian|path)$/.test(r.t) : width>.6 && verge.t===1;
      info = {gap:dist-half-width, x:hit.x, z:hit.z, dist, walk:walk && !bay && !r.br && !r.tun && !r._runway};
    }
    run += L;
  }
  return info;
}

function near(f,x,z,radius) {
  const pts=f.o ?? f.p ?? f;
  if (Number.isFinite(f.x) && Number.isFinite(f.z)) return Math.hypot(f.x-x,f.z-z)<radius;
  if (f.o && pointInPolygon(x,z,pts)) return true;
  if (typeof pts[0]==='number') return Math.hypot(pts[0]-x,pts[1]-z)<radius;
  if (!pts.length) return false;
  if (pts.length===1) return Math.hypot(pts[0][0]-x,pts[0][1]-z)<radius;
  for (let i=f.o?0:1;i<pts.length;i++) {
    const [a,b]=pts.at(i-1),[c,d]=pts[i];
    if (distPointToSegment(x,z,a,b,c,d)<radius) return true;
  }
  return false;
}

function prepare(site, plan, d) {
  // Retain every driveway, track, garage approach and hardscape. Trim
  // broad-phase candidates once per door, not once per blade of grass.
  const obstacles=[];
  for (const [layer,radius] of Object.entries({rails:3.4,water:1,waterways:2,buildings:.72,paved:.18,
    trees:.76,pois:2.6,furniture:1.55,crossings:5,barriers:.32,signals:1.5})) {
    for (const f of site[layer]) {
      if (f.o===plan.ring || (f._id!=null && f._id===plan.id)) continue;
      const margin = layer==='waterways' ? radius+(f.w||0)/2 : /garage|carport/.test(f.t) ? 3.8 : radius;
      if (near(f,d.x,d.z,margin+14)) obstacles.push([f,margin]);
    }
  }
  const lines=[], targets=[];
  for (const r of site.roads) {
    if (!r.p) continue;
    if (r.d && !r.br && r._vg===undefined) streetOf(r);
    const q=alongRoad(r,d.x,d.z);
    if (!q || q.gap>17) continue;
    if (r._runway || /^(runway|taxiway|taxilane|airstrip)$/.test(r.t)) return;
    lines.push(r);
    if (!q.walk || q.gap<1.6 || q.gap>11) continue;
    const nx=(q.x-d.x)/q.dist, nz=(q.z-d.z)/q.dist;
    if (nx*d.nx+nz*d.nz<.84) continue;
    targets.push({nx,nz,end:q.gap});
  }
  targets.sort((a,b)=>a.end-b.end || a.nx-b.nx || a.nz-b.nz);
  const target=targets[0];
  if (!target) return;
  const free = (x,z,r) => !pointInPolygon(x,z,plan.ring) &&
    !obstacles.some(([f,a])=>near(f,x,z,a+r)) &&
    lines.every(line=>alongRoad(line,x,z).gap>=r);
  return {...target,free};
}

// Only a shallow finish on the support already used by the walker. Test
// longitudinal and transverse steps including the join to the pavement.
// The floor, step and all shared collision queries retain their owners.
export function accessRows(world,plan,edge,site) {
  const d=plan.entrance, {nx,nz,end,free}=site;
  const start = plan.approach?.[0]?.end ?? .65;
  const floor = plan.floors?.[0]?.y ?? plan.y0+INTERIOR.groundLift;
  // Stop just short of the hard edge. Exactly on the boundary, the
  // surface query can return either the pavement or the ground below.
  const length=end-.035;
  if (end-start<.4) return;
  const rows=[], count=Math.ceil((end-start)/.37);
  for (let i=0;i<=count;i++) {
    const t=i/count, row=[];
    for (const side of [-.68,0,.68]) {
      const a=edge.at(edge.door.s+side,0,start);
      const sign=Math.sign(edge.u.x*nz-edge.u.z*nx);
      const x=a.x+(d.x+length*nx+sign*nz*side-a.x)*t;
      const z=a.z+(d.z+length*nz-sign*nx*side-a.z)*t;
      if (!free(x,z, i===count ? .005 : .025) || world.terrain.ready?.(x,z)===false) return;
      const y=world.heightAt(x,z,plan.y0+1,0);
      if (i===count) {
        const walk=world.heightAt(x+.16*nx,z+.16*nz,y+1,0);
        if (!Number.isFinite(walk) || Math.abs(walk-y)>INTERIOR.stepUp-.01) return;
      }
      if (!Number.isFinite(y) || (!i && Math.abs(y-floor)>INTERIOR.stepUp-.01) ||
          (i && Math.abs(y-rows[i-1][row.length].y)>.175) ||
          (row.length && Math.abs(y-row.at(-1).y)>.115)) return;
      row.push(v(x,y+.014,z));
    }
    rows.push(row);
  }
  return rows;
}

function bloom(batch,p,rand,tropical,petal) {
  const size=(tropical ? .41 : .29)+.23*rand();
  const leaf=tint(tropical?0x3e8445:0x70863d,.72+.47*rand());
  for (let i=0;i<8;i++) {
    const a=rand()*6.283, w=v(Math.cos(a),0,Math.sin(a));
    const h=size*(.35+.65*rand());
    const mid=along(p,w,h*.36); mid.y+=h*.71;
    const tip=along(p,w,h*.62); tip.y+=h*.91;
    const across=v(w.z,0,-w.x).multiplyScalar(tropical ? .084 : .046);
    batch.face(p,mid.clone().sub(across),tip,mid.clone().add(across),leaf,LEAVES);
    if (i%3===0) {
      // A branching stem with a cluster facing both the street and sky.
      // Keep every triangle in the same seasonal draw range as the leaf.
      const stem=tip.clone();stem.y+=.084+.062*rand();
      const side=across.clone().normalize().multiplyScalar(.006);
      batch.face(tip.clone().sub(side),stem.clone().sub(side),stem.clone().add(side),tip.clone().add(side),leaf,LEAVES);
      for (let j=0;j<5;j++) {
        const angle=j*1.257, axis=v(Math.cos(angle),.28+.58*rand(),Math.sin(angle));
        const lobe=along(stem,axis,.044), span=v(axis.z,0,-axis.x).multiplyScalar(.026);
        batch.face(stem,lobe.clone().sub(span),along(lobe,axis,.021),lobe.clone().add(span),
          tint(petal,.83+rand()*.45),LEAVES);
      }
    }
  }
}

// An open wicket is identifiable only by two existing fence ends flanking
// a walk. Fit hardware to those ends. Never bridge the gap or add a body.
function wicket(batch,barriers,d,world,site) {
  const ends = [];
  for (const f of barriers) {
    if (f.k!=='fence' || !f.p || f.p.length<2 || f._rim || f.se) continue;
    for (const [x,z] of [f.p[0],f.p.at(-1)]) {
      const dx=x-d.x, dz=z-d.z;
      const side=dx*site.nz-dz*site.nx, along=dx*site.nx+dz*site.nz;
      if (Math.abs(side)<.95 || Math.abs(side)>2.6 || along<1 || Math.abs(along-site.end)>.97) continue;
      ends.push({side,x,z,along,h:f.h??1.7});
    }
  }
  if (ends.length!==2 || ends[0].side*ends[1].side>=0 || Math.abs(ends[0].along-ends[1].along)>.34) return;
  for (const {x,z,h} of ends) {
    const y=world.terrain.heightAt(x,z)+h-.10;
    batch.pipe(v(x,y-.22,z),v(x,y+.012,z),.083,0x554633,6,true,TIMBER);
    batch.pipe(v(x,y+.012,z),v(x,y+.054,z),.096,0x55595a,6,true,ZINC);
  }
}

export function plot(batch,world,plan,edges,seed,tropical) {
  const d=plan.entrance, edge=edges.find(e=>e.door);
  if (!d || !edge || !world.city?.chunkIndex || !world.heightAt || plan.y0!==plan.ground) return;
  const local=vicinity(world.city,d.x,d.z);
  const site=prepare(local,plan,d);
  if (!site) return;
  const rows=accessRows(world,plan,edge,site);
  let paving;
  if (rows) {
    // The grass, verge and classified ground render above the walker's
    // support. Bed the flags in that layer, and turn their sides down.
    for (const row of rows) for (const p of row)
      p.y=Math.max(p.y,world.terrain.heightAt(p.x,p.z)+LAYER_Y.green+.016);
    paving=[rows[0][0],rows[0][2],rows.at(-1)[2],rows.at(-1)[0]].map(p=>[p.x,p.z]);
    for (let i=1;i<rows.length;i++) for (let j=0;j<2;j++) {
      const a=rows[i-1], b=rows[i];
      const flag=tint(seed%2 ? 0xb9afa1 : 0xb3aea5,.88+.04*((seed+3*i+j)%6));
      batch.face(a[j],a[j+1],b[j+1],b[j],flag,FLAGSTONE,[0,0,1,0,1,1,0,1]);
      const x=a[j*2], z=b[j*2];
      batch.face(x,z,v(z.x,z.y-.105,z.z),v(x.x,x.y-.105,x.z),0x726958);
    }
    wicket(batch,local.barriers,d,world,site);
  }
  const rand=rng(seed), color=[0xe8545b,0xffdc7f,0xee8faf,0xe2ccff][seed%4];
  let plants=0;
  // Confine beds to the panel facing the road. Clear the complete swept
  // width of a skew walk, leaving both side passages free.
  for (let u=.94;u<edge.len-.94 && plants<44;u+=.28) {
    const p=edge.at(u,0,.69+rand()*.32);
    if (Math.abs(u-edge.door.s)<edge.door.w*.5+.62 ||
        Math.abs((p.x-d.x)*site.nz-(p.z-d.z)*site.nx)<1.49 ||
        !site.free(p.x,p.z,.55) || world.terrain.ready?.(p.x,p.z)===false) continue;
    p.y=world.heightAt(p.x,p.z,plan.y0+1,0);
    if (!Number.isFinite(p.y) || Math.abs(p.y-plan.y0)>.48 || Math.abs(world.terrain.heightAt(p.x,p.z)-p.y)>.13) continue;
    p.y-=.03;
    bloom(batch,p,rand,tropical,color);
    plants++;
  }
  return {plants,rows:rows?.length??0,paving};
}

// Give the turf ring a small spatial index, rebuilt only as paths change.
// Release the callback before Brozanská takes over the same grass ring.
export function pavingMask(active) {
  let owner, previous, paths=[];
  const grid=new Map();
  const key=(x,z)=>Math.floor(x/8)*65536+Math.floor(z/8);
  const contains=(x,z)=>grid.get(key(x,z))?.some(ring=>pointInPolygon(x,z,ring)) || previous?.(x,z);
  function release() {
    if (owner?.localPaving===contains) owner.setLocalPaving(previous);
    grid.clear();
    owner=previous=null;
    paths=[];
  }
  return {
    update(grass) {
      if (!grass?.setLocalPaving) return release();
      const next=[];
      for (const item of active.values()) if (item.garden?.paving) next.push(item.garden.paving);
      if (grass===owner && paths.length===next.length && paths.every((p,i)=>p===next[i])) return;
      if (!next.length && !owner) return;
      release();
      if (!next.length) return;
      paths=next;
      for (const ring of paths) {
        const xs=ring.map(p=>p[0]), zs=ring.map(p=>p[1]);
        for (let x=Math.floor(Math.min(...xs)/8);x<=Math.floor(Math.max(...xs)/8);x++)
          for (let z=Math.floor(Math.min(...zs)/8);z<=Math.floor(Math.max(...zs)/8);z++) {
            const k=key(x*8,z*8);
            if (!grid.has(k)) grid.set(k,[]);
            grid.get(k).push(ring);
          }
      }
      owner=grass;
      previous=grass.localPaving;
      grass.setLocalPaving(contains);
    },
    dispose:release,
  };
}
