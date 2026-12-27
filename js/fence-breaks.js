// The vehicle solver works in tonnes, metres and seconds. Each value is the
// work in kJ needed to pull a section loose, calibrated for these game cars.
import { FenceFragments } from './fence-fragments.js';
import { MetalFences, ensureIndex } from './metal-fences.js';

const work = {wire:5, wood:9, iron:15, gate:4, post:8, pier:19};
const support = p => p.kind==='post' || p.kind==='pier';
const near = (a,b,r) => (a.x-b.x)**2 + (a.z-b.z)**2 < r*r;

function cut(piece) {
  piece.broken = true;
  piece.clear?.();
  if (!piece.restore || piece.metalHeight) piece.clear = null;
  // Degenerate only the affected triangles. This keeps the grass, paving
  // and winter draw ranges stable, with no new mesh for an intact panel.
  for (const span of piece.spans) {
    const {mesh,start,end}=span;
    if (piece.metalHeight) ensureIndex(mesh.geometry);
    const attr = mesh.geometry.index;
    span.intact=attr.array.slice(start,end);
    attr.array.fill(0,start,end);
    attr.addUpdateRange(start,end-start);
    attr.needsUpdate = true;
  }
}

function mend(piece) {
  piece.broken=false;
  for (const span of piece.spans) {
    const {mesh,start,end,intact}=span;
    const attr=mesh.geometry.index;
    attr.array.set(intact,start);
    attr.addUpdateRange(start,end-start);
    attr.needsUpdate=true;
    delete span.intact;
  }
  piece.restore?.();
}

function markerId(id,h) {
  return [id,h.type,Math.round(h.x*100),Math.round(h.z*100)].join('/');
}

// Clip the segment in the car's frame to the same padded footprint used
// by the wall pass. A tangential scrape gets no credit for forward speed.
function contact(p,car,s,c,vx,vz) {
  if (p.panels) {
    let best;
    for (const panel of p.panels) {
      const hit=contact(panel,car,s,c,vx,vz);
      if (hit && (!best || hit.closing>best.closing)) best=hit;
    }
    return best;
  }
  const {a,b} = p;
  const x = a.x-car.x, z = a.z-car.z;
  const dx = b.x-a.x, dz = b.z-a.z;
  const r = p.metalHeight ? .078 : p.kind==='gate' ? .05 : .11;
  let lo=0, hi=1;
  function clip(pos,d,extent) {
    if (Math.abs(d)<1e-8) return Math.abs(pos)<=extent;
    const t=(-extent-pos)/d, u=(extent-pos)/d;
    lo=Math.max(lo,Math.min(t,u));
    hi=Math.min(hi,Math.max(t,u));
    return lo<=hi;
  }
  const u=x*c-z*s, v=x*s+z*c, du=dx*c-dz*s, dv=dx*s+dz*c;
  const w=car.wid*.5-.1, l=car.len*.5-.2, pad=.5+r;
  if (!clip(u,du,w+pad) || !clip(v,dv,l+pad)) return;
  // The wall probes are round. Reject empty corners of the padded box,
  // particularly where a car passes the very end of an open gate.
  const mid=(lo+hi)*.5;
  const corner=(a,b)=>Math.max(0,Math.abs(a)-w)**2+Math.max(0,Math.abs(b)-l)**2;
  if (corner(u+du*mid,v+dv*mid)>pad*pad) {
    let touches=false;
    for (const sw of [-w,w]) for (const sl of [-l,l]) {
      const t=Math.max(lo,Math.min(hi,((sw-u)*du+(sl-v)*dv)/(du*du+dv*dv||1)));
      if ((u+du*t-sw)**2+(v+dv*t-sl)**2<=pad*pad) touches=true;
    }
    if (!touches) return;
  }
  const t=(lo+hi)*.5, y=a.y+(b.y-a.y)*t;
  if (car.y>y+(p.metalHeight ? p.metalHeight-.3 : 1.23) || car.y<y-1.6) return;
  const ax=x+dx*t, az=z+dz*t;
  const yaw=car.yaw||0;
  let nx=dz, nz=-dx;
  if (support(p)) {
    // A post presents its face to the closest side of the hull.
    const u=ax*c-az*s, v=ax*s+az*c;
    if (Math.abs(u)-car.wid*.5 > Math.abs(v)-car.len*.5) { nx=c; nz=-s; }
    else { nx=s; nz=c; }
  }
  const length=Math.hypot(nx,nz);
  if (!length) return;
  const sign=(nx*ax+nz*az>0 ? -1 : 1)/length;
  nx*=sign; nz*=sign;
  const closing=-((vx+yaw*az)*nx+(vz-yaw*ax)*nz);
  if (closing<=(p.metalHeight ? .55 : 1.5)) return;
  return {ax,az,nx,nz,closing,y};
}

