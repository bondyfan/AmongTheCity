import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { engineKind } from '../js/enginekinds.js';
import { seatsOf } from '../js/netride.js';
import { townKind } from '../js/traffic-models.js';
import { RANGER_BED as bed, RANGER_TUB_HALF_GAP as tub } from '../js/ranger-bed.js';
import { fuelTypeOf, tankOf, levelOf, burn, fill } from '../js/fuel.js';
import { carOffer } from '../js/prices.js';
import { hullParts } from '../js/carhull.js';
register(new URL('./three-alias.mjs', import.meta.url));

const T=await import('three');
const { kindOf, bodySurface, eyeAnchor, seatAnchor, cabinSpec, driveStep, tyreStep,
  setCarLod, normalizeKind, Vehicles }=await import('../js/vehicles.js');
const { setCarState }=await import('../js/carmesh.js');
const { setDoor }=await import('../js/cardoor.js');
const { openTrunkView }=await import('../js/hunting/trunk-view.js');
const { STRAP_CHANCE }=await import('../js/hunting/trunk-gear.js');
const { kitModel, placeKit }=await import('../js/hunting/trunk-kit.js');
const { luggageSpace, placement }=await import('../js/hunting/cargo-space.js');
const { restoreCargo }=await import('../js/hunting/trunk-cargo.js');
const { makeAnimal }=await import('../js/wildlife/models.js');
const { blank, serialize, parse }=await import('../js/savegame.js');
const kind='ranger', K=kindOf(kind);
const close=(a,b,tol=.00001)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
function pickup(t) {
  const fleet=new Vehicles(new T.Scene());
  const car=fleet.add(kind,0,0,0,0xe59a26);
  t.after(()=>fleet.remove(car));
  return car;
}

test('Double Cab wheel centres, collision size, open load floor and two detail levels', t=>{
  const c=pickup(t),{carState:s,lod}=c.mesh.userData;
  const parts=[];
  assert.equal(hullParts(c,parts),1);
  assert.deepEqual([2*parts[0].hl,2*parts[0].hw],[5.37,1.91]);
  assert.deepEqual(c.wheels.map(w=>[w.position.x,w.position.z]),[
    [-.81,-1.635],[.81,-1.635],[-.81,1.635],[.81,1.635]]);
  close(bed.back-bed.front,1.544);
  close(bed.top-bed.floor,.529);
  assert.deepEqual([2*bed.halfWidth,2*tub],[1.584,1.224]);
  const triangles=[];
  for(const far of [false,true]){
    setCarLod(c.mesh,far);
    const mesh=far?s.far:s.body;
    assert.equal(lod.near.visible,!far);
    assert.equal(lod.far.visible,far);
    const g=mesh.geometry;
    triangles.push(g.index.count/3);
    const ray=new T.Raycaster(new T.Vector3(0,2.5,1.81),new T.Vector3(0,-1,0));
    ray.layers.enableAll();
    const hits=ray.intersectObject(mesh,false);
    close(hits[0].point.y,bed.floor,.013);
    if(!far){
      g.computeBoundingBox();
      close(g.boundingBox.min.y,.229,.003);
    }
  }
  assert.ok(triangles[1]<triangles[0]);
  t.diagnostic('near / far body triangles '+triangles.join(' / '));
});

test('one shared tailgate geometry, independent hinges, lights and driver door',t=>{
  const a=pickup(t),b=pickup(t);
  const pivot=a.mesh.userData.rangerTailgate,s=a.mesh.userData.carState;
  assert.equal(s.rangerPanel.geometry,b.mesh.userData.carState.rangerPanel.geometry);
  assert.ok(setDoor(a,0,1));
  assert.ok(setDoor(a,0,0));
  const view=openTrunkView(a);
  view.move(.5);
  close(pivot.rotation.x,Math.PI/4);
  view.move(1);
  close(pivot.rotation.x,Math.PI/2);
  assert.equal(b.mesh.userData.rangerTailgate.rotation.x,0);
  const top=s.rangerPanel.localToWorld(new T.Vector3(0,bed.top,bed.back));
  close(top.y,bed.floor);
  close(top.z,bed.back+bed.top-bed.floor);
  for (const [on,stop] of [[false,false],[true,false],[true,true]]) {
    setCarState(a.mesh,on,stop);
    assert.deepEqual([s.lit,s.brake],[on,stop]);
    assert.equal(s.rangerPanel.material,s.body.material);
  }
  view.dispose();
  assert.equal(pivot.rotation.x,0);
});

test('all five occupants fit the cab in two rows',()=>{
  assert.equal(seatsOf(kind),5);
  assert.equal(cabinSpec(kind).nSeats,5);
  const rows=new Map();
  for(let i=0;i<5;i++){
    const a=seatAnchor({kind},i), eye=eyeAnchor({kind},i);
    assert.ok(eye.y>a.y+.5 && eye.y+.13<bodySurface(kind).topAt(a.z,eye.x));
    const row=rows.get(a.z)??[];
    assert.ok(row.every(x=>Math.abs(x-eye.x)>.44));
    row.push(eye.x);
    rows.set(a.z,row);
  }
  assert.deepEqual([...rows.values()].map(row=>row.length),[2,3]);
});

