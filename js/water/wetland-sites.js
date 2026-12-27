import { CHUNK } from '../config.js';
import { chunkKey, distPointToSegment, pointInPolygon, polygonArea } from '../geo.js';
import { onQuay } from '../quayedge.js';
import { isPooled } from '../riverpools.js';
import { ease, jitter } from './brook.js';

// Use the drawn, possibly quantised triangle plane. The level field sampled
// at a leaf centre can differ from the interpolated surface by centimetres.
// A hull refines the same planes, so cache per mesh, not per refinement.
const planes = new WeakMap();
const bin = (x,z) => Math.floor(x/8)*1048576+Math.floor(z/8);
function* stillWater(mesh) {
  if (planes.has(mesh)) return planes.get(mesh);
  const bins = new Map(), {position:p,color,uv1,surf} = mesh.geometry.attributes;
  if (!color || !uv1) return bins;
  const ix=mesh.geometry.index?.array, m=mesh.position, g=mesh.parent.position, k=mesh.scale.x;
  // field.js encodes neutral current as 0.5 in both channels. A ceramic
  // pool is (1,1), brooks have uv1.y > 1.5, spans have a shelter byte.
  const calm = i => Math.abs(color.getX(i)-.5)<.013 && Math.abs(color.getY(i)-.5)<.013 &&
    color.getZ(i)<.02 && uv1.getY(i)<1.5 && !(surf?.getX(i)>0);
  for (let j=0,n=ix?.length??p.count;j<n;j+=3) {
    if (j%384===0) yield;
    const a=ix?ix[j]:j, b=ix?ix[j+1]:j+1, c=ix?ix[j+2]:j+2;
    if (!calm(a)||!calm(b)||!calm(c) || Math.min(uv1.getX(a),uv1.getX(b),uv1.getX(c))>.23) continue;
    const x=g.x+m.x+k*p.getX(a), y=g.y+m.y+k*p.getY(a), z=g.z+m.z+k*p.getZ(a);
    const dx=k*(p.getX(b)-p.getX(a)), dz=k*(p.getZ(b)-p.getZ(a)), dy=k*(p.getY(b)-p.getY(a));
    const ex=k*(p.getX(c)-p.getX(a)), ez=k*(p.getZ(c)-p.getZ(a)), ey=k*(p.getY(c)-p.getY(a));
    const det=dx*ez-dz*ex;
    if (Math.abs(det)<.00001) continue;
    const sx=(dy*ez-dz*ey)/det, sz=(dx*ey-dy*ex)/det;
    if (Math.abs(sx)+Math.abs(sz)>.045) continue;
    const t={x,y,z,sx,sz,ux:ez/det,uz:-ex/det,vx:-dz/det,vz:dx/det};
    for (let i=Math.floor((x+Math.min(0,dx,ex))/8);i<=Math.floor((x+Math.max(0,dx,ex))/8);i++)
      for (let l=Math.floor((z+Math.min(0,dz,ez))/8);l<=Math.floor((z+Math.max(0,dz,ez))/8);l++) {
        const key=i*1048576+l;
        if (!bins.has(key)) bins.set(key,[]);
        bins.get(key).push(t);
      }
  }
  planes.set(mesh,bins);
  return bins;
}

function surface(maps,x,z) {
  const box=maps.get(chunkKey(x,z))?.get(bin(x,z));
  if (box) for (const t of box) {
    const dx=x-t.x,dz=z-t.z,u=dx*t.ux+dz*t.uz,v=dx*t.vx+dz*t.vz;
    if (u>=-1e-5 && v>=-1e-5 && u+v<=1.00001) return t;
  }
}
const height = (t,x,z) => t.y+t.sx*(x-t.x)+t.sz*(z-t.z);

const shapes = new WeakMap();
export function pond(f) {
  if (!f.o || f.o.length<5 || f.pool || isPooled(f) || (f.t && !['water','lake','pond','reservoir'].includes(f.t))) return false;
  if (shapes.has(f)) return shapes.get(f);
  const area=Math.abs(polygonArea(f.o));
  let length=0;
  for (let i=0,j=f.o.length-1;i<f.o.length;j=i++)
    length+=Math.hypot(f.o[i][0]-f.o[j][0],f.o[i][1]-f.o[j][1]);
  // Reject long narrow channels even when their centreline is missing.
  // A broad lake with many bays can have a longer perimeter than an
  // entire river reach. The sampled triangles still reject active flow.
  const suitable=area>=240 && area>length*4.4 && (length*length<area*100 || area>length*22);
  shapes.set(f,suitable);
  return suitable;
}

