import assert from 'node:assert/strict';
import test from 'node:test';
import {register} from 'node:module';
import {buildingPlan,planToWorld} from '../js/interiors.js';
import {INTERIOR,WALK} from '../js/config.js';
import {chunkKey} from '../js/geo.js';
import {roomUse} from '../js/room-detail/scope.js';
import {groundSlabs} from '../js/room-detail/ground.js';
import {clearSpot,routineStep} from '../js/resident-route.js';
import {residentSpot} from '../js/resident-spot.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {BuildingModel}=await import('../js/destructible.js');
const {finishRooms}=await import('../js/residential-detail.js');
const {Interiors}=await import('../js/interiorsim.js');
const {InteriorVisit}=await import('../js/interior-visit.js');
const {packRoom,roomSize}=await import('../js/webgpu/room-light.js');

function feature(t='apartments',w=23,d=14,lv=5,id=2851) {
  return {_id:id,t,lv,h:lv*3.1+.5,r:'gabled',o:[[0,0],[w,0],[w,d],[0,d]],
    _ent:{x:w/2,z:0,i:0,t:.5,nx:0,nz:-1,w:2,len:w}};
}
function model(t,f) {
  const p=buildingPlan(f,[],[],217);
  p.facades=false;
  const scene=new Scene(),m=new BuildingModel(scene,f,p,{}, {shellOnly:true});
  m.addShell();
  m.ensureInterior();
  t.after(()=>m.dispose());
  return {m,p,scene,q:(u,v)=>planToWorld(p.fr,u,v,{})};
}
const signature=pieces=>pieces.map(b=>[b.propType,b.x,b.y,b.z,b.hx,b.hy,b.hz,b.yaw,b.col,b.flat,b.household?.variant]);

test('same address on return, distinct units, fitted common rooms, no second furnishing layer',t=>{
  const {m,p,q}=model(t,feature());
  assert.equal(p.use,'flats');
  assert.ok(!p.block && p.lift);
  const props=m.pieces.filter(b=>b.propType);
  const upstairs=p.floors[1].y;
  assert.ok(!m.pieces.some(b=>b.kind==='wall' && b.bot<upstairs-.01 && b.top>upstairs-.01));
  assert.deepEqual(signature(props),signature(model(t,feature()).m.pieces.filter(b=>b.propType)));
  assert.ok(props.every(b=>b.common || b.household));
  assert.ok(new Set(props.filter(b=>b.flat).map(b=>b.household.flatStyle.wood)).size>=2);
  for (const type of ['counter','bed','sofa','wardrobe','mailbox','whiteboard'])
    assert.ok(props.some(b=>b.propType===type),type);
  const finish=finishRooms(m,1,q(0,0));
  assert.ok(finish.lights.length>1);
  for (const style of ['fabric','veneer','parquet','aggregate','rug','enamel'])
    assert.ok(finish.items.some(b=>b.style===style),style);
  assert.ok(finish.items.every(b=>Number.isFinite(b.x+b.y+b.z+b.col+b.yaw) && Math.min(b.hx,b.hy,b.hz)>0));
});

test('shell appearance does not suppress fallback rooms, genuine shop and panel fittings remain exclusive',t=>{
  const {p,m}=model(t,feature('panel',14,8,1));
  assert.ok(!p.block && roomUse(p)==='flats');
  assert.ok(m.pieces.some(b=>b.household));
  for (const extra of [{arcade:true},{epee:true},{block:{}},{storeFittings:true},{brand:{}},{customFront:true}])
    assert.equal(roomUse({...p,...extra}),undefined);
  assert.equal(roomUse({...p,sign:{shop:true}},0),undefined);
  assert.equal(roomUse({...p,sign:{shop:true}},1),'flats');
  const generic=model(t,feature('yes',19,14,4));
  assert.ok(generic.m.pieces.some(b=>b.flat));
});

