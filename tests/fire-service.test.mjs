import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { createLayer }=await import('../js/incidents/fire-service.js');
const { stream, contact, makeWater }=await import('../js/incidents/fire-service-water.js');
const { unsafe }=await import('../js/incidents/fire-service-route.js');

function street(z=0) {
  const edges=[];
  let a={x:-320,z,out:[],inn:[]};
  for (let x=-280;x<=320;x+=40) {
    const b={x,z,out:[],inn:[]};
    const e={a,b,len:40,speed:14,pts:[[a.x,z],[x,z]],cum:[0,40],road:{w:7,t:'residential',ow:true}};
    a.out.push(e);
    b.inn.push(e);
    edges.push(e);
    a=b;
  }
  return edges;
}

function fire(id=1,x=6,z=18) {
  return {id,buildingId:'wall'+id,x,y:5,z,groundY:0,radius:5,age:0,intensity:1,wetness:0,
    phase:'burn',hits:[],suppress(amount) {
      this.hits.push(amount);
      this.wetness+=amount;
      this.intensity=Math.max(0,this.intensity-amount);
      if (!this.intensity) this.phase='smoulder';
    }};
}

function fixture(edges=street()) {
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,1.7,.1,900);
  camera.position.set(3,2,4);
  camera.lookAt(8,3,18);
  const ctx={scene,camera,traffic:{cars:new Set(),edgesNear(x,z,fn){
    for (const e of edges) if (Math.abs(e.a.z-z)<80) { fn(e); fn(e); }
  }},world:{heightAt:()=>0},vehicles:{cars:new Set()}};
  const layer=createLayer(ctx);
  const run=(fires,sec,check=()=>{})=>{
    for (let i=0;i<Math.round(sec*20);i++) {
      layer.update(.05,fires);
      check(scene.children,i*.05);
    }
  };
  return {layer,ctx,run,scene};
}

test('directed response, deployment, ballistic contact, inspection and departure',()=>{
  const {ctx,scene,run,layer}=fixture();
  const f=fire(),states=[];
  let last,waterAt,first,stopped,walk,door=false,lit=false,dark=false,wasWet=false;
  run([f],90,([u],time)=>{
    if (!u) return;
    const state=u.userData.phase;
    if (states.at(-1)!==state) states.push(state);
    const truck=u.children[0],p=truck.position;
    if (!last) assert.ok(p.x < -100);
    if (last) assert.ok(last.distanceTo(p)<1,'no spawn jump, even between edges');
    last=p.clone();
    if (state==='approach') {
      assert.equal(f.hits.length,0);
      assert.ok(Math.abs(p.z-1.89)<.01);
      const blue=u.getObjectByName('CAS beacon').material.color.b;
      lit ||= blue>1;
      dark ||= blue<1;
    }
    if (state==='deploy') {
      stopped ??= p.clone();
      assert.ok(stopped.distanceTo(p)<.001);
      assert.ok(Math.hypot(p.x-f.x,p.z-f.z)>f.radius+4.5);
      door ||= truck.children.some(m=>m.name==='CAS door' && Math.abs(m.rotation.y)>.8);
      if (u.getObjectByName('HZS nozzle operator').visible)
        walk ??=u.getObjectByName('HZS nozzle operator').position.clone();
      assert.equal(f.hits.length,0);
    }
    if (state==='water') {
      waterAt ??=time;
      assert.ok(walk.distanceTo(u.getObjectByName('HZS nozzle operator').position)>4);
      assert.ok(u.getObjectByName('HZS hose').count>4);
      if (f.hits.length) {
        first ??=time;
        assert.ok(u.getObjectByName('HZS stream').count>0);
        assert.equal(u.getObjectByName('HZS spray').count,52);
      }
    }
    if (state==='inspect') wasWet ||= f.wetness>=1;
    if (state==='leave') assert.equal(u.getObjectByName('HZS nozzle operator').visible,false);
  });
  assert.deepEqual(states,['approach','deploy','water','inspect','return','leave','retire']);
  assert.deepEqual({lit,dark,door,wasWet},{lit:true,dark:true,door:true,wasWet:true});
  assert.ok(first-waterAt>.15 && first-waterAt<1);
  assert.ok(f.hits.every(n=>n>0 && n<=.125*.05));
  assert.ok(last.x>135);
  assert.equal(scene.children.length,0);
  assert.equal(ctx.vehicles.cars.size+ctx.traffic.cars.size,0);
  layer.dispose();
});