test('strap kit fits on the ribs and wildlife keeps its physical scale after closing',t=>{
  const car=pickup(t),view=openTrunkView(car),space=luggageSpace(kind,view.spec);
  view.move(1);
  assert.equal(STRAP_CHANCE[kind],50);
  const model=kitModel(),kit=placeKit(model,car,view.spec);
  const bounds=new T.Box3().setFromObject(kit);
  assert.ok(bounds.max.x<tub && bounds.max.z<bed.back && bounds.min.z>bed.front);
  close(bounds.min.y,bed.floor,.017);
  kit.removeFromParent();
  model.geometry.dispose();
  model.material.dispose();
  for(const species of ['roe','boar','stag']){
    const animal={species,scale:1,root:makeAnimal(species)};
    const load=placement(animal,space,[]);
    if(species==='stag') {
      assert.ok(load.overGate);
      assert.ok(load.z-load.d/2>bed.front && load.z+load.d/2>bed.back);
      assert.ok(load.z+load.d/2<=space.gateEnd+.22);
      assert.equal(placement(animal,space,[load]),null);
      t.diagnostic('stag W/H/L (m) '+load.shape.size.toArray().map(n=>n.toFixed(3)).join('/'));
      for(const scale of [.88,1.06,1.25]) {
        animal.scale=scale;
        animal.root.scale.setScalar(scale);
        const measured=placement(animal,space,[]);
        if(scale>1.06) assert.equal(measured,null);
        else {
          assert.ok(measured.overGate);
          close(measured.d,load.d*scale);
          assert.deepEqual(animal.root.scale.toArray(),[scale,scale,scale]);
        }
      }
      animal.scale=1;
      animal.root.scale.setScalar(1);
    } else {
      assert.ok(load && load.w<=2*tub && load.d<=bed.back-bed.front);
      restoreCargo(car,load);
      view.move(0);
      assert.ok(animal.root.visible && animal.root.parent===car.mesh.userData.body);
      t.diagnostic(species+' W/H/L (m) '+[load.w,load.h,load.d].map(n=>n.toFixed(3)).join('/'));
      animal.root.removeFromParent();
      view.move(1);
    }
    assert.deepEqual(animal.root.scale.toArray(),[1,1,1]);
  }
  view.dispose();
});

test('four-cylinder diesel, AT10, acceleration, off-road steering and stop',t=>{
  const {eng,box,vmax,accel}=engineKind(kind);
  assert.deepEqual([K.driveRear,eng.cyl,eng.diesel,box.kph.length,vmax*3.6,accel],[.5,4,1,10,180,K.accel]);
  const c=pickup(t);
  let seconds=0;
  while(c.speed<100/3.6 && seconds<15){tyreStep(c,K,1,false,1/120);seconds+=1/120;}
  close(seconds,10.5,.25);
  t.diagnostic('0-100 km/h in '+seconds.toFixed(2)+' s');
  const field={surfaceY:()=>({y:0,road:false}),heightAt:()=>0,supportY:()=>0,collide:()=>false};
  const truck=pickup(t);
  for(let i=0;i<200;i++)driveStep(truck,{gas:1,steer:.22},1/60,field);
  assert.ok(truck.offroad>.9 && truck.speed>5 && Math.abs(truck.heading)>.15);
  for(let i=0;i<240 && truck.speed>0;i++)driveStep(truck,{gas:-1,steer:0},1/60,field);
  close(truck.speed,0);
});

test('diesel fills to 80 l, burns and survives a normal garage save',t=>{
  const c=pickup(t);
  assert.equal(fuelTypeOf(kind),'nafta');
  assert.equal(tankOf(kind),80);
  const before=levelOf(c);
  close(fill(c,150),80-before);
  assert.equal(levelOf(c),80);
  assert.equal(fill(c,1),0);
  c.speed=c.vGround=20;
  for(let i=0;i<300;i++)burn(c,.1);
  assert.ok(levelOf(c)<80);
  const car={kind,x:30,z:165,h:1.55,look:25,color:c.color,fuel:levelOf(c)};
  const saved=parse(serialize({...blank(),car})).state.car;
  assert.equal(normalizeKind(saved.kind),kind);
  assert.equal(carOffer(saved.kind).name,'Ford Ranger Wildtrak');
  close(saved.fuel,levelOf(c),.006);
  assert.deepEqual([saved.color,saved.look],[c.color,25]);
});

test('only Czech commercial traffic picks up the Ranger at village and highway speeds',()=>{
  const count=(speed,czech=true)=>Array.from({length:100},(_,i)=>
    townKind(speed/3.6,.5,.1,(i+.5)/100,czech)).filter(k=>k===kind).length;
  assert.deepEqual([count(30),count(50),count(90),count(90,false)],[0,6,11,0]);
  assert.equal(townKind(90/3.6,.5,.4,.01,true),'octaviaCombi');
});