test('a skew facade does not cut a passage between flats at the windows',t=>{
  const f=feature('residential',38,13,3,141558187);
  f.o=[[1778,-201.1],[1790.8,-202],[1791.9,-185.9],[1793.4,-163.9],[1787,-163.5],[1780.6,-163]];
  delete f._ent;
  const {m,p,q}=model(t,f),level=p.floors[1];
  let ends=0;
  for (const w of level.walls) {
    if (w.u0!==w.u1 || w.kind==='core' || w.gaps.length) continue;
    for (const v of [w.v0,w.v1]) {
      if (Math.abs(v)<p.fr.hv-.01) continue;
      const {x,z}=q(w.u0,v-Math.sign(v)*.65);
      if (!p._foot(x,z,.4)) continue;
      assert.ok(m.occupied(x,level.y+1.4,z),JSON.stringify({w,v,x,z}));
      ends++;
    }
  }
  assert.ok(ends>=2);
});

test('a small garage receives storage only when the default arrangement did not fit',t=>{
  const {p,m}=model(t,feature('garage',4.4,3.8,1,29));
  assert.equal(p.use,'garage');
  const props=m.pieces.filter(b=>b.propType);
  assert.ok(props.some(b=>b.common));
  assert.ok(props.every(b=>b.common));
  const large=model(t,feature('garage',13,12,1,29));
  assert.ok(large.m.pieces.some(b=>b.propType && !b.common));
  assert.ok(!large.m.pieces.some(b=>b.common));
  const hall=model(t,feature('industrial',24,17,1,29));
  const racks=hall.m.pieces.filter(b=>b.propType==='rack');
  assert.ok(racks.length>=4);
  for (const rack of racks) assert.ok(Math.abs(rack.x-12)>2.8);
});

test('walk from landing to landing along stacked ordinary flights without a rail across either end',t=>{
  for (const f of [feature(),feature('house',12,9,2,111),feature('office',20,13,3)]) {
    const {m,p,q}=model(t,f);
    const {land,run}=p.core;
    let y=p.floors[0].y;
    const v=(land.v0+land.v1)/2,z=(run.v0+run.v1)/2;
    const walk=(u,v)=>{
      const pos=q(u,v);
      const hit=m.pushOut({...pos},WALK.radius,y+INTERIOR.stepUp-.06,y+INTERIOR.headroom);
      assert.equal(hit,false,JSON.stringify({type:p.use,u,v,y}));
      const h=m.supportY(pos.x,pos.z,y+INTERIOR.stepUp);
      assert.ok(Math.abs(h-y)<=INTERIOR.stepUp,JSON.stringify({u,v,y,h}));
      y=h;
    };
    const segment=(a,b,c,d)=>{
      const n=Math.ceil(Math.hypot(a-c,b-d)/.06);
      for (let i=0;i<=n;i++) walk(a+(c-a)*i/n,b+(d-b)*i/n);
    };
    const a=run.u0+.544,b=run.u1-.544;
    for (let i=1;i<p.storeys;i++) {
      segment(b,v,a,v);
      segment(a,v,a,z);
      segment(a,z,b,z);
      segment(b,z,b,v);
      assert.ok(Math.abs(y-p.floors[i].y)<.01,JSON.stringify({use:p.use,i,y,expected:p.floors[i].y,run,land}));
    }
  }
});

test('room visit packs only active eye-relative lights and frees them on leaving',t=>{
  const {m,p,scene,q}=model(t,feature());
  const v=new InteriorVisit(scene);
  t.after(()=>v.dispose());
  const eye={...q(0,p.floors[1].corridorV),y:p.floors[1].y+1.6};
  const data=new Float32Array(roomSize);
  const pack=()=>packRoom(data,0,eye,1,1,null,v);
  v.visitRooms(m,eye,eye.y-1.6);
  pack();
  assert.ok(data[83]>0 && data[81]>0 && data[81]<2);
  assert.ok(Math.abs(data[87]+1.6)<.0001);
  assert.ok(Math.abs(data[99]-(p.floors[2].y-INTERIOR.slabT-eye.y))<.0001);
  const original=Object.values(v.rooms.batch.meshes).reduce((a,b)=>a+b.count,0);
  v.releaseRooms();
  pack();
  assert.ok(data.slice(76).every(x=>x===0));
  v.visitRooms(m,eye,eye.y-1.6);
  assert.equal(Object.values(v.rooms.batch.meshes).reduce((a,b)=>a+b.count,0),original);
  v.visitRooms(m,eye,p.floors[0].y);
  pack();
  assert.ok(data[107]>0);
  assert.equal(data[107],v.rooms.ground.rows.length);
  v.releaseRooms();
  pack();
  assert.ok(data.slice(104).every(x=>x===0));
});