export class FenceBreaks {
  active = new Map();
  damaged = new Map();

  constructor(world) {
    this.fragments = new FenceFragments(world);
    this.world=world;
    this.metal=new MetalFences(this);
    this.unsubscribe=world.repairs?.watch('fence',(key,data,pos)=>{
      const [id,type]=key.split('/').map(Number);
      if (!Number.isSafeInteger(id) || ![0,1,2,3].includes(type) || markerId(id,{...pos,type})!==key) return;
      const holes=this.damaged.get(id)??[];
      const i=holes.findIndex(h=>markerId(id,h)===key);
      if (data===null) {
        if (i<0) return;
        holes.splice(i,1);
        if (!holes.length) this.damaged.delete(id);
      } else {
        if (i>=0 || !Array.isArray(data) || data.length!==2 ||
            !data.every(n=>Number.isFinite(n)&&Math.abs(n)<=1)) return;
        holes.push({...pos,type,dx:data[0],dz:data[1]});
        this.damaged.set(id,holes);
      }
      const lot=this.active.get(id);
      if (lot) this.sync(lot.parts,lot.item,holes,true);
    });
  }

  remember(id,h) {
    let holes=this.damaged.get(id);
    if (!holes) this.damaged.set(id,holes=[]);
    holes.push(h);
    this.world.repairs?.set('fence',markerId(id,h),h,[h.dx??0,h.dz??0]);
  }

  sync(parts,item,holes,live) {
    for (const p of parts) {
      if (holes.some(h=>matches(h,p))) {
        if (!p.broken) {
          if (p.metalHeight) this.metal.finish(p);
          cut(p);
        }
      } else if (p.broken) {
        mend(p);
        if (live && item) this.world.gardens.mountPiece(p,item.high);
      }
    }
    if (item) for (const shrub of item.shrubs) {
      const saved=holes.find(h=>h.type===3 && near(h,shrub.p,.2));
      if (saved) flatten(item,shrub,saved.dx,saved.dz);
      else shrub.restore?.();
    }
  }

  mount(id,parts,item) {
    if (!parts.length) return;
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    const holes=this.damaged.get(id);
    for (const p of parts) {
      const {a,b}=p;
      x0=Math.min(x0,a.x,b.x); z0=Math.min(z0,a.z,b.z);
      x1=Math.max(x1,a.x,b.x); z1=Math.max(z1,a.z,b.z);
    }
    this.sync(parts,item,holes??[],false);
    this.active.set(id,{parts,x0,z0,x1,z1,item});
  }

  unmount(id,parts) {
    if (this.active.get(id)?.parts===parts) this.active.delete(id);
  }

