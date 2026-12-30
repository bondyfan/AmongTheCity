import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { register } from 'node:module';
import './car-canvas.mjs';
import { FINISH, distance } from '../server-city/races/course.js';
import { siteOf, makeSite, inRing } from '../js/stores/site.js';
import { storeChain } from '../js/stores/chains.js';
import { marketLayout } from '../js/stores/layout.js';
import { dubinaFront } from '../js/stores/lidl/plan.js';
import { lidlMark } from '../js/stores/lidl/identity.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {landmarkOf, landmarkSolids, solidHas, LandmarkBatch}=await import('../js/landmarks.js');
const {buildShellFx}=await import('../js/stores/shellfx.js');
const {buildFixtures,pushOut}=await import('../js/stores/fixtures.js');
const {lidlSigns}=await import('../js/stores/lidl/facade.js');
const {GATE_ROWS}=await import('../js/race/start-crowd.js');
const {lotStalls}=await import('../js/parkinglots.js');
const {carrierMesh}=await import('../js/stores/props.js');

const tiles=['0_-1','-1_-1','0_0'].map(k=>JSON.parse(readFileSync(new URL('../public/data/tiles/'+k+'.json',import.meta.url))));
const stores=tiles.flatMap(cell=>cell.buildings.filter(f=>f.n==='Lidl' && storeChain(f)).map(f=>{
  const site=siteOf(f,storeChain(f),cell);
  return {cell,f,site,layout:marketLayout(site)};
}));
const dubina=stores.find(s=>dubinaFront(s.f.o)>=0);

test('Dubina is the mapped wing by the two parking aisles, including its open roof',()=>{
  const {site:s,cell,f}=dubina;
  assert.equal(s.front.i,dubinaFront(f.o));
  assert.ok(s.nx>.65 && s.nz>.7);
  const canopy=cell.buildings.filter(o=>o.t==='roof' && landmarkOf(o)?.id==='lidl-dubina-striska');
  assert.equal(canopy.length,1);
  assert.deepEqual(landmarkSolids(canopy[0]),[]);
  const glass=s.segs.filter(seg=>seg.kind==='glass');
  assert.ok(glass.some(seg=>seg.role==='left' && seg.len>23));
  assert.ok(glass.some(seg=>seg.role==='front' && seg.len>10));
  const ring=f.o.slice(3).concat(f.o.slice(0,3)).reverse();
  const reversed=makeSite({o:ring},s.chain,dubinaFront(ring));
  assert.ok(Math.hypot(s.door.x-reversed.door.x,s.door.z-reversed.door.z)<.001);
  assert.ok(distance(s.door.x,s.door.z)>FINISH.radius);
  assert.ok(distance(s.door.x,s.door.z)<13);
  assert.ok(cell.paved.some(p=>p.t==='parking' && inRing(p.o,FINISH.x,FINISH.z)));
});

test('Husova approach, race gate, exit and outgoing service road stay clear',()=>{
  const {f,site:s,cell}=dubina;
  const solids=landmarkSolids(f).filter(b=>b.bot<1.6);
  const {totem:t,bay}=s.spots;
  const mast=s.dw(t.u,t.v);
  assert.ok(t.road && distance(...mast)>24);
  assert.ok(!cell.paved.some(p=>p.t==='parking' && inRing(p.o,...mast)));
  for(const u of [bay.u0,bay.u1]) for(const v of [bay.v0,bay.v1]) assert.ok(distance(...s.dw(u,v))>FINISH.radius);
  const safe=(x,z)=>{
    assert.ok(!solids.some(b=>solidHas(b,x,z)));
    assert.ok(Math.hypot(x-mast[0],z-mast[1])>1);
    const dx=x-s.door.x,dz=z-s.door.z;
    const u=dx*s.ux+dz*s.uz,v=dx*s.nx+dz*s.nz;
    assert.ok(u<bay.u0 || u>bay.u1 || v<bay.v0 || v>bay.v1);
  };
  const path=[[3421.1,-1356.7],[3422.2,-1366.6],[3424.3,-1371.3],[3427.7,-1377.5],
    [3435.3,-1385.1],[FINISH.x,FINISH.z],[3505.2,-1448.7]];
  for(let i=1;i<path.length;i++) {
    const [x,z]=path[i-1],[u,v]=path[i],d=Math.hypot(u-x,v-z);
    assert.ok(cell.roads.some(r=>r.t==='service' && r.p.some(p=>p[0]===x && p[1]===z)));
    for(let n=0;n<d;n+=.25) for(const offset of [-1.6,0,1.6])
      safe(x+((u-x)*n+(v-z)*offset)/d,z+((v-z)*n-(u-x)*offset)/d);
  }
  for(const dx of [-2,0,2]) for(const dz of [-2,0,2]) safe(FINISH.x+dx,FINISH.z+dz);
  const c=Math.cos(-.83),sn=Math.sin(-.83);
  const stage=(x,z)=>[FINISH.x+c*x+sn*z,FINISH.z-sn*x+c*z];
  // Both drivers, the organizer, parked cars and each spectator position.
  for(const [x,z] of [[-1.88,-1.34],[-1.88,-.04],[.21,.72],[2.85,1.24]]) safe(...stage(x,z));
  for(const row of GATE_ROWS) for(let j=0;j<10;j++) {
    const [x,forward]=row(j);
    safe(...stage(x,-forward));
  }
  // A 5 m post must clear the underside of the actual rendered roof, too.
  const batch=new LandmarkBatch();
  batch.add(landmarkOf(f),f,220,null,cell.roads,{cell,marks:new Map()});
  const geo=batch.geo(),p=geo.attributes.position;
  for(const side of [-7,7]) for(const dx of [-.12,.12]) for(const dz of [-.12,.12]) {
    const [x,z]=stage(side+dx,dz);
    safe(x,z);
    for(let i=0;i<p.count;i+=3) {
      if(p.getY(i)<222 || p.getY(i)>225.4) continue;
      const face=[i,i+1,i+2].map(n=>[p.getX(n),p.getZ(n)]);
      assert.ok(!inRing(face,x,z),'awning over gate post');
    }
  }
  geo.dispose();
});

