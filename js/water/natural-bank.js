import { ease, jitter } from './brook.js';

// Shape the bank over the water cut. The landward seam is buried in
// solid ground and the last row runs under the actual lake surface.
// Stations are measured from the original OSM nodes, never a tile cut.
function noise(x,z,seed) {
  const i=Math.floor(x),j=Math.floor(z),u=ease(x-i),v=ease(z-j);
  const a=jitter(i,j,seed)*(1-u)+jitter(i+1,j,seed)*u;
  const b=jitter(i,j+1,seed)*(1-u)+jitter(i+1,j+1,seed)*u;
  return a+(b-a)*v;
}

function bend(ring,i,sign) {
  const n=ring.length,[x,z]=ring[i];
  let u=0,v=0;
  for(const step of [-1,1]) {
    for(let k=1;k<n;k++) {
      const [a,b]=ring[(i+step*k+n)%n],len=Math.hypot(a-x,b-z);
      if(len<.001) continue;
      u+=step*(a-x)/len;v+=step*(b-z)/len;
      break;
    }
  }
  const scale=sign/Math.max(.001,Math.hypot(u,v));
  return [-v*scale,u*scale];
}

// A long river can have thousands of edges. Only an opposite edge or
// island within a few metres can shorten the toe in a narrow channel.
const outlines=new WeakMap();
const bin=(x,z)=>x*1048576+z;
function nearby(body,x,z) {
  let index=outlines.get(body);
  if(!index) {
    index=new Map();
    for(const ring of [body.o,...(body.i??[])]) {
      for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
        const [ax,az]=ring[j],[bx,bz]=ring[i],dx=bx-ax,dz=bz-az;
        const edge={ax,az,dx,dz,ring,j};
        // Bound each raster step for long diagonal edges.
        const n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/18));
        for(let k=0;k<n;k++) {
          const x0=ax+dx*k/n,z0=az+dz*k/n,x1=x0+dx/n,z1=z0+dz/n;
          for(let a=Math.floor((Math.min(x0,x1)-8)/24);a<=Math.floor((Math.max(x0,x1)+8)/24);a++)
            for(let b=Math.floor((Math.min(z0,z1)-8)/24);b<=Math.floor((Math.max(z0,z1)+8)/24);b++) {
              const key=bin(a,b);
              if(!index.has(key)) index.set(key,[]);
              const list=index.get(key);
              if(list.at(-1)!==edge) list.push(edge);
            }
        }
      }
    }
    outlines.set(body,index);
  }
  return index.get(bin(Math.floor(x/24),Math.floor(z/24)))??[];
}

function clearance(body,ring,i,x,z,u,v) {
  let reach=8;
  for(const e of nearby(body,x,z)) {
    if(e.ring===ring && e.j===i) continue;
    const det=u*e.dz-v*e.dx;
    if(Math.abs(det)<1e-7) continue;
    const a=e.ax-x,b=e.az-z;
    const d=(a*e.dz-b*e.dx)/det;
    if(d<.003 || d>=reach) continue;
    const s=(a*v-b*u)/det;
    if(s>=0 && s<=1) reach=d;
  }
  return reach;
}

function vertex(x,y,z,r,g,b,u,v,grade) {
  const scale=1/Math.hypot(grade,1);
  return {x,y,z,r,g,b,nx:u*grade*scale,ny:scale,nz:v*grade*scale};
}

function triangle(sink,a,b,c) {
  if((b.z-a.z)*(c.x-a.x)<(b.x-a.x)*(c.z-a.z)) [b,c]=[c,b];
  sink.tri(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z,a.r,a.g,a.b);
  let k=sink.pos.length-9;
  let uv=sink.ln.length-6;
  for(const p of [a,b,c]) {
    // The dirt layer has no lane marks. Carry the local waterline in
    // the same unit-range coordinates so it survives mesh quantisation.
    sink.ln[uv++]=.953125;
    sink.ln[uv++]=p.above;
    sink.col[k]=p.r;sink.col[k+1]=p.g;sink.col[k+2]=p.b;
    sink.nrm[k]=p.nx;sink.nrm[k+1]=p.ny;sink.nrm[k+2]=p.nz;
    k+=3;
  }
}