  strike(car,mass,inertia) {
    const lat=car._lat||0;
    const speed=Math.abs(car.speed)+Math.abs(lat)+Math.abs(car.yaw||0)*car.len*.5;
    if (!this.active.size || car.air || speed<.55) return;
    const s=Math.sin(car.heading),c=Math.cos(car.heading);
    const vx=-s*car.speed+c*lat, vz=-c*car.speed-s*lat;
    const range=Math.hypot(car.len*.5+.42,car.wid*.5+.52);
    let primary, pieces, metal, cost=0, wx=0,wz=0;
    for (const [id,lot] of this.active) {
      if (speed<1.5 && !lot.parts[0].metalHeight) continue;
      if (car.x<lot.x0-range-1 || car.x>lot.x1+range+1 || car.z<lot.z0-range-1 || car.z>lot.z1+range+1) continue;
      const holes=this.damaged.get(id);
      if (holes && lot.item) for (const shrub of lot.item.shrubs) {
        const {x,y,z}=shrub.p;
        if (shrub.flat || Math.abs(car.y-y)>1.3) continue;
        const dx=x-car.x,dz=z-car.z;
        if (Math.abs(dx*c-dz*s)>car.wid*.5+.32 || Math.abs(dx*s+dz*c)>car.len*.5+.26) continue;
        const k=.48/Math.max(1,Math.hypot(vx,vz));
        flatten(lot.item,shrub,vx*k,vz*k);
        this.remember(id,{type:3,x,z,dx:vx*k,dz:vz*k});
      }
      for (const p of lot.parts) {
        if (p.broken) continue;
        if (p.metalHeight && (Math.abs(p.a.x-car.x)>range+2 || Math.abs(p.a.z-car.z)>range+2)) continue;
        const hit=contact(p,car,s,c,vx,vz);
        if (!hit) continue;
        if (!primary || hit.closing>primary.closing) primary=hit;
        if ((p.kind==='iron' || p.kind==='wire') && (!metal || hit.closing>metal.hit.closing)) metal={p,hit};
        (pieces ??= new Map()).set(p,{id,lot,hit});
        const w=work[p.kind];
        cost+=w;
        wx+=hit.ax*w; wz+=hit.az*w;
      }
    }
    if (!primary) return;
    const {nx,nz}=primary, ax=wx/cost, az=wz/cost;
    const lever=nx*az-nz*ax;
    const closing=-(vx*nx+vz*nz+(car.yaw||0)*lever);
    const effective=mass/(1+lever*lever/inertia);
    const energy=.5*effective*closing*closing;
    if (closing<=0) return;
    if (energy<=cost) {
      if (metal && this.metal.impact(car,metal.hit,metal.p,false))
        for (const [p,{hit}] of pieces) if (p.metalHeight) this.metal.bend(p,hit,false);
      if (metal?.p.metalHeight) return {...metal.hit,elastic:true};
      return; // the regular wall solver resolves a light bump
    }
    // A torn-out support frees the spans attached to it. Work to break
    // their fastenings is included in the support's fracture energy.
    for (const [p,entry] of pieces) if (support(p)) {
      for (const q of entry.lot.parts) {
        if (!q.broken && !support(q) && (near(q.a,p.a,.14)||near(q.b,p.a,.14))) pieces.set(q,entry);
      }
    }
    const residual=Math.sqrt(2*(energy-cost)/effective);
    const impulse=effective*(closing-residual);
    const dv=impulse/mass;
    car.speed-=dv*(nx*s+nz*c);
    car._lat=lat+dv*(nx*c-nz*s);
    car.yaw=(car.yaw||0)+lever*dv/inertia;
    if (metal) this.metal.impact(car,metal.hit,metal.p,true);
    for (const [p,{id,hit}] of pieces) {
      this.remember(id,marker(p));
      if (p.metalHeight) this.metal.bend(p,hit,true);
      else this.fragments.launch(p,vx,vz,closing);
      cut(p);
    }
    return {x:car.x+ax,z:car.z+az,nx,nz,vx,vz,dv,cost,closing,rattle:!!metal,wood:[...pieces.keys()].some(p=>p.kind==='wood')};
  }

  step(dt,focus) {
    this.metal.step(dt,focus);
    this.fragments.step(dt,focus);
  }
  dispose() {
    this.unsubscribe?.();
    this.metal.dispose();
    this.fragments.dispose();
    this.active.clear();
    this.damaged.clear();
  }
}

function marker(p) {
  const gate=p.kind==='gate';
  return {type:gate ? 2 : support(p) ? 1 : 0,
    x:gate ? p.a.x : (p.a.x+p.b.x)/2, z:gate ? p.a.z : (p.a.z+p.b.z)/2};
}
function matches(h,p) {
  const q=marker(p);
  return h.type===q.type && near(h,q,p.metalHeight ? .015 : .23);
}

// Compress just the shrubs in the tyre path, including the individually
// instanced shoots. The roots, other beds and their draw ranges stay put.
function flatten({mesh,leaves},shrub,dx,dz) {
  if (shrub.flat) return;
  shrub.flat=true;
  const {p,first,end}=shrub, pos=mesh.geometry.attributes.position;
  const before=pos.array.slice(first*3,end*3),shoots=[];
  shrub.restore=()=>{
    pos.array.set(before,first*3);
    pos.addUpdateRange(first*3,(end-first)*3);
    pos.needsUpdate=true;
    for (const [j,values] of shoots) leaves.instanceMatrix.array.set(values,j);
    if (shoots.length) leaves.instanceMatrix.needsUpdate=true;
    shrub.flat=false;
    delete shrub.restore;
  };
  for (let i=first;i<end;i++) {
    const h=pos.getY(i)-p.y;
    pos.setXYZ(i,pos.getX(i)+dx*h,p.y+.13*h,pos.getZ(i)+dz*h);
  }
  pos.addUpdateRange(first*3,(end-first)*3);
  pos.needsUpdate=true;
  if (!leaves) return;
  const m=leaves.instanceMatrix.array;
  for (let j=0;j<m.length;j+=16) {
    if (Math.hypot(m[j+12]+mesh.position.x-p.x,m[j+14]+mesh.position.z-p.z)>.52) continue;
    shoots.push([j,m.slice(j,j+16)]);
    for (let i=j;i<j+16;i+=4) {
      const h=m[i+1]-(i===j+12 ? p.y : 0);
      m[i]+=dx*h; m[i+1]-=.87*h; m[i+2]+=dz*h;
    }
  }
  leaves.instanceMatrix.needsUpdate=true;
}
