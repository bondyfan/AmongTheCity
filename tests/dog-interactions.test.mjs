import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { PROP, DOG_BREEDS } from '../js/pedprops.js';
import { yardDog, patrol } from '../js/dog-behavior.js';
import { GardenContacts } from '../js/brozanska-ultra/contacts.js';
import * as vitals from '../js/vitals.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Scene } = await import('three');
const { Dogs } = await import('../js/dogs.js');
const { FootCombat } = await import('../js/foot-combat.js');
const { trace, shotPath } = await import('../js/foot-trace.js');
const { dogSounds, dogSample } = await import('../js/dog-sound.js');
const { GardenStream } = await import('../js/garden-stream.js');

const forward = {x:0,y:0,z:-1}, focus = {x:0,z:0};
const owner = (breed=3,pid=11,z=-4) => ({
  pid,breed,prop:PROP.DOG,propTint:0x986633,x:-.5,z,heading:0,speed:0,state:'walk',
});

function fixture(t, breed=3, roll=.17) {
  const calls = [], rolls = [], bites = [], p = owner(breed);
  const player = {x:0,y:0,z:0,bite:n=>bites.push(n)};
  const world = {gardens:{contacts:new GardenContacts()}};
  const dogs = world.dogs = new Dogs(new Scene(),{
    player,world,sound:(d,event)=>calls.push(event),choose:()=>{rolls.push(roll);return roll;},
  });
  const tick = (n=1,people=[p],at=focus) => {
    for(let i=0;i<n;i++) dogs.update(1/30,people,at);
  };
  tick();
  t.after(()=>dogs.dispose());
  return {p,d:p.dog,dogs,world,tick,player,calls,rolls,bites};
}

test('one choice per incident including subsequent collapse, detached after ambulance pickup',t=>{
  for (const breed of [0,2,3]) {
    for (const roll of [.49999,.5]) {
      const {p,d,dogs,tick,bites,calls,rolls} = fixture(t,breed,roll);
      assert.ok(dogs.leads.geometry.drawRange.count);
      dogs.ownerHit(p,'fist');
      tick(4);
      assert.equal(dogs.leads.geometry.drawRange.count,0);
      assert.deepEqual(bites,[]);
      p.dead=true; p.state='rag';
      dogs.ownerHit(p,'bullet');
      tick(70,[]);
      assert.equal(rolls.length,1);
      assert.ok(calls.includes('bark'));
      assert.equal(d.mode,roll<.5?'chase':'bark');
      if (roll<.5) {
        assert.ok(bites.length>=1 && bites.length<=2);
        assert.equal(bites[0],[5,0,11,14][breed]);
      } else assert.deepEqual(bites,[]);
    }
  }
});

test('a lethal first blow targets the attacker, armour absorbs damage and dying stops bites',t=>{
  vitals.reset();
  t.after(()=>vitals.reset());
  vitals.addArmour(10);
  const {p,d,dogs,tick,player} = fixture(t);
  player.bite=n=>vitals.damage(n,'pokousání psem');
  Object.assign(p,{state:'dead',dead:true,by:'bullet'});
  dogs.ownerHit(p);
  tick(37);
  assert.equal(vitals.hp(),96);
  assert.equal(vitals.armour(),0);
  player.gone=true;
  tick(80);
  assert.equal(d.incident,null);
  assert.equal(vitals.hp(),96);
});

test('dachshund barks and flees, unknown injuries and a passing AI vehicle never hurt the player',t=>{
  const {p,d,dogs,tick,bites,calls,rolls} = fixture(t,1);
  dogs.ownerHit(p,null); dogs.ownerHit(p,'blast');
  assert.equal(d.incident,null);
  const start = d.z;
  dogs.ownerHit(p,'fist');
  tick(60);
  assert.ok(d.z<start-3 && calls.includes('bark'));
  assert.deepEqual(rolls,[]);
  assert.deepEqual(bites,[]);
  const f = fixture(t);
  const car = {x:4,z:-4};
  f.dogs.ownerHit(f.p,car);
  f.tick(100);
  assert.ok(f.d.x>3 && f.d.incident.target===car);
  assert.deepEqual(f.bites,[]);
});

