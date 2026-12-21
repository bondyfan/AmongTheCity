import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { statSync } from 'node:fs';
import { Armory, ARMS, soundId } from '../js/armory.js';
import { cityAcoustics, reflections, spaceAt, decaySeconds } from '../js/shot-space.js';
import { HALL, hallSolid } from '../js/anti-strike/hall-site.js';
import { cover } from '../js/anti-strike/match-map.js';
import { indoors } from '../js/characters/cold.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,Box3}=await import('three');
const {Weapons}=await import('../js/weapons.js');
const {makeGun,animateGun}=await import('../js/gun-models.js');

test('each gun has a model, moving parts, a finite barrel and a playable asset',()=>{
  const seen=new Set();
  for(const g of ARMS.slice(1)){
    const model=makeGun(g),id=soundId(g);
    assert.ok(!seen.has(id));seen.add(id);
    assert.ok(model.tip.position.z<0);
    for(const reloadPhase of [0,.45,.82,1]){
      animateGun(model,{gun:g,cooldown:g.interval*.53,reloadPhase},.4);
      const b=new Box3().setFromObject(model.root);
      assert.ok([...b.min,...b.max].every(Number.isFinite),g.label);
      assert.ok(b.max.z-b.min.z>.12,g.label);
    }
    const asset=g.rocket ? 'rocket_launch' : 'atc_'+id;
    assert.ok(statSync(new URL('../public/assets/sounds/'+asset+'.mp3',import.meta.url)).size>2000,g.label);
  }
  assert.equal(seen.size,19);
});

test('all group keys cycle owned guns, scopes reset, launcher reload respects stock and legacy saves',()=>{
  const a=new Armory(), seen=new Set();
  for(let key=2;key<=8;key++) {
    while(!seen.has(a.selectGroup(key))) {
      a.equip(a.selectGroup(key),false);
      assert.equal(a.gun.key,key);
      seen.add(a.slot);
    }
  }
  assert.equal(seen.size,19);
  a.equip(3,false);
  a.step(.45,{aim:true});assert.equal(a.magnification,4);
  a.switchZoom(-1);assert.equal(a.magnification,8);assert.ok(a.fov<9);
  a.equip(19,false);assert.equal(a.magnification,1);
  assert.equal(a.step(.31,{pressed:true}),'shot');
  assert.equal(a.ammo.rounds,0);
  assert.ok(a.startReload());
  assert.equal(a.step(3,{}),'loaded');
  assert.deepEqual(a.ammo,{rounds:1,reserve:4});
  const old=[{slot:1,rounds:0,reserve:2},{slot:2,rounds:3,reserve:45}];
  const paid=new Armory(null,false);
  paid.restore(old);
  assert.equal(paid.selectGroup(6),undefined);
  assert.deepEqual(paid.snapshot(),old);
  assert.ok(paid.purchase(19,()=>true));
  paid.restore(paid.snapshot());assert.equal(paid.selectGroup(8),19);
});

const origin={x:0,y:1.4,z:0},forward={x:0,y:0,z:-1};
test('source geometry, stereo wall direction, hall ceiling and foyer shelter',()=>{
  const field=cityAcoustics({},origin),street=cityAcoustics({buildingHitAt:(x,y,z)=>x>8 || x< -17},origin);
  const room=spaceAt(origin,(o,d)=>d.y ? 1.2 : d.x<0 ? 2 : 5,true);
  const arena=spaceAt({x:7,y:1.55,z:27},cover,true,true);
  assert.deepEqual([field.size,street.size,room.size,arena.size],['field','street','room','hall']);
  assert.ok(field.wet<street.wet && street.wet<room.wet && room.wet<arena.wet);
  const taps=reflections(street,0,0,0,-1);
  assert.ok(taps[0].pan>0 && taps[1].pan<0 && taps[0].delay<taps[1].delay);
  assert.ok(decaySeconds.hall>2*decaySeconds.room);
  const world={antiStrike:{solid:hallSolid,inside:true}};
  const foyer={x:HALL.x,y:HALL.y+1.54,z:HALL.z+137};
  assert.ok(indoors({pos:foyer},world));
  assert.equal(cityAcoustics(world,foyer).size,'hall');
  assert.equal(cityAcoustics(world,origin).size,'field');
});

for(const pod of [false,true]) test((pod?'helicopter':'launcher')+' rocket hits a vehicle before the wall and uses city demolition',()=>{
  const log=[], relay=[], damaged=[];
  const w=new Weapons(new Scene(),{heightAt:()=>0,buildingHitAt:(x,y,z)=>z<=-34,
    applyHit(h){ h.id??='blast'+log.length;log.push(h); }},{damage:c=>damaged.push(c)});
  w.onDetonate(h=>relay.push(h));
  const car={x:pod?1.05:0,y:0,z:-19,heading:Math.PI/2,len:5,wid:2,speed:0};
  const plane={...car,y:25,rotorSpeed:0,damage:0};
  const start=w.ammo;
  if(pod) {
    const pilot={x:0,y:0,z:0,rotorSpeed:1};
    const src={x:0,y:1.75,z:0,pitch:.055,heading:0,pilot};
    const predicted=w.aimPoint(src,{cars:[pilot,car]});
    assert.ok(predicted.z< -17 && predicted.z> -20);
    assert.equal(w.ammo,start);
    assert.ok(w.fire(src));
  }
  else assert.ok(w.launch(origin,forward));
  const ctx={cars:[car,car,plane]};
  for(let i=0;i<60 && w.live.length;i++) w.update(1/60,ctx);
  assert.equal(log.length,1);assert.equal(relay.length,1);
  assert.ok(log[0].z< -17 && log[0].z> -20);
  assert.ok(car.damage>=1);assert.equal(damaged.length,1);assert.equal(plane.damage,0);
  assert.equal(w.ammo,start-Number(pod));
  w.detonate(0,0,0,null,ctx,{remote:true,id:log[0].id});
  assert.equal(log.length,1);
  assert.ok(w.launch(origin,forward));
  for(let i=0;i<60 && w.live.length;i++) w.update(.033,{cars:[]});
  assert.equal(log.length,2);assert.ok(log[1].z<=-34 && log[1].z> -34.4);
});