export function naturalBank(sink,body,ring,i,sign,part,parts,terrain,water,full) {
  // The cut edge of the land follows road and rail earthworks. Using the
  // raw height grid here can leave the entire bank below a raised street.
  const land=sink.ground??terrain;
  const j=(i+1)%ring.length,[ax,az]=ring[i],[bx,bz]=ring[j];
  const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
  const nx=-sign*dz/len,nz=sign*dx/len;
  const [ux,uz]=bend(ring,i,sign),[vx,vz]=bend(ring,j,sign);
  const count=Math.ceil(len/parts/(full?.71:2.15)),turn=Math.min(3.2,len*.5);
  const begin=sink.pos.length/3;
  // Sample the broad level field on a finer pitch than the 8 m water
  // surface. Small scale variation comes from erosion, not water height.
  const samples=Math.ceil(len/parts/4);
  const levels=[];
  for(let k=0;k<=samples;k++) {
    const t=(part+k/samples)/parts;
    levels.push(water(t===1?bx:ax+t*dx,t===1?bz:az+t*dz));
  }
  let previous;
  for(let k=0;k<=count;k++) {
    const t=(part+k/count)/parts;
    const x=t===1?bx:ax+t*dx,z=t===1?bz:az+t*dz;
    const a=1-ease(t*len/turn),b=1-ease((1-t)*len/turn);
    let u=ux*a+vx*b+nx*(1-a-b),v=uz*a+vz*b+nz*(1-a-b);
    const m=Math.hypot(u,v);
    if(m<.001) {u=nx;v=nz;} else {u/=m;v/=m;}
    const sLevel=k*samples/count,lo=Math.min(samples-1,Math.floor(sLevel));
    const g=land.heightAt(x,z),level=levels[lo]+(levels[lo+1]-levels[lo])*(sLevel-lo);
    const dune=noise(x*.30,z*.30,32),turf=noise(x*.83,z*.83,33),grit=noise(x*1.7,z*1.7,34);
    const h=Math.max(.086,g-level+.063+.042*turf);
    const width=.59+1.29*dune+.51*turf+.31*grit+.78*Math.max(0,h-.36);
    const run=Math.min(width,.43*clearance(body,ring,i,x,z,u,v));
    const grade=Math.min(5,(h+.12)/Math.max(.03,run)),shade=.75+.4*grit;
    const moss=ease((turf+.35*grit-.28)*1.46);
    const s=.45+.34*dune;
    const mid=.43+.11*grit;
    const row=[
      vertex(x-u*s,land.heightAt(x-u*s,z-v*s)-.095,z-v*s,.098,.141,.032,u,v,0),
      vertex(x,level+h,z,(.15-.068*moss)*shade,(.105+.071*moss)*shade,.026*shade,u,v,.24*grade),
      vertex(x+u*run*mid,level+h*(.62-.16*dune)-.027,z+v*run*mid,
        (.148-.067*moss)*shade,(.079+.05*moss)*shade,.031*shade,u,v,1.28*grade),
      vertex(x+u*run,level-.14,z+v*run,.034*shade,.024*shade,.014*shade,u,v,.48*grade),
    ];
    for(const p of row) p.above=Math.max(0,Math.min(1,p.y-level+.22));
    if(previous) for(let d=0;d<3;d++) {
      triangle(sink,previous[d],previous[d+1],row[d]);
      triangle(sink,row[d],previous[d+1],row[d+1]);
    }
    previous=row;
  }
  // The unindexed triangles already travel with the street mesh. Only
  // send their ranges to physics, including through the worker codec.
  const ranges=(sink.naturalBanks??=[]);
  if(ranges.at(-1)===begin) ranges[ranges.length-1]=sink.pos.length/3;
  else ranges.push(begin,sink.pos.length/3);
}

export function finishBanks(mesh,sink) {
  if(!sink.naturalBanks) return;
  const ranges=mesh.userData.naturalBanks=sink.naturalBanks;
  const n=mesh.geometry.attributes.normal.array;
  for(let i=0;i<ranges.length;i+=2)
    for(let j=ranges[i]*3;j<ranges[i+1]*3;j++) n[j]=sink.nrm[j];
}