test('a remote shooter still provokes a warning, a fleeing dog turns along the fence', t=>{
  const f=fixture(t);
  f.player.x=62;
  f.dogs.ownerHit(f.p,'bullet');
  f.tick(20);
  assert.ok(f.calls.includes('bark'));
  f.tick(100);
  assert.equal(f.d.incident,null);
  assert.deepEqual(f.bites,[]);
  const low=fixture(t,1);
  const x=low.d.x;
  low.world.gardens.contacts.segment(-20,-5.5,20,-5.5,.047,0,1.3);
  low.dogs.ownerHit(low.p,'fist');
  low.tick(40);
  assert.ok(Math.abs(low.d.x-x)>1 && low.d.z>-5.5);
  assert.deepEqual(low.bites,[]);
});

test('no bite across fences or walls, on a different floor, or if the target steps out during windup',t=>{
  for (const barrier of ['fence','wall','floor','step']) {
    const {p,d,dogs,tick,bites,world,player} = fixture(t);
    if (barrier==='fence') world.gardens.contacts.segment(-2,-.44,2,-.44,.047,0,1.5);
    if (barrier==='wall') world.solidAt=(x,y,z)=>Math.abs(z+2)<.09;
    if (barrier==='floor') player.y=2;
    dogs.ownerHit(p,'bullet');
    if (barrier==='step') {
      for (let i=0;i<80 && !d.bite;i++) tick();
      assert.ok(d.bite>0);
      player.z=50;
    }
    tick(120);
    assert.deepEqual(bites,[],barrier);
    if (barrier==='wall') assert.ok(d.z < -2);
    if (barrier==='step') assert.equal(d.incident,null);
  }
});

test('ray ordering, gaps between legs, close cover and actual shoulder ray',t=>{
  const {p,d,dogs,tick,world} = fixture(t);
  tick(1,[owner(3,12,-8),p]);
  const eye = {x:d.x,y:.39,z:0};
  const ray = (cars=[],targets=[])=>trace(world,eye,forward,18,cars,targets,eye,true);
  assert.equal(ray().object,d);
  assert.equal(trace(world,eye,forward,18),null);
  assert.equal(trace(world,{...eye,y:.06},forward,18,[],[],eye,true),null);
  const human = {x:eye.x,z:-1,y:0};
  assert.equal(ray([],[{nearest:(x,z,r,visit)=>visit(human)}]).object,human);
  assert.equal(ray([{x:0,y:0,z:-2,len:2}]).kind,'car');
  const remove = world.gardens.contacts.segment(-1,-2,1,-2,.047,0,1.25);
  assert.equal(ray().kind,'wall');
  remove();
  assert.equal(ray().object,d);
  const shoulder={...eye,x:-.45};
  world.solidAt=(x,y,z)=>x<-.29 && z<-.2 && z>-.5;
  assert.equal(shotPath(world,eye,forward,shoulder,18,[],[]).hit.kind,'wall');
  assert.equal(d.dead,false);
});

test('live firearm dispatch kills once, never bills a hunt and never resurrects on LOD change',t=>{
  const {p,d,dogs,tick,world,calls,bites} = fixture(t);
  dogs.ownerHit(p,'fist');
  tick(6);
  const arm = Object.assign(Object.create(FootCombat.prototype),{
    world,stats:{shots:0,hunted:0},combat:{targets:[],now:1},alertAt:5,arms:{gun:{damage:15,range:50,pellets:8}},
    cars:()=>[],hud:{feedback(){}},hands:{},sounds:{fire(){}},fx:{fire(){},impact(){}},
  });
  const eye = {x:d.x,y:.39,z:d.z+1.6};
  arm.fire({pos:eye,y:eye.y-1.76*.8,heading:0},{position:eye,getWorldDirection:v=>v.copy(forward)},0);
  assert.equal(d.dead,true);
  assert.equal(arm.stats.hunted,0);
  assert.equal(dogs.hit(d),false);
  tick(4,[]);
  assert.ok(d.fall>0 && d.fall<1);
  assert.equal(dogs.count,1);
  tick(60,[],{x:1000,z:1000});
  assert.equal(dogs.count,0);
  const back=owner();
  tick(50,[back]);
  assert.equal(back.dog,d);
  assert.equal(d.fall,1);
  assert.equal(dogs.count,1);
  assert.equal(dogs.trace(eye,forward,20),undefined);
  assert.equal(calls.filter(s=>s==='yelp').length,1);
  assert.deepEqual(bites,[]);
});