test('fractional first dose, frame rate independent and intercepted water',()=>{
  const from=new T.Vector3(0,1.25,0),to=new T.Vector3(12,4,0),ray=stream(from,to);
  assert.equal(stream(from,new T.Vector3(100,50,0)),null);
  for (const fps of [15,30,120]) {
    const water=makeWater(new T.Group()),f=fire();
    for (let i=0;i<fps;i++) water.flow(1/fps,ray,1,f);
    assert.ok(Math.abs(f.wetness-.125*(1-ray.flight))<1e-8);
  }
  const f=fire(),water=makeWater(new T.Group());
  const k=contact({buildingHitAt:x=>x>6?{_id:'other'}:null},ray,f);
  assert.ok(k<0 && k>-.62);
  for (let i=0;i<100;i++) water.flow(.05,ray,k,f);
  assert.equal(f.hits.length,0);
  water.flow(.1,ray,1,f);
  assert.equal(f.hits.length,0);
  water.flow(.2,ray,1,f);
  assert.ok(f.hits.length);
});

test('inaccessible fire cannot starve the next call, simultaneous incidents keep separate crews',()=>{
  const blocked=street(-100);
  for (const e of blocked) e.road.closed=true;
  const {run,scene,layer}=fixture([...blocked,...street(),...street(100)]);
  const fires=[fire(1,6,-82),fire(2),fire(3,6,118)];
  const seen=new Set();
  let concurrent=0;
  run(fires,95,units=>{
    concurrent=Math.max(concurrent,units.length);
    for (const u of units) seen.add(u.userData.incidentId);
  });
  assert.equal(concurrent,2);
  assert.deepEqual([...seen],[2,3]);
  assert.deepEqual(fires.map(f=>f.intensity),[1,0,0]);
  assert.equal(scene.children.length,0);
  layer.dispose();
});

test('missing roads, late stream-in, cancellation, reset and disposal',()=>{
  const {ctx,run,layer,scene}=fixture(),f=fire();
  const traffic=ctx.traffic;
  ctx.traffic=null;
  run([f],6);
  assert.equal(scene.children.length,0);
  ctx.traffic=traffic;
  run([f],3);
  assert.equal(scene.children.length,1);
  run([],55);
  assert.equal(scene.children.length,0);
  assert.equal(f.hits.length,0);
  run([f],17);
  let disposed=0;
  scene.traverse(o=>o.geometry?.addEventListener('dispose',()=>disposed++));
  layer.reset();
  assert.ok(disposed>0);
  assert.equal(scene.children.length,0);
  run([f],3);
  assert.equal(scene.children.length,1);
  layer.dispose();
  layer.dispose();
  run([f],5);
  assert.equal(scene.children.length,0);
});

test('a newly blocked street causes withdrawal, no teleport or remote suppression',()=>{
  const {ctx,scene,run,layer}=fixture(),f=fire();
  run([f],3);
  assert.equal(scene.children.length,1);
  ctx.vehicles.cars.add({x:-102,z:1.9,y:0,heading:-Math.PI/2,len:5,wid:2,speed:0});
  run([f],130,(units,t)=>{
    for (const u of units) assert.ok(u.children[0].position.x< -108,JSON.stringify([t,u.userData.phase,u.children[0].position]));
  });
  assert.equal(scene.children.length,0);
  assert.equal(f.hits.length,0);
  layer.dispose();
});