test('mapped lot at Lidl keeps the entire vehicle clear of both service lanes and the finish',()=>{
  const {cell}=dubina;
  const lot=cell.paved.find(l=>l.t==='parking' && inRing(l.o,FINISH.x,FINISH.z));
  const stalls=lotStalls(lot);
  assert.equal(stalls.length,40);
  assert.equal(lotStalls(lot),stalls);
  assert.deepEqual(lotStalls({...lot,o:lot.o.slice().reverse()}),stalls);
  const roads=cell.roads.filter(r=>r.t==='service' &&
    r.p.some(([x,z])=>Math.hypot(x-FINISH.x,z-FINISH.z)<48));
  for(const st of stalls) for(const u of [-1.04,0,1.04]) for(const v of [-2.86,0,2.86]) {
    const x=st.x+u*Math.cos(st.h)+v*Math.sin(st.h),z=st.z-u*Math.sin(st.h)+v*Math.cos(st.h);
    assert.ok(inRing(lot.o,x,z));
    assert.ok(distance(x,z)>FINISH.radius+1);
    for(const r of roads) for(let i=1;i<r.p.length;i++) {
      const [a,b]=r.p[i-1],du=r.p[i][0]-a,dv=r.p[i][1]-b;
      const k=Math.max(0,Math.min(1,((x-a)*du+(z-b)*dv)/(du*du+dv*dv||1)));
      const clearance=Math.hypot(x-a-k*du,z-b-k*dv);
      assert.ok(clearance>1.8,[x,z,clearance].join());
    }
  }
});

test('Pardubice shells share their signs and door with worker copies and stay bounded',()=>{
  assert.ok(stores.length>=5);
  for(const {cell,f,site:s} of stores) {
    const build=feature=>{
      const batch=new LandmarkBatch(),marks=new Map();
      batch.add(landmarkOf(feature),feature,220,null,cell.roads,{cell,marks});
      const geo=batch.geo(),pos=geo.attributes.position;
      assert.ok(pos.count/3<6000);
      assert.ok(pos.array.every(Number.isFinite));
      assert.ok(marks.has('@lidl/hours') && marks.has('@lidl/sq'));
      geo.dispose();
      return {marks,pos:pos.array};
    };
    const main=build(f), copy=structuredClone(f);
    assert.deepEqual(build(copy),main);
    assert.deepEqual(siteOf(copy,s.chain,null).door,s.door);
    assert.ok(lidlSigns(s).every(sign=>sign.variant!=='sq' || sign.w===sign.h));
  }
});

