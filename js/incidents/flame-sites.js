import { polygonArea } from '../geo.js';

const clamp = (x,lo,hi) => Math.max(lo,Math.min(x,hi));

// Project onto a finite edge. In a courtyard "outside" points into the void.
function facade(m,hit) {
  let face, best = Infinity;
  function visit(ring,side) {
    if (!ring?.length) return;
    const sign = side * Math.sign(polygonArea(ring));
    if (!sign) return;
    for (let i=0;i<ring.length;i++) {
      const [x,z] = ring[i], [bx,bz] = ring[(i+1)%ring.length];
      const len = Math.hypot(bx-x,bz-z);
      if (len < .2) continue;
      const ux = (bx-x)/len, uz = (bz-z)/len;
      const t = clamp((hit.x-x)*ux+(hit.z-z)*uz,0,len);
      const px = x+t*ux, pz = z+t*uz;
      const d = Math.hypot(hit.x-px,hit.z-pz);
      if (d>=best) continue;
      best = d;
      face = {x:px,z:pz,ux,uz,nx:sign*uz,nz:-sign*ux,lo:-t,hi:len-t,ring,i};
    }
  }
  visit(m?.plan?.ring ?? m?.f?.o,1);
  for (const hole of m?.plan?.holes ?? m?.f?.i ?? []) visit(hole,-1);
  if (face && best<=hit.radius+1) {
    // OSM often splits one long wall at several nearly collinear vertices.
    // Stop at the first return, even if a parallel wall resumes beyond it.
    const {ring,i}=face;
    for (const dir of [-1,1]) {
      for (let j=1;j<ring.length;j++) {
        const [x,z]=ring[(i+(dir>0 ? 1 : 0)+dir*j+ring.length)%ring.length];
        if (Math.abs(depth(face,{x,z}))>.29) break;
        const u=along(face,{x,z});
        if (dir<0 && u<face.lo) face.lo=u;
        else if (dir>0 && u>face.hi) face.hi=u;
        else break;
      }
    }
    return face;
  }
  // An interior blast in a large hall must not light a distant facade.
  return {x:hit.x,z:hit.z,ux:1,uz:0,nx:0,nz:1,lo:-Infinity,hi:Infinity,free:true};
}

export function ground(world,hit,x,z) {
  const y = world?.heightAt?.(x,z,hit.groundY,.65) ?? world?.terrain?.heightAt?.(x,z);
  return Number.isFinite(y) ? y : hit.groundY;
}

const along = (f,p) => (p.x-f.x)*f.ux+(p.z-f.z)*f.uz;
const depth = (f,p) => (p.x-f.x)*f.nx+(p.z-f.z)*f.nz;

function wallSites(m,f,hit,reach,walls) {
  const holes = [], sites = [], seen = new Set();
  function scan(p) {
    if (p.leaf==='lin' || (p.kind!=='glass' && p.kind!=='ext')) return;
    if (Math.abs(depth(f,p))>.48 || Math.abs(Math.cos(p.yaw)*f.ux-Math.sin(p.yaw)*f.uz)<.995) return;
    const u = along(f,p);
    if (u<f.lo-.03 || u>f.hi+.03 || Math.abs(u)>reach+6) return;
    if (p.kind==='glass') {
      if (p.dead) holes.push(p);
      else if (p.openMask) for (const b of p.sections ?? []) if (b.dead) holes.push(b);
    } else if (!p.dead && !p.weak && p.hz>.055) walls.push(p);
  }
  if (m._cellsAround) m._cellsAround(f.x,f.z,reach+6,ids=>{
    for (const id of ids) if (!seen.has(id)) { seen.add(id); scan(m.pieces[id]); }
  });
  else for (const p of m.pieces ?? []) scan(p);

  function attach(p,u,y,width,kind) {
    const n = depth(f,p)+p.hz;
    const d = Math.hypot(u,y-hit.y);
    if (d>reach || width<.13) return;
    sites.push({x:f.x+u*f.ux+n*f.nx,y,z:f.z+u*f.uz+n*f.nz,
      width:Math.min(.92,width),kind,score:d+(kind==='opening'?0:2.1),support:p});
  }
  // Only a missing pane with a surviving lip is a viable upper-storey seat.
  for (const b of holes) {
    const u = along(f,b), sill = b.y-b.hy;
    if (Math.hypot(u,sill-hit.y)>reach) continue;
    for (const p of walls) {
      const width = Math.min(b.hx,p.hx-Math.abs(u-along(f,p)));
      if (width<.13 || Math.abs(p.y+p.hy-sill)>.14) continue;
      attach(p,u,p.y+p.hy,width,'opening');
      break;
    }
  }
  for (const p of walls) {
    if (!p.cut) continue;
    // The exposed front of a scorched, still attached bay can burn even
    // when the blast has taken the entire line of sills with it.
    attach(p,along(f,p),clamp(hit.y,p.y-p.hy,p.y+p.hy),p.hx,'breach');
  }
  return sites.sort((a,b)=>a.score-b.score);
}

