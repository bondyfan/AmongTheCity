import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const {Gunfire} = await import('../js/copfire.js');
const {Scene, Group} = await import('three');

const foot = {foot:true,x:0,y:0,z:0};
function fixture(city, draws = [.1,0,.25,.25]) {
  const events = [], scene = new Scene();
  const audio = {
    prepare(){},
    report(p,air){ events.push([air ? 'air' : 'ground',p]); },
    pass(p){ events.push(['pass',p]); },
    panel(p){ events.push(['clang',p]); },
  };
  const vitals = {damage:n=>events.push(['damage',n])};
  const gun = new Gunfire({scene,city,audio,vitals,rnd:()=>draws.shift() ?? .8});
  const surface = gun.fx.surface;
  const impact = surface.impact.bind(surface);
  surface.impact = (hit,melee) => {events.push([hit.material,hit]);impact(hit,melee);};
  return {gun,scene,events,names:()=>events.map(([n])=>n)};
}
function barrier(distance,style) {
  return {interiors:{traceImpact(o,d,max) {
    if (Math.abs(d.x)<.001 || distance>max) return;
    return {kind:'wall',distance,box:{style},normal:{x:0,y:0,z:1}};
  }}};
}

test('stationary close miss travels past the head, then hits metal exactly once',()=>{
  const {gun,scene,events,names} = fixture(barrier(9,'steel'));
  assert.equal(gun.shoot(0,1.42,4,foot,false,2),'wall');
  assert.deepEqual(names(),['ground']);
  gun.update(.008);
  const {line,flame}=gun.fx.flights[0];
  assert.ok(line.isMesh && line.visible && flame.visible && line.material.depthTest);
  assert.ok(line.position.z<4 && line.position.z>2);
  gun.update(.014);
  assert.deepEqual(names(),['ground','pass']);
  assert.ok(events[1][1].clearance>.28 && events[1][1].clearance<1);
  gun.update(.02);
  assert.deepEqual(names(),['ground','pass','clang','metal']);
  assert.ok(events[3][1].point.z < -4);
  assert.ok(gun.fx.surface.pool[0].m.visible);
  gun.update(.9);
  assert.ok(!line.visible && !flame.visible);
  assert.equal(gun.stats.dmg,0);
  assert.equal(events.length,4);
  gun.dispose();
  assert.equal(scene.children.length,0);
});

test('scattered round stops at timber in front with no whizz or metal',()=>{
  const {gun,names}=fixture(barrier(2,'oak'));
  assert.equal(gun.shoot(0,1.42,4,foot,false),'wall');
  gun.update(.06);
  assert.deepEqual(names(),['ground','wood']);
});

test('no effect behind cover, no invented surface at the end of empty air',()=>{
  const {gun,names}=fixture({buildingAt:()=>true});
  assert.equal(gun.shoot(0,1.42,4,foot,false),'blocked');
  assert.deepEqual(names(),[]);
  gun.city=null;
  assert.equal(gun.shoot(0,1.42,4,foot,false),'miss');
  gun.update(.3);
  assert.deepEqual(names(),['ground','pass']);
});

test('gunship muzzle and direction follow the actual shot, one injury and no wall effect',()=>{
  const {gun,names,events}=fixture(null,Array(6).fill(.25));
  const bore = {x:0,y:43,z:66};
  assert.equal(gun.shoot(0,43,66,foot,true,3.2,1,false,null,{gunship:true,muzzle:()=>bore}),'foot');
  const r=gun.fx.flights[0];
  assert.deepEqual(events[0],['air',{x:0,y:43,z:66}]);
  assert.deepEqual(r.flame.position.toArray(),[0,43,66]);
  bore.x=1;
  gun.update(.032);
  assert.equal(r.flame.position.x,1);
  assert.ok(Math.abs(r.line.position.x)<1e-8);
  assert.ok(r.dir.y<0 && r.line.position.y<43 && r.line.visible && r.hot.visible);
  gun.update(.31);
  assert.deepEqual(names(),['air','damage']);
  assert.equal(gun.stats.hitFoot,1);
});

test('actual car part supplies surface and moving anchor including during flight',()=>{
  const {gun,names,scene,events}=fixture(null,Array(4).fill(.25));
  const mesh=new Group();
  scene.add(mesh);
  mesh.userData.traceCar=()=>({distance:8,anchor:mesh,part:'glass',material:'glass'});
  const car={mesh,x:0,y:0,z:0};
  assert.equal(gun.shoot(0,1.42,10,{car},false),'car');
  mesh.position.x=1;
  gun.update(.05);
  assert.deepEqual(names(),['ground','glass']);
  assert.ok(Math.abs(events[1][1].point.x-1)<1e-8);
  mesh.position.x=2;
  gun.update(.05);
  assert.ok(Math.abs(gun.fx.surface.pool[56].m.position.x-2)<1e-8);
  assert.equal(car.damage,.012);
  gun.dispose();
  assert.deepEqual(scene.children,[mesh]);
});

test('burst reuses a bounded pool and clears marks on disposal',()=>{
  const {gun,scene}=fixture(barrier(2,'steel'),Array(160).fill(.5));
  for (let i=0;i<40;i++) {
    gun.shoot(0,1.45,12,foot,false);
    gun.update(.018);
  }
  assert.equal(gun.fx.flights.length,24);
  assert.ok(scene.children.length<=24*3+80);
  gun.dispose();
  assert.equal(scene.children.length,0);
});
