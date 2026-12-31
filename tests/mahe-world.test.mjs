import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { clearGranite } from '../scripts/mahe/clear-granite.mjs';
import { islandWidth, islandOffset, clockRing } from '../js/mahe/roads.js';
import { nearestSeg } from '../js/roadsegments.js';

globalThis.location = {search:'?region=mahe'};
register(new URL('./three-alias.mjs',import.meta.url));
const { carShape, seatAnchor, eyeAnchor, pickCarColor } = await import('../js/vehicles.js');
const { doorSpec } = await import('../js/cardoor.js');
const { buildCar } = await import('../js/cardetail.js');
const { laneAt } = await import('../js/ailane.js');
const { Traffic } = await import('../js/traffic.js');
const { CTL } = await import('../js/roadrules.js');
const { islandTree } = await import('../js/mahe/gardens.js');
const { profiles, busBlue } = await import('../js/mahe/fleet.js');
const { Terrain } = await import('../js/terrain.js');
const path='public/data/regions/mahe';
const read=n=>JSON.parse(readFileSync(path+'/'+n+'.json'));

test('island models have right-hand controls, working door anchors and finite buffers',()=>{
  assert.equal(pickCarColor('bus',.62),busBlue);
  for(const [kind,K] of Object.entries(profiles)) {
    assert.equal(carShape(kind).K.len,K.len);
    assert.ok(seatAnchor({kind}).x>0 && eyeAnchor({kind}).x>0);
    assert.ok(doorSpec(kind,0).stand.x>K.wid/2);
    assert.ok(doorSpec(kind,1).stand.x< -K.wid/2);
    const car=buildCar(kind,K);
    for(const g of [car.near.paint,car.near.head,car.near.glass,car.far.paint,car.wheel[0]]) {
      for(const field of ['position','normal']) assert.ok(g.attributes[field].array.every(Number.isFinite),kind);
    }
  }
});

test('right-hand drive mirrors the phone reach and seats it on the island dashboard',async()=>{
  await import('./car-canvas.mjs');
  const {Group}=await import('three');
  const {attachCabin,detachCabin,cabinSpec}=await import('../js/vehicles.js');
  const {DriverActions}=await import('../js/driver-pose/actions.js');
  const {PhonePlacement}=await import('../js/driver-pose/phone.js');
  for (const kind of ['miniHatch','short4x4']) {
    const car={kind,mesh:new Group(),steer:0};
    car.mesh.userData.body=new Group();
    const eye=eyeAnchor(car), driver=new DriverActions(car,eye,cabinSpec(kind));
    const {phone}=attachCabin(car).userData;
    let clicks=0;
    const motion=new PhonePlacement(eye,driver.spec,()=>{ clicks++; });
    assert.ok(driver.side===-1 && motion.pocket.x<eye.x);
    for(let i=0;i<53;i++) motion.step(1/60,driver);
    assert.ok(driver.position.distanceTo(motion.position)<.05);
    for(let i=53;i<91;i++) motion.step(1/60,driver);
    phone.update(motion);
    const contact=phone.phone.position.clone(), gap=phone.jaws[1].position.x;
    for(let i=91;i<130;i++) motion.step(1/60,driver);
    phone.update(null);
    assert.equal(clicks,1);
    assert.ok(phone.phone.position.distanceTo(contact)<.00001);
    assert.ok(phone.jaws[1].position.x<gap);
    driver.detach();
    detachCabin(car);
  }
});

test('default widths respect narrow sections, measured widths and single-lane one-ways',()=>{
  const hill={d:1,t:'primary',w:9,n:'Sans Souci Road'};
  assert.equal(islandWidth(hill),5.55);
  assert.equal(islandWidth({...hill,w:6.1}),6.1);
  assert.equal(islandWidth({...hill,ln:3}),9);
  assert.equal(islandOffset({w:4.65,rb:1,ow:1}),0);
  assert.ok(islandOffset({w:3.7},2.4)<.5);
});