test('close details, shared inventory lanes, automatic doors, closing lights and disposal',()=>{
  for(const {site:s,layout:L} of stores) {
    const fx=buildShellFx(s,220);
    const initial=fx.group.children.length;
    const fit=buildFixtures(s,L,fx.group,fx.lighting);
    const objects=fx.group.children.slice(initial);
    assert.ok(objects.length<=15);
    assert.ok(objects.some(o=>o.name.includes('světelné')));
    assert.ok(L.fixtures.some(f=>f.t==='bakery'));
    assert.ok(L.fixtures.some(f=>f.t==='bins'));
    for(const obj of objects) for(const a of Object.values(obj.geometry.attributes))
      assert.ok(a.array.every(Number.isFinite));
    const {r}=L.room;
    const free=(a,b)=>assert.equal(pushOut(fit.colliders,r.u0+b,r.v1-a,.38),null,
      'blocked at '+[s.key,a,b].join(','));
    for(let a=L.room.from(s.door.x,s.door.z)[0];a<L.crossA;a+=.25) free(a,L.lane.c);
    const bakery=L.points.find(p=>p.cat==='bakery');
    for(let a=L.crossA;a<bakery.a;a+=.25)free(a,bakery.b);
    for(const till of L.tills)free(till.pay.a,till.pay.b);
    for(const p of L.selfs)free(p.a,p.b);
    assert.ok(fit.shotBoxes.length>20);
    const door=fx.boxes.filter(b=>b.leaf);
    const gap=()=>Math.hypot(door[0].x-door[1].x,door[0].z-door[1].z);
    const shut=gap();fx.setDoor(1);assert.ok(gap()>shut+1);
    fx.lighting.setOpen(false);assert.equal(fx.lighting.uniforms.shopPower.value,.25);
    fit.dispose();assert.equal(fx.group.children.length,initial);
    fx.dispose();
  }
});

test('Lidl lettering does not depend on installed fonts or a fetched logo',()=>{
  const circles=[];
  const ctx={beginPath(){},fillRect(){},moveTo(){},lineTo(){},bezierCurveTo(){},closePath(){},fill(){},
    arc(x,y,r){circles.push([x,y,r,this.fillStyle]);}};
  lidlMark(ctx);
  assert.equal(circles.length,4);
  assert.equal(circles[1][3],'#e60a14');
  assert.ok(circles[3][0]<128 && circles[3][1]<100);
});

test('Lidl baskets use solid wire while the ordinary store material stays shared',()=>{
  const {chain}=dubina.site;
  const cart=carrierMesh('trolley',chain.sign.bg,chain.id);
  const basket=carrierMesh('basket',chain.sign.bg,chain.id);
  const regular=carrierMesh('basket',chain.sign.bg);
  assert.equal(cart.children[0].material,basket.children[0].material);
  assert.ok(cart.children[0].material.vertexColors);
  assert.equal(cart.children[0].material.map,null);
  assert.ok(regular.children[0].material.map);
  for(const item of [cart,basket,regular]) item.dispose();
});

// Optional release check. Stream the map one tile at a time, keeping the
// everyday test run local to the three tiles around Pardubice.
if(process.env.LIDL_ALL_TILES) test('all standalone Lidl footprints can be furnished',t=>{
  const dir=new URL('../public/data/tiles/',import.meta.url);
  const seen=new Set(),problems=[];
  let maxMeshes=0,maxTriangles=0,compact=0;
  for(const name of readdirSync(dir).filter(v=>v.endsWith('.json'))) {
    const data=readFileSync(new URL(name,dir));
    if(!data.includes('Lidl')) continue;
    const cell=JSON.parse(data);
    for(const f of cell.buildings ?? []) {
      if(storeChain(f)?.id!=='lidl') continue;
      const s=siteOf(f,storeChain(f),cell);
      if(seen.has(s.key)) continue;
      seen.add(s.key);
      const L=marketLayout(s),{r,W,D}=L.room,fx=buildShellFx(s,220);
      const initial=fx.group.children.length,fit=buildFixtures(s,L,fx.group,fx.lighting);
      const meshes=fx.group.children.slice(initial);
      const count=meshes.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3*
        (m.isInstancedMesh?m.count:1),0);
      maxTriangles=Math.max(maxTriangles,count);
      maxMeshes=Math.max(maxMeshes,meshes.length);
      const id=[name,s.key,W.toFixed(1),D.toFixed(1)].join('/');
      if(!L.fixtures.some(f=>f.t==='bins')) compact++;
      if(!L.tills.length && !L.selfs.length) problems.push([id,'no checkout']);
      if(!L.points.some(p=>p.cat==='bakery')) problems.push([id,'no bakery']);
      for(const m of meshes) assert.ok(m.geometry.attributes.position.array.every(Number.isFinite),id);
      for(const p of [...L.tills.map(t=>t.pay),...L.selfs]) {
        if(pushOut(fit.colliders,r.u0+p.b,r.v1-p.a,.38)) problems.push([id,p.kind,p.i]);
      }
      fit.dispose(); fx.dispose();
    }
  }
  t.diagnostic(JSON.stringify({stores:seen.size,maxMeshes,maxTriangles,compact}));
  assert.ok(seen.size>=stores.length);
  assert.equal(compact,0);
  assert.ok(maxMeshes<=15);
  assert.deepEqual(problems,[]);
});