const bounds=new WeakMap();
function nearby(path,x,z,pad) {
  let box=bounds.get(path);
  if (!box) {
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for (const [px,pz] of path) {
      l=Math.min(l,px);r=Math.max(r,px);t=Math.min(t,pz);b=Math.max(b,pz);
    }
    box={l,r,t,b};
    bounds.set(path,box);
  }
  return x>=box.l-pad && x<=box.r+pad && z>=box.t-pad && z<=box.b+pad;
}

function obstructed(index,x,z) {
  if (onQuay(x,z)) return true;
  // A road in the next cell may still reach the wet side of this station.
  for (let i=Math.floor((x-16)/CHUNK);i<=Math.floor((x+16)/CHUNK);i++)
    for (let j=Math.floor((z-16)/CHUNK);j<=Math.floor((z+16)/CHUNK);j++) {
      const cell=index.get(i+','+j);
      if (!cell) continue;
      for (const ways of [cell.roads,cell.rails]) for (const r of ways??[]) {
        if (r.tunnel || !r.p) continue;
        const limit=(r.w??4)*.5+(r.br?7:r.d?5.5:3.8);
        if (!nearby(r.p,x,z,limit)) continue;
        for (let k=1;k<r.p.length;k++) {
          const a=r.p[k-1],b=r.p[k];
          if (distPointToSegment(x,z,a[0],a[1],b[0],b[1])<limit) return true;
        }
      }
      for (const areas of [cell.paved,cell.buildings,cell.pools]) for (const f of areas??[]) {
        if (!f.o || !nearby(f.o,x,z,4)) continue;
        if (pointInPolygon(x,z,f.o)) return true;
        for (let k=0,l=f.o.length-1;k<f.o.length;l=k++) {
          const a=f.o[l],b=f.o[k];
          if (distPointToSegment(x,z,a[0],a[1],b[0],b[1])<4) return true;
        }
      }
    }
  return false;
}

function patch(s,seed) {
  const i=Math.floor(s);
  return jitter(i,seed)+(jitter(i+1,seed)-jitter(i,seed))*ease(s-i);
}