test('a fire removed mid-stream is never dosed again and the crew drives away',()=>{
  const {scene,layer,run}=fixture(),f=fire();
  for (let i=0;i<700 && !f.hits.length;i++) layer.update(.05,[f]);
  assert.ok(f.hits.length);
  const n=f.hits.length;
  run([],90);
  assert.equal(f.hits.length,n);
  assert.equal(scene.children.length,0);
  layer.dispose();
});

test('a queued third call starts when a unit is released and a cold site stays cold',()=>{
  const {run,layer}=fixture([...street(),...street(100),...street(200)]);
  const calls=[fire(1),fire(2,6,118),fire(3,6,218),{...fire(4),phase:'out'}];
  const counts=new Map();
  run(calls,140,units=>{
    assert.ok(units.length<=2);
    for (const u of units) counts.set(u.userData.incidentId,u);
  });
  assert.deepEqual([...counts.keys()],[1,2,3]);
  assert.deepEqual(calls.map(f=>f.intensity),[0,0,0,1]);
  layer.dispose();
});

test('a close street in the field of view is not used as a visible spawn point',()=>{
  const {ctx,scene,run,layer}=fixture(street().filter(e=>e.a.x>=-80));
  const f=fire();
  ctx.camera.lookAt(-70,1.5,2);
  ctx.traffic.edgesNear(0,0,e=>{
    if (e.a.x===-80) e.a.inn.length=0;
  });
  run([f],3);
  assert.equal(scene.children.length,0);
  ctx.camera.lookAt(70,1.5,2);
  run([f],5);
  assert.equal(scene.children.length,1);
  layer.dispose();
});

test('inspection catches a reignition and reopens the line before departure',()=>{
  const {layer,run,scene}=fixture(),f=fire();
  let relit=false,checks=0;
  run([f],95,([u])=>{
    if (u?.userData.phase!=='inspect') return;
    if (checks===0) {
      f.phase='ignite';
      f.intensity=.5;
      relit=true;
    }
    checks++;
  });
  assert.ok(relit && checks>2 && f.wetness>=1.5);
  assert.equal(f.intensity,0);
  assert.equal(scene.children.length,0);
  layer.dispose();
});

test('narrow one-way street allows a broadside approach, never the bumper inside rubble',()=>{
  const edges=street();
  for (const e of edges) Object.assign(e.road,{ow:true,w:5.5});
  const {ctx,run,layer}=fixture(edges);
  const f={...fire(1,6,11.3),radius:7.315};
  const pose={x:f.x,y:0,z:0,e:edges[8],heading:-Math.PI/2};
  assert.equal(unsafe(ctx,pose,[f]),false);
  assert.equal(unsafe(ctx,{...pose,heading:Math.PI},[f]),true);
  run([f],90,units=>{
    for (const u of units) assert.ok(Math.abs(u.children[0].position.z)<.01);
  });
  assert.equal(f.intensity,0);
  layer.dispose();
});

test('crew can stop short of traffic, then follow the lane once it clears',()=>{
  const {ctx,scene,run,layer}=fixture(),f=fire();
  run([f],3);
  const car={x:-10,z:1.9,y:0,heading:-Math.PI/2,len:5,wid:2,speed:0};
  ctx.traffic.cars.add(car);
  let stop,last;
  run([f],105,([u])=>{
    if (!u) return;
    const x=u.children[0].position.x;
    if (u.userData.phase==='deploy') stop ??= x;
    if (u.userData.phase==='inspect') ctx.traffic.cars.delete(car);
    if (last!=null) assert.ok(x>=last-.001 && x-last<1);
    last=x;
  });
  assert.ok(stop<car.x-6 && last>135);
  assert.equal(f.intensity,0);
  assert.equal(scene.children.length,0);
  layer.dispose();
});
