import * as THREE from 'three';
import { footprintClear } from '../parkspot.js';
import { DisplayCars, SHOW_CARS } from './showroom.js';
import { showBays } from './showplaces.js';
import { displayOrder, showLayout } from './showlayout.js';
import { drawTerrace, terraceSite } from './showterrace.js';

// A small mipmapped aggregate texture shared between all streamed sites.
let grain, users=0;
function asphaltMap() {
  users++;
  if (grain) return grain;
  const n=256, px=new Uint8Array(n*n*4);
  let seed=684;
  for(let i=0;i<n*n;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const c=140+(seed>>>26)+(seed>>>30)*12;
    px.set([c,c,c,255],i*4);
  }
  grain=new THREE.DataTexture(px,n,n);
  grain.generateMipmaps=true;
  grain.minFilter=THREE.LinearMipmapLinearFilter;
  grain.magFilter=THREE.LinearFilter;
  grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
  grain.anisotropy=4;
  grain.needsUpdate=true;
  return grain;
}

// One batch includes the paved approach, bays, line work and the
// shelter of an open-air dealer. All strips share a local, draped grid.
function paint(bays,world,p,pads,terrace) {
  const pos=[], colors=[], uv=[];
  const asphalt = new THREE.Color(0x596068), white = new THREE.Color(0xfafaf8);
  const mint = new THREE.Color(0x45dcca), steel=new THREE.Color(0x22303d);
  function quad(a,b,c,d,color) {
    pos.push(...a,...c,...b,...c,...d,...b);
    for(const v of [a,c,b,c,d,b]) {
      colors.push(color.r,color.g,color.b);
      uv.push((v[0]-p.x)/4,(v[2]-p.z)/4);
    }
  }
  function frame({x,z,nx,nz}) {
    const point=(u,v,h=0,y=null)=>{
      const px=x+nz*u+nx*v,pz=z-nx*u+nz*v;
      if (y===null) {
        const g=world.terrain.heightAt(px,pz);
        y=Math.max(g+.073,world.heightAt(px,pz,g)+.026);
      }
      return [px,y+h,pz];
    };
    function strip(lo,hi,start,end,color,h=0) {
      if (color===asphalt) pads.push({x,z,nx,nz,lo,hi,start,end});
      let a=point(lo,start,h),b=point(hi,start,h);
      const n=Math.ceil((end-start)/1.4);
      for (let i=1;i<=n;i++) {
        const v=start+(end-start)*i/n, c=point(lo,v,h),d=point(hi,v,h);
        quad(a,b,c,d,color);
        a=c; b=d;
      }
    }
    function box(l,r,f,b,y,t,color) {
      const corners=y=>[point(l,f,0,y),point(r,f,0,y),point(r,b,0,y),point(l,b,0,y)];
      const a=corners(y), q=corners(t);
      quad(q[0],q[1],q[3],q[2],color);
      quad(a[1],a[0],a[2],a[3],color);
      for(let i=0;i<4;i++) {
        const j=(i+1)%4;
        quad(a[i],a[j],q[i],q[j],color);
      }
    }
    return {point,strip,box};
  }
  const opts={rails:true};
  const clear=(x,z,a,l,w)=>footprintClear(world.city,x,z,a,l,w,opts);
  for (const bay of bays) {
    const {x,z,nx,nz,sign,heading}=bay;
    const {point,strip,box}=frame(bay);
    strip(-1.6,1.6,-2.8,2.8,asphalt);
    for(const s of [-1,1]) strip(s*1.548-.047,s*1.548+.047,-2.7,2.7,white,.013);
    strip(-1.5,1.5,-2.7,-2.61,white,.013);
    strip(-1.48,1.48,2.48,2.68,sign ? mint : white,.013);
    // Extend into the manoeuvring lane only where a new surface is needed.
    for(const s of [-1,1]) {
      if(!clear(x+s*nx*4.25,z+s*nz*4.25,heading,2.9,3.1)) continue;
      strip(-1.6,1.6,s<0?-5.7:2.8,s<0?-2.8:5.7,asphalt);
    }
    if (p.front==null) {
      const y=point(0,0)[1];
      box(-1.6,1.6,-2.78,2.65,y+3.01,y+3.24,steel);
      box(-1.6,1.6,2.65,2.68,y+3.02,y+3.1,mint);
      for(const u of [-1.45,1.45]) {
        box(u-.07,u+.07,-2.66,-2.5,point(u,-2.6)[1]-.12,y+3.02,steel);
        box(u-.04,u+.04,-2.45,2.55,y+2.96,y+3.01,white);
      }
    }
  }
  if (terrace) drawTerrace(frame(terrace),terrace.y);
  if (p.front!=null) {
    const a=p.lot[0]/10000, nx=Math.sin(a),nz=Math.cos(a);
    const {strip,point}=frame({...p,nx,nz});
    const furthest=Math.max(...bays.map(b=>(b.x-p.x)*nx+(b.z-p.z)*nz));
    const limit=Math.min(23.6,Math.max(9.6,furthest+6));
    for(let i=0;1.6+i*2<limit;i++) {
      const v=1.6+i*2;
      if (!clear(p.x+nx*(v+1),p.z+nz*(v+1),a,1.9,5.6)) continue;
      strip(-3,0,v,v+2,asphalt);
      strip(0,3,v,v+2,asphalt);
      for (const side of [-1,1]) {
        const x=p.x+nx*(v+1)+nz*4*side,z=p.z+nz*(v+1)-nx*4*side;
        if(clear(x,z,a,1.9,1.95)) strip(side<0?-5:3,side<0?-3:5,v,v+2,asphalt);
      }
      for(const s of [-1,1]) strip(s*2.85-.05,s*2.85+.05,v,v+2,white,.013);
      if(i===3 || i===6) {
        for(const s of [-1,1]) quad(point(0,v+.25,.023),point(s*1.05,v+1.06,.023),
          point(0,v+.55,.023),point(s*1.05,v+1.36,.023),white);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({map:asphaltMap(),vertexColors:true,side:THREE.DoubleSide}));
  mesh.receiveShadow=true;
  return mesh;
}

// Project a vehicle's actual length and width onto the stall axes, including
// vans, buses and cars arriving at an angle. Rechecked when the site streams in.
export function occupied(b,c) {
  const dx=c.x-b.x,dz=c.z-b.z;
  const s=Math.sin(c.heading??0), t=Math.cos(c.heading??0);
  const along=Math.abs(s*b.nx+t*b.nz),across=Math.abs(t*b.nx-s*b.nz);
  const l=(c.len??5)/2,w=(c.wid??2)/2;
  return Math.abs(dx*b.nx+dz*b.nz)<2.78+along*l+across*w &&
    Math.abs(dx*b.nz-dz*b.nx)<1.45+along*w+across*l;
}

// A pedestrian at the counter can be 3.2 m to the side of a single
// display. Test the actual reserved rectangle, including mirror clearance.
export function personInBay(b,p) {
  const dx=p.x-b.x, dz=p.z-b.z;
  return Math.abs(dx*b.nx+dz*b.nz)<2.95 && Math.abs(dx*b.nz-dz*b.nx)<1.48;
}

export function forecourt(h,p) {
  const world=h.world;
  const bays=[], stands=[];
  const seed=p.key ?? Math.abs(Math.round(p.x*71+p.z*23));
  const kinds=displayOrder(seed);
  const hall=p.front==null ? null : world.stores.list?.find(r=>r.key===p.key);
  // The yard can stream before the hall. Only populate the two dedicated
  // outdoor slots until it arrives. Visitor and blocked bays use no model.
  const indoor=p.front==null ? 0 : hall?.full?.layout.stands.length ??
    (hall ? showLayout(hall.site).stands.length : kinds.length-2);
  const obstacles=[...h.vehicles.cars];
  for (const peer of world.stores.peers?.values() ?? []) obstacles.push(peer);
  const frames=showBays(p);
  for (const b of frames) {
    const {x,z,heading,sign,slot,nx,nz}=b;
    if (!world.terrain.ready(x,z) || world.poles?.near(x,z,2.7).length ||
        world.trunksNear?.(x,z,2.65,undefined,[]) ||
        !footprintClear(world.city,x,z,heading,5,2.2,{rails:true,paths:frames.length>1})) continue;
    const ground=world.terrain.heightAt(x,z);
    if(Math.abs(world.surfaceY(x,z,ground).y-ground)>1) continue;
    bays.push(b);
    if (!sign || stands.length>=kinds.length-indoor || personInBay(b,h.player.pos) ||
        obstacles.some(c=>occupied(b,c))) continue;
    const kind=kinds[kinds.length-1-stands.length];
    const {color,name}=SHOW_CARS[kind];
    const outline=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
      [x+1.6*u*nz+2.8*v*nx,z-1.6*u*nx+2.8*v*nz]);
    stands.push({x,z,heading,slot,kind,color,name,outline,id:'yard:'+p.x+','+p.z+':'+slot});
  }
  const pads=[];
  const terrace=terraceSite(h,p,bays,obstacles);
  const mesh=bays.length ? paint(bays,world,p,pads,terrace) : null;
  if (mesh) h.scene.add(mesh);
  const shop = new DisplayCars(stands,world.stores.d);
  if (p.front==null) shop.setStock(kinds.reverse());
  // The wheel contact spans exactly the asphalt strips in the mesh.
  function deck(x,z) {
    if (Math.abs(x-p.x)>51 || Math.abs(z-p.z)>51) return null;
    for (const b of pads) {
      const dx=x-b.x,dz=z-b.z,u=dx*b.nz-dz*b.nx;
      if(u<b.lo || u>b.hi) continue;
      const v=dx*b.nx+dz*b.nz;
      if(v>=b.start && v<=b.end) return world.terrain.heightAt(x,z)+.073;
    }
    return null;
  }
  return { shop, bays, deck, terrace, awaitingHall:p.front!=null && !hall, dispose() {
    shop.dispose();
    if (mesh) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      if(--users===0) { grain.dispose(); grain=null; }
    }
  }};
}