const plot = seed=>({id:'cz/garden/'+seed,seed,points:[{x:1,z:0},{x:4,z:0}]});
test('all offered yards are used once, dogs stay on their route and death survives streaming',t=>{
  const {dogs,tick,world} = fixture(t);
  const stream=world.gardens;
  stream.live=new Map([1,2,3,4].map(i=>[i,{remove:[],plan:{yard:plot(i)}}]));
  stream.forEachDogYard=GardenStream.prototype.forEachDogYard;
  dogs.env.forEachDogYard=(...args)=>stream.forEachDogYard(...args);
  tick(1,[]);
  assert.equal(dogs.count,4);
  const d=dogs.visible[0],start=d.x;
  let moved=0;
  for(let i=0;i<500;i++){
    tick(1,[]);
    assert.ok(d.x>=1 && d.x<=4 && d.z===0);
    moved=Math.max(moved,Math.abs(d.x-start));
  }
  assert.ok(moved>1);
  assert.ok(dogs.hit(d));
  stream.live.delete(1);
  tick(55,[]);
  stream.live.set(1,{remove:[],plan:{yard:plot(1)}});
  tick(1,[]);
  assert.equal(dogs.count,4);
  assert.equal(dogs.visible.filter(a=>a.id===d.id && a.fall===1).length,1);
});

test('quiet afternoon and night favour short calls on arrival, staying put never restarts one',()=>{
  function count(hour,crowd) {
    let calls=0;
    for(let seed=0;seed<128;seed++) {
      const d=yardDog(plot(seed));
      const env={hourOf:()=>hour,sound:()=>calls++};
      const people=Array.from({length:crowd},()=>({state:'walk',x:3,z:-2,speed:1}));
      const start=calls;
      for(let i=0;i<160;i++) patrol(d,.5,i*.5,env,people,focus);
      assert.ok(calls-start<=2);
    }
    return calls;
  }
  assert.ok(count(23,0)>count(15,0));
  assert.ok(count(15,0)>count(15,8)*2);
  assert.ok(count(15,0)>count(9,0)*2);
});

test('patrol follows successive segments with no diagonal shortcut, including during an alert',()=>{
  const route=plot(12);
  route.points.push({x:4,z:4});
  const d=yardDog(route);
  let barks=0;
  const env={hourOf:()=>23,sound:()=>barks++};
  for(let i=0;i<2000;i++){
    patrol(d,.1,i*.1,env,[],{x:-13,z:0});
    assert.ok((d.z===0 && d.x>=1 && d.x<=4) || (d.x===4 && d.z>=0 && d.z<=4));
  }
  assert.ok(barks<=2);
});

test('local bark, bite and yelp samples are bounded, distinct and routed as spatial cues',()=>{
  for(const breed of DOG_BREEDS) for(const kind of ['bark','bite','yelp']){
    let previous;
    for(let i=0;i<3;i++) {
      const a=dogSample(breed.key,kind,i);
      assert.ok(a.every(n=>Math.abs(n)<.85) && a.some(n=>Math.abs(n)>.75));
      assert.notDeepEqual(a,previous);
      assert.ok(Math.abs(a.at(-1))<.001);
      previous=a;
    }
  }
  const ctx={currentTime:0,createBuffer:(c,n)=>({getChannelData:()=>new Float32Array(n)})};
  const calls=[],sound=dogSounds(()=>({ctx}),(...args)=>calls.push(args));
  const d=yardDog(plot(12));
  sound(d,'yard');sound(d,'yard');
  d.dead=true;
  sound(d,'yelp');sound(d,'bark');
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].slice(3,5),[d.x,d.z]);
  assert.ok(calls[0][1]<calls[1][1] && calls[0][6]>40);
});