function rubbleSites(m,f,hit,reach) {
  const wreck = m?._wreck, mesh = m?._rubble, sites = [];
  if (!mesh || !wreck) return sites;
  const a = mesh.instanceMatrix.array;
  for (let i=0;i<mesh.count;i++) {
    // Grounded slots become null. Slabs caught by a floor stay in slots
    // and may fall again when that floor disappears.
    const d = wreck.slots[i];
    if (d?.active || d?.surface?.dead) continue;
    const k = i*16;
    if (a[k+5]<=0) continue;
    // The centre of the actual upper fan in collapse.js is at local y=.52.
    const x = a[k+12]+.52*a[k+4], y = a[k+13]+.52*a[k+5], z = a[k+14]+.52*a[k+6];
    const n = (x-f.x)*f.nx+(z-f.z)*f.nz;
    if (!f.free && n<-.48) continue;
    const dist = Math.hypot(x-f.x,z-f.z);
    if (dist>reach || y>hit.y+reach) continue;
    const width = Math.min(1,Math.hypot(a[k],a[k+2])*.5);
    sites.push({x,y,z,width,slot:i,kind:'rubble',
      score:dist+.18*Math.abs(y-hit.y)-.82*width-.88*Math.min(3,y-hit.groundY)});
  }
  return sites.sort((a,b)=>a.score-b.score);
}

// A rocket can also hit a roof or a floor in the middle of a large hall.
// In such a void use the nearest surviving deck below the wound and cap the
// flame beneath the next slab. Never use the original impact Y as support.
function fitDeck(m,hit,s) {
  let lid=Infinity;
  function scan(p) {
    if (p.dead || (p.kind!=='floor' && p.kind!=='ceil' && p.kind!=='roof')) return;
    const dx=s.x-p.x, dz=s.z-p.z, c=Math.cos(p.yaw), b=Math.sin(p.yaw);
    if (Math.abs(dx*c-dz*b)>p.hx || Math.abs(dx*b+dz*c)>p.hz) return;
    const top=p.y+p.hy, bottom=p.y-p.hy;
    if (s.kind!=='rubble' && top>s.y && top<=hit.y+.1) {
      s.y=top;
      s.kind='deck';
    } else if (bottom>(s.kind==='rubble' ? s.y : Math.max(hit.y+.1,s.y))) {
      lid=Math.min(lid,bottom);
    }
  }
  if (m._cellsAround) m._cellsAround(s.x,s.z,.1,ids=>{
    for (const id of ids) scan(m.pieces[id]);
  });
  else for (const p of m.pieces ?? []) scan(p);
  s.headroom=lid-s.y;
}

export function findFlameSites(world,m,hit) {
  const f = facade(m,hit);
  const reach = clamp(hit.radius*1.35+1,2.4,15);
  const walls = [], sites = [];
  const upper = f.free ? [] : wallSites(m,f,hit,reach,walls);
  const rubble = rubbleSites(m,f,hit,reach);
  const limit = clamp(Math.ceil(hit.radius*.6)+2,3,7);
  function take(list,max) {
    for (const s of list) {
      if (sites.length>=max) break;
      const gap=s.support ? 2.85 : 1.31+s.width;
      if (s.width<.15 || sites.some(p=>Math.hypot(p.x-s.x,p.y-s.y,p.z-s.z)<gap)) continue;
      sites.push(s);
    }
  }
  take(upper,Math.min(3,Math.ceil(limit*.5)));
  // Keep the seat of the original blast visible when a whole span is gone.
  if (!rubble.length && upper.length && upper[0].score>reach*.6 && hit.y-hit.groundY<reach) {
    const x=f.x+.65*f.nx,z=f.z+.65*f.nz;
    take([{x,y:ground(world,hit,x,z),z,width:.85,kind:'ground'}],limit);
  }
  take(rubble,limit);
  take(upper,limit);
  if (!sites.length || (hit.y-hit.groundY<reach && sites.length<3)) {
    const spread = Math.min(2.6,reach*.43);
    for (const offset of [0,-spread,spread*.83]) {
      const u = clamp(offset,f.lo,f.hi), n = f.free ? offset*.38 : .32+Math.abs(offset)*.22;
      const x = f.x+u*f.ux+n*f.nx, z = f.z+u*f.uz+n*f.nz;
      const y = ground(world,hit,x,z);
      take([{x,y,z,width:offset ? .47 : .74,kind:'ground'}],3);
    }
  }
  if (f.free && m) for (const s of sites) fitDeck(m,hit,s);
  return {face:f,sites,walls,rubble};
}