test('hillside cut follows only the ground slabs, retaining courtyards, upper decks and damaged floors',t=>{
  const {m,p,q}=model(t,feature());
  const g=groundSlabs(m,[[-2,-2,0,0],[0,-2,2,0],[-2,0,0,2]],q(0,0));
  assert.equal(g.rows.length,2);
  const y=p.floors[0].y;
  const sample=(u,v,h=.15)=>{
    const {x,z}=q(u,v);
    return g.level(x,z,y+h,y+1);
  };
  assert.equal(sample(-1,1),y);
  assert.equal(sample(1,-1),y);
  assert.equal(sample(1,1),y+.15);
  assert.equal(sample(-1,-1,.86),y+.86);
  m.damaged=true;
  assert.equal(sample(-1,-1),y+.15);
});

test('ordinary residents change activities while staying on the slab and clear of furniture',t=>{
  for (const f of [feature(),feature('house',12,9,2,111),feature('office',21,15,2)]) {
    const {m,p}=model(t,f),fi=p.use==='flats'?1:0,level=p.floors[fi];
    let seed=127;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    let spot;
    for (const r of level.rooms) {
      spot=residentSpot(m,fi,r,random);
      if (spot && (fi===0 || spot.flat)) break;
    }
    assert.ok(spot);
    const o={...spot,model:m,fi,y:level.y,walkT:0,heading:0,wait:0,speed:1,
      mesh:{position:{set(){}},rotation:{}},animate(){}};
    const acts=new Set();
    for (let i=0;i<800;i++) {
      const {x,z}=o;
      routineStep(o,.05,[o],true);
      assert.ok(Math.hypot(o.x-x,o.z-z)<.051);
      assert.ok(clearSpot(m,o.x,o.z,o.y));
      if (o.at) acts.add(o.activity);
    }
    assert.ok(acts.size && o.walkT>1,p.use+' '+[...acts]);
  }
});

test('a bare shell retains street collision and the visitor takes priority over an earlier pending job',t=>{
  const f=feature('office',24,12,2,812),other=feature();
  f._home=other._home=chunkKey(0,0);
  const terrain={heightAt:()=>217,ready:()=>true};
  const city={chunkIndex:new Map([[f._home,{buildings:[f],roads:[]}]])};
  const sim=new Interiors(new Scene(),city,{terrain,heightAt:terrain.heightAt});
  t.after(()=>sim.dispose());
  // Start with streamed shells. Building the street atlas requires a
  // browser, while the actual queue, geometry and collisions run headless.
  function shell(g) {
    const plan=buildingPlan(g,[],[],217);
    plan.facades=false;
    const m=new BuildingModel(sim.scene,g,plan,{}, {shellOnly:true});
    m.bb=g._bb={minX:0,maxX:24,minZ:0,maxZ:14};
    m.addShell();
    sim.models.set(g._id,m);
    return m;
  }
  const a=shell(f),b=shell(other);
  assert.equal(sim.isActive(f),false);
  sim.prepareRooms(f);
  const prefetch=sim._approach.get(a);
  prefetch.next();
  sim._wantFull(other,false);
  sim._stepFullQ(0);
  const first=sim._fullJob.gen;
  sim._doorTarget=f;
  sim._scanT=2;
  sim.update(1/60,{x:12,z:-1},true);
  assert.equal(b.pausedInterior,first);
  assert.equal(sim._approach.has(a),false);
  if (!a.interiorBuilt) assert.equal(sim._fullJob.gen,prefetch);
  assert.equal(sim.isActive(f),!!a.interiorBuilt);
  sim._stepFullQ(Infinity);
  assert.ok(sim.isActive(f) && a.pieces.some(b=>b.office));
  sim._stepFullQ(Infinity);
  assert.ok(b.interiorBuilt && !b.pausedInterior);
});