test('the actual Victoria graph circulates clockwise around the plinth and yields on entry',()=>{
  const roads=read('tiles/0_-21').roads.filter(r=>r.d && r.p.some(([x,z])=>Math.hypot(x-257,z+99651)<9));
  for (const r of roads) {clockRing(r); r.w=islandWidth(r);}
  const traffic=new Traffic({roads,signals:[],onTileLoaded(){}},{cars:new Set()});
  const ring=traffic.edges.filter(e=>e.road.rb);
  assert.equal(ring.length,3);
  const terrain=new Terrain();
  const map=readFileSync(path+'/terrain/0_-21.bin');
  terrain.grids.set('0,-21',new Int16Array(map.buffer,map.byteOffset,map.byteLength/2));
  for(const e of ring) {
    const gap={};
    nearestSeg(e.road,257.2,-99651.4,10,gap);
    assert.ok(gap.d>3.32, 'plinth intrudes into a lane');
    for (let i=1;i<e.road.p.length;i++) {
      const [x,z]=e.road.p[i-1],[X,Z]=e.road.p[i];
      assert.ok((x-257.2)*(Z+99651.4)>(z+99651.4)*(X-257.2));
    }
    assert.equal(traffic._ctlOf(e),CTL.NONE);
    assert.ok(Math.abs(terrain.heightAt(e.a.x,e.a.z)-7.35)<.1);
    const incoming=e.a.inn.filter(other=>!other.road.rb);
    assert.ok(incoming.length>0);
    for (const other of incoming) assert.equal(traffic._ctlOf(other),CTL.GIVE);
  }
  // Follow the same steering reference that moves the live cars. A general
  // junction smoother can otherwise collapse the short links into a shortcut
  // past the wrong side of the clock even with a correct directed graph.
  const approach = traffic.edges.find(e=>e.road.n==='Francis Rachel Street' && e.b.x===257);
  const leaving = traffic.edges.find(e=>!e.road.rb && e.road.n==='Albert Street' && e.a.x===256.8);
  const south=ring.find(e=>e.a===approach.b), west=ring.find(e=>e.a===south.b);
  let length=0;
  const route=[approach,south,west,leaving].map(e=>{
    const base=length; length+=e.len;return {e,base};
  });
  const start=route[1].base, end=route[3].base;
  for(let d=start; d<=end; d+=.25) {
    const pose=laneAt(route,1,0,d,0,{},5);
    assert.ok(pose.x<257.5 && Math.hypot(pose.x-257.2,pose.z+99651.4)>2.7,
      'car crossed the island at '+[pose.x,pose.z]);
  }
});

test('no procedural planting in a lane or its shoulders, in surf or on a paved pad',()=>{
  const r={p:[[0,0],[0,50]],w:6}, pads=()=>false;
  const fits=(x,y,paved=[])=>islandTree({x,z:10},{heightAt:()=>y},[{r}],pads,paved);
  assert.equal(fits(5,12),false);
  assert.equal(fits(8,0),false);
  assert.equal(fits(8,2,[{o:[[6,0],[10,0],[10,16],[6,16]]}]),false);
  assert.equal(fits(8,2),true);
});

test('all granite instances clear the island road, paving and building envelopes',()=>{
  const {b}=read('boulders');
  assert.ok(b.length>700);
  assert.equal(clearGranite(path,b).length,b.length);
});

test('all mapped Mahé roundabouts form closed clockwise one-way circuits',()=>{
  const ways = new Set(read('manifest').tiles.flatMap(({tx,tz})=>
    read('tiles/'+tx+'_'+tz).roads.filter(r=>r.rb)));
  let count=0;
  while(ways.size) {
    const start=ways.values().next().value, p=start.p.slice();
    assert.equal(start.ow,1);
    ways.delete(start);
    while(String(p[0])!==String(p.at(-1))) {
      const next=[...ways].find(r=>String(r.p[0])===String(p.at(-1)));
      assert.ok(next?.ow,'open ring at '+p.at(-1));
      ways.delete(next);
      p.push(...next.p.slice(1));
    }
    let area=0;
    for(let i=1;i<p.length;i++) area+=p[i-1][0]*p[i][1]-p[i][0]*p[i-1][1];
    assert.ok(area>0,'wrong direction at '+p[0]);
    count++;
  }
  assert.ok(count>=20);
});
