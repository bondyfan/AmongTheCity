import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { gardenPlan } = await import('../js/garden-plan.js');
const { GardenStream } = await import('../js/garden-stream.js');
const { CityWorld } = await import('../js/city.js');
const { driveStep, kindOf } = await import('../js/vehicles.js');
const { climate } = await import('../js/climate.js');

const rect = (x,z,w,h) => [[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
function fixture(t) {
  const f = { _id:22, _home:'0,0', o:rect(54,50,12,9), t:'house', h:6 };
  const road = { p:[[10,40],[100,40]], d:1, w:6, t:'residential', _vg:null };
  const cell = { buildings:[f], roads:[road] };
  const city = { chunkIndex:new Map([['0,0',cell]]) };
  const world = { scene:new Scene(), city, terrain:{ heightAt:()=>0, ready:()=>true } };
  const stream = world.gardens = new GardenStream(world,'cz');
  const sim = { prefetch:true, drawR:160, models:new Map() };
  const plan = () => gardenPlan(world,f,'cz');
  function scan(list=[[5,f]]) {
    stream.scan(list,sim);
    for (let k=0;k<200 && stream.queue.length;k++) stream.step();
    assert.equal(stream.queue.length,0);
    return stream.live.get(f._id);
  }
  t.after(()=>stream.dispose());
  return { f,road,cell,world,stream,sim,plan,scan };
}

test('domestic footprints only, with enough space beyond the full pavement',t=>{
  const {f,road,plan} = fixture(t);
  for (const type of ['roof','shed','school','service','dormitory','garage','carport','public','parking','retail']) {
    f.t=type;
    assert.equal(plan(),false,type);
  }
  f.t='house';
  f.u='cafe';
  assert.equal(plan(),false);
  delete f.u;
  assert.ok(plan().sections.length);
  road.t='service';
  assert.equal(plan(),false);
  road.t='residential';
  road.w=18;
  assert.equal(plan(),false);
  road.w=14;
  const pair = n=>[[n,n],[n,n]];
  road._vg = {n:2,ds:90,w:pair(20),t:pair(1),d:pair(0),u:[1,1]};
  assert.equal(plan(),false);
});

test('parking, existing fences, footpaths and the full garage approach stay open',t=>{
  const {plan,cell} = fixture(t);
  cell.paved=[{o:rect(52,42,16,6),t:'parking'}];
  assert.equal(plan(),false);
  cell.paved=[];
  cell.barriers=[{p:[[48,44],[70,44]],k:'fence'}];
  assert.equal(plan(),false);
  cell.barriers=[{p:[[48,41],[70,41]],k:'fence'}];
  assert.equal(plan(),false,'mapped fence inside a widened road');
  cell.barriers=[{p:[[48,41],[59,41]],k:'fence'}];
  assert.ok(plan().sections.flat().every(p=>p.x>60),'no parallel run behind half a wall');
  cell.barriers=[];
  cell.roads.push({p:[[55.5,40],[55.5,51]],d:1,t:'service',w:3});
  const right=plan();
  assert.ok(right.sections.length);
  assert.ok(right.sections.flat().every(p=>p.z>51 || Math.abs(p.x-55.5)>2.24));
  assert.ok(right.openings.some(g=>g.kind==='drive'));
  cell.roads.pop();
  cell.buildings.push({o:rect(52,47,4,3),t:'garage'});
  assert.ok(plan().sections.flat().every(p=>p.z>50 || p.x<=51.35 || p.x>=56.65));
  cell.buildings.pop();
  cell.roads.push({p:[[60,40],[60,50]],t:'footway',w:1.6});
  assert.equal(plan().path.length,0);
  assert.ok(plan().sections.flat().every(p=>p.z>50 || Math.abs(p.x-60)>1));
});

test('shared frontage stays on its own side of a shorter neighbour at a bend',t=>{
  const {f,cell,world,plan} = fixture(t);
  f.o=rect(54,50,15,9);
  const next={_id:23,t:'house',o:rect(48,47,6,12),h:6};
  cell.buildings.push(next);
  const a=plan(), b=gardenPlan(world,next,'cz');
  assert.ok(a && b);
  assert.ok(a.sections.flat().every(p=>p.x>=54));
  assert.ok(b.sections.flat().every(p=>p.x<=54));
});

test('incomplete tiles and height maps retry, slopes follow the terrain, cliffs have no floating spans',t=>{
  const {plan,world,scan} = fixture(t);
  world.city.tile=60;
  const tile={state:1};
  world.city.tileAt=(i,j)=>i===1 && j===0 ? tile : null;
  assert.equal(plan(),null);
  assert.equal(scan(),undefined);
  tile.state=2;
  world.terrain.ready=x=>x<60;
  assert.equal(scan(),undefined);
  world.terrain.ready=()=>true;
  world.terrain.heightAt=(x,z)=>200+x*.08+z*.01;
  const item=scan();
  for (const p of item.plan.sections.flat()) assert.equal(p.y,world.terrain.heightAt(p.x,p.z));
  world.terrain.heightAt=(x,z)=>x+z;
  assert.equal(plan(),false);
});

test('Low, detailed and surveyed versions have one owner, one shared path and no ghost contacts after travel',t=>{
  const {f,world,sim,stream,scan} = fixture(t);
  sim.prefetch=false;
  const low=scan();
  const c=stream.contacts;
  assert.ok(low.plan.beds.length && low.plan.path.length && low.plan.gate);
  assert.equal(world.scene.children.length,1);
  assert.ok(Number.isFinite(c.floor(60,46,Infinity)));
  let freed=false;
  low.mesh.geometry.addEventListener('dispose',()=>{freed=true});
  sim.prefetch=true;
  const high=scan();
  assert.equal(freed,true);
  assert.ok(high.leaves?.isInstancedMesh);
  assert.ok(high.mesh.geometry.index.count>low.mesh.geometry.index.count);
  assert.deepEqual(high.plan,low.plan);
  for (const attr of Object.values(high.mesh.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
  assert.ok(high.mesh.geometry.index.count<50000);
  stream.paving(f._id,true);
  assert.equal(high.mesh.geometry.drawRange.start,high.pathCount);
  stream.paving(f._id,false);
  assert.equal(high.mesh.geometry.drawRange.start,0);
  const bare=climate.bare;
  try {
    climate.bare=true;
    stream.step();
    assert.equal(high.leaves.visible,false);
    assert.equal(high.mesh.geometry.drawRange.count,high.bareCount);
  } finally { climate.bare=bare; }
  for (let n=0;n<3;n++) {
    stream.surveyed(f._id,true);
    assert.equal(c.posts.size+c.walls.size+c.paths.size,0);
    assert.equal(world.scene.children.length,0);
    stream.surveyed(f._id,false);
    assert.equal(world.scene.children.length,1);
    assert.ok(c.collide({x:56,z:43.42},.38));
    assert.ok(!c.collide({x:56,z:43.42},.38,{yLo:3}));
  }
  for (let z=40;z<=50;z+=.1) assert.ok(!c.collide({x:60,z},.49));
  scan([]);
  assert.equal(c.posts.size+c.walls.size+c.paths.size,0);
  assert.equal(world.scene.children.length,0);
  scan();
  sim.models.set(f._id,{damaged:true});
  assert.equal(scan(),undefined);
  assert.equal(c.posts.size+c.walls.size+c.paths.size,0);
});

test('a slow car stops against the fence and a fast car clears a mapped driveway without damage',t=>{
  const {world,cell,scan} = fixture(t);
  cell.roads.push({p:[[55.5,40],[55.5,55]],d:1,t:'service',w:3});
  scan();
  Object.assign(world,{
    trunksNear:CityWorld.prototype.trunksNear,
    heightAt:()=>0, surfaceY:()=>({y:0,road:true}),
    collide:(p,r,opts)=>world.gardens.contacts.collide(p,r,opts),
  });
  assert.ok(world.trunksNear(64,43.42,2,0,[])>0);
  for (const x of [64,55.5]) {
    const {len,wid}=kindOf('fabia');
    const car={kind:'fabia',len,wid,x,z:x===64?39:30,heading:Math.PI,speed:x===64?2:14,steer:0,_lat:0,
      yaw:0,offroad:0,y:0,mesh:{userData:{}}};
    let impact=0;
    for (let i=0;i<120;i++) {
      driveStep(car,{gas:x===64?.08:.45,steer:0,brake:false},1/60,world,null);
      impact=Math.max(impact,car.impactV??0);
      if (x===64) assert.ok(car.z+len/2<43.48);
    }
    if (x===64) assert.ok(impact>1);
    else assert.ok(!impact && car.z>54);
    assert.equal(world.gardens.fences.damaged.size,0);
  }
});

test('one visible post yields one hull probe, including where two panels turn a corner',t=>{
  const {stream,scan} = fixture(t);
  const {plan}=scan();
  const corners=plan.sections.flat().map(p=>p.x.toFixed(2)+','+p.z.toFixed(2));
  assert.ok(corners.length>new Set(corners).size);
  const positions=[];
  const count=stream.contacts.appendPosts(60,45,50,0,positions,0);
  assert.equal(count,new Set(corners).size+1); // the tip of the open gate
});

test('the nearest ready plots win the budget even after travel and a warp clears pending work',t=>{
  const {f,cell,sim,stream,scan,world} = fixture(t);
  // Each candidate reuses the same isolated lot. Keep its original footprint
  // out of the neighbours list so it cannot block all of the replicas.
  cell.buildings=[];
  sim.prefetch=false;
  sim.focus={x:60,z:45};
  const line=Array.from({length:18},(_,i)=>[i+10,{...f,_id:100+i}]);
  scan(line);
  assert.equal(stream.live.size,18);
  scan([[1,f],...line]);
  assert.ok(stream.live.has(f._id));
  assert.ok(!stream.live.has(117));
  sim.prefetch=true;
  stream.scan([[1,f],...line],sim);
  assert.ok(stream.queue.length);
  stream.step({x:901,z:0});
  assert.equal(stream.queue.length+stream.live.size+world.scene.children.length,0);
  assert.equal(stream.contacts.posts.size+stream.contacts.paths.size+stream.contacts.walls.size,0);
});

test('surveyed gates remain aligned with the three original openings on the lower tiers',async t=>{
  const { world }=fixture(t);
  const {worldPoint}=await import('../js/brozanska-ultra/gardens/geometry.js');
  const {edge}=await import('../js/brozanska-ultra/gardens/frontage.js');
  for(const [id,x,z,nx,nz,side,u] of [
    [141563488,1599.45,-3768,-.1988467862,.9800305891,1,5.94],
    [141563563,1602.45,-3750.1,.2854765866,-.9583856836,-1,19.05],
    [141567566,1568.3,-3776.65,-.1898183826,.9818192204,1,47.5],
  ]) {
    const f={_id:id,t:'house',o:rect(x-5,z,10,8),_ent:{x,z,nx,nz,len:10,w:2}};
    const plan=gardenPlan(world,f,'cz');
    assert.ok(plan.sections.length>6);
    assert.equal(gardenPlan(world,f,'mahe'),false);
    const [X,,Z]=worldPoint({x:u,y:0,z:edge(u,side)+side*.21});
    const c=world.gardens.contacts;
    for(const [a,b] of plan.sections)c.segment(a.x,a.z,b.x,b.z,.108,0,1.3);
    assert.equal(c.collide({x:X,z:Z},.38),id===141567566);
    for(let i=0;i<80;i++) {
      const px=x+i*.1*nx, pz=z+i*.1*nz;
      assert.equal(c.collide({x:px,z:pz},.38),false);
    }
  }
});

test('a fast impact tears a local opening, spends kinetic energy and leaves no hidden solid after streaming',t=>{
  const {world,stream,sim,scan,f}=fixture(t);
  const item=scan(), fences=stream.fences;
  const {len,wid}=kindOf('fabia');
  Object.assign(world,{trunksNear:CityWorld.prototype.trunksNear,
    heightAt:()=>0,surfaceY:()=>({y:0,road:true}),collide:(p,r,o)=>stream.contacts.collide(p,r,o)});
  const car={kind:'fabia',len,wid,x:64,z:37,heading:Math.PI,speed:19,steer:0,_lat:0,
    yaw:0,offroad:0,y:0,mesh:{userData:{}}};
  let hit=false;
  for (let i=0;i<42;i++) {
    driveStep(car,{gas:0,steer:0,brake:false},1/60,world,null);
    if (car.impactWith==='fence') {
      hit=true;
      assert.ok(car.speed>6&&car.speed<19);
      assert.ok(car.damage>0&&car.damage<.3);
      assert.ok(car.impactV<9);
    }
    fences.step(1/60,{x:64,z:44});
  }
  assert.ok(hit && car.z>46);
  assert.ok(fences.damaged.get(f._id).length>0);
  assert.ok(fences.fragments.live.length>0&&fences.fragments.live.length<=36);
  const first=item.parts.find(p=>p.broken).spans[0];
  assert.ok(first.mesh.geometry.index.array.slice(first.start,first.end).every(x=>x===0));
  const check=()=>{
    assert.ok(!world.collide({x:64,z:43.42},.39));
    assert.ok(world.collide({x:56,z:43.42},.39));
  };
  check();
  sim.prefetch=false;
  scan();
  check();
  scan([]);
  assert.equal(fences.active.size,0);
  scan();
  check();
  for(let i=0;i<140;i++) fences.step(.1,{x:64,z:44});
  assert.equal(fences.fragments.live.length,0);
  assert.equal(world.scene.children.length,1);
});

test('wrong height, travelling parallel, and a retreating vehicle cannot take a panel with them',t=>{
  const {stream,scan}=fixture(t);
  scan();
  const c={len:4,wid:1.75,x:64,z:41.25,y:0,heading:Math.PI,speed:18};
  for(const delta of [{y:5},{y:-6},{speed:-18},{air:true},{heading:Math.PI/2,z:42.12,x:63.5}]) {
    assert.equal(stream.fences.strike({...c,...delta},1.4,1.9),undefined);
  }
  assert.equal(stream.fences.damaged.size,0);
});

test('same impact speed, more mass can shear the same supports, energy and yaw balance',t=>{
  const {stream,scan}=fixture(t);
  scan();
  const c={len:4,wid:1.75,x:64,z:41.25,y:0,heading:Math.PI,speed:6};
  assert.equal(stream.fences.strike({...c},1,1.9),undefined);
  const heavier={...c};
  const hit=stream.fences.strike(heavier,4,1.9);
  assert.ok(hit && hit.cost>0);
  const change=.5*4*(6**2-heavier.speed**2-heavier._lat**2-1.9*heavier.yaw**2);
  assert.ok(Math.abs(change-hit.cost)<1e-6);
  assert.ok(Math.abs(heavier.yaw)>.001);
});

test('reverse gear strikes from the rear and a broken fence stays open across detail changes',t=>{
  const {stream,scan,sim}=fixture(t);
  scan();
  const c={len:4,wid:1.75,x:64,z:41.25,y:0,heading:0,speed:-13};
  const hit=stream.fences.strike(c,1.45,1.9);
  assert.ok(hit && c.speed>-13 && c.speed<0);
  assert.ok(!stream.contacts.collide({x:64,z:43.42},.37));
  sim.prefetch=false;
  scan();
  assert.ok(!stream.contacts.collide({x:64,z:43.42},.37));
  stream.step({x:700,z:0},.016);
  assert.equal(stream.fences.fragments.live.length,0);
});