// Walk original rings, never the straight cuts at the sides of a chunk.
// All spacing and clump phases are independent of the camera and tile order.
function* shore(out,ring,island,maps,world,cx,cz,radius,bank) {
  const sign=Math.sign(polygonArea(ring))*(island?-1:1);
  const seed=Math.round(ring[0][0]*10)^Math.imul(Math.round(ring[0][1]*10),541);
  const {terrain,city}=world;
  const levelAt=(x,z)=>{
    const face=surface(maps,x,z);
    if (face) return height(face,x,z);
  };
  const blocked=(x,z)=>obstructed(city.chunkIndex,x,z);
  let length=0;
  for (let i=0;i<ring.length;i++) {
    const [ax,az]=ring[i], [bx,bz]=ring[(i+1)%ring.length];
    const len=Math.hypot(bx-ax,bz-az), start=length;
    length+=len;
    if (len<.1 || distPointToSegment(cx,cz,ax,az,bx,bz)>radius) continue;
    if (bank) yield* bank.segment(ring,i,sign,cx,cz,terrain,levelAt,blocked);
    const tx=(bx-ax)/len,tz=(bz-az)/len, nx=-tz*sign,nz=tx*sign;
    // Clip long simplified banks to the survey disc without restarting
    // their seed sequence at the point where they enter the disc.
    const steps=Math.ceil(len/.52),mid=(cx-ax)*tx+(cz-az)*tz;
    const first=Math.max(0,Math.floor((mid-radius)*steps/len));
    const last=Math.min(steps,Math.ceil((mid+radius)*steps/len));
    for (let k=first;k<last;k++) {
      if (k%12===0) yield;
      const rand=n=>jitter(seed+i*907,k,n);
      const d=(k+.16+.68*rand(1))*len/steps,s=start+d;
      const x=ax+d*tx,z=az+d*tz;
      if ((x-cx)**2+(z-cz)**2>radius*radius) continue;
      const cover=ease((patch(s/14,seed)*.66+patch(s/4,seed+1)*.34-.31)*2.5);
      if (cover<.04 || !terrain.ready(x,z)) continue;
      const edge=surface(maps,x+.32*nx,z+.32*nz);
      if (!edge || surface(maps,x-.28*nx,z-.28*nz)) continue;
      const level=height(edge,x,z), lip=terrain.heightAt(x,z)-level;
      if (lip<-.14 || lip>1.45 || blocked(x,z) || bank?.blocked({x,z},.42)) continue;
      const deep=patch(s/6.2,seed+2), fan=patch(s/8,seed+3);
      // Short gaps in the tall layer cut across the band, leaving low
      // sedge at the rim and small sheltered glimpses of open water.
      const tall=cover*ease((patch(s/2.55,seed+21)-.2)*2.7);
      const width=tall*(.54+2.28*deep);
      function plant(kind,across,along,h,id) {
        const px=x+nx*across+tx*along,pz=z+nz*across+tz*along;
        const face=surface(maps,px,pz);
        if (!!face!==(across>0) || !terrain.ready(px,pz)) return;
        // A floating island needs water underneath its perimeter as well,
        // especially in narrow inlets and beside the tips of peninsulas.
        if (kind==='duckweed') {
          if (world.naturalBanks?.dryAt(px,pz,height(face,px,pz))) return;
          for (const sign of [-1,1]) {
            const r=sign*.47*h;
            if (!surface(maps,px+r,pz) || !surface(maps,px,pz+r) ||
              world.naturalBanks?.dryAt(px+r,pz,level) || world.naturalBanks?.dryAt(px,pz+r,level)) return;
          }
        }
        const y=face?height(face,px,pz):terrain.heightAt(px,pz);
        if (y<level-.15 || y>level+1.55) return;
        out.push({kind,x:px,y,z:pz,h,yaw:6.283*rand(id),tone:rand(id+1),sx:face?.sx,sz:face?.sz});
      }
      for (let j=0;j<5;j++) {
        const id=20+j*6, across=.12+.59*j+.36*rand(id);
        if (across>width+.11 || rand(id+1)>.23+.56*tall) continue;
        const kind=fan+.32*(rand(id+2)-.5)>.38?'cattail':'reed';
        const h=(.74+.39*rand(id+3))*(.74+.29*tall);
        plant(kind,across,.34*(rand(id+4)-.5),h,id+4);
      }
      if (rand(3)<.61*tall) plant('reed',-.07-.38*rand(4),.15,.55+.5*rand(5),6);
      if (rand(8)<.2+.76*cover) plant('sedge',-.12-1.38*rand(9)**2,-.11,.68+.69*rand(10),11);
      if (rand(13)<.64*cover) plant('sedge',.08+.45*rand(14),-.13,.67+.53*rand(15),16);
      if (rand(60)<cover*patch(s/3.5,seed+8)*.8) plant('herb',-.34-1.25*rand(61),.18,.7+.47*rand(62),63);
      if (rand(65)<.46*cover) plant('straw',.08+width*rand(66),.07,.6+.65*rand(67),68);
      // Broken mats collect only in the lee of thick stands.
      if (cover*(.54+2.28*deep)>1 && patch(s/5,seed+9)>.48 && rand(70)<.68*cover) {
        for (let j=0;j<3;j++) {
          const id=71+j*5;
          plant('duckweed',.58+(width+.35)*rand(id),1.15*(rand(id+1)-.5),.45+.73*rand(id+2),id+3);
        }
      }
    }
  }
}

export function* wetlandSites(world,x,z,radius=60,bank) {
  const maps=new Map(), bodies=new Set(), sites=[];
  for (let i=Math.floor((x-radius-4)/CHUNK);i<=Math.floor((x+radius+4)/CHUNK);i++)
    for (let j=Math.floor((z-radius-4)/CHUNK);j<=Math.floor((z+radius+4)/CHUNK);j++) {
      const key=i+','+j,cell=world.city.chunkIndex.get(key);
      if (!cell?.water?.some(pond)) continue;
      const mesh=world.built.get(key)?.children.find(m=>m.material===world.mats.water);
      if (!mesh) continue;
      const bins=yield* stillWater(mesh);
      if (!bins.size) continue;
      maps.set(key,bins);
      for (const f of cell.water) if (pond(f)) bodies.add(f);
    }
  for (const f of bodies) {
    yield* shore(sites,f.o,false,maps,world,x,z,radius,bank);
    for (const h of f.i??[]) if (h.length>=3) yield* shore(sites,h,true,maps,world,x,z,radius,bank);
  }
  return sites;
}
