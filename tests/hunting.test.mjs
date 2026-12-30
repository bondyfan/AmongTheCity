import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {shotPath} from '../js/foot-trace.js';
import {Armory} from '../js/armory.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,PerspectiveCamera}=await import('three');
const {Wildlife}=await import('../js/wildlife/herd.js');
const {territory,crossing,speciesAt}=await import('../js/wildlife/habitat.js');
const {contact,strikeVehicle}=await import('../js/wildlife/road.js');
const {FootCombat}=await import('../js/foot-combat.js');

function patch(t='wood'){
  const o=[[-10000,-10000],[-10000,10000],[10000,10000],[10000,-10000]];
  const cell={green:[{o,t}]};
  const world={terrain:{ready:()=>true},city:{chunkIndex:{get:()=>cell}},surfaceY:(x)=>({y:0,road:Math.abs(x)<4})};
  world.wildlife=new Wildlife(new Scene(),world);
  return world;
}
const row={id:'w2,0/1',species:'stag',x:0,y:0,z:-32,heading:Math.PI*.5,scale:1};
const car={x:0,y:0,z:0,speed:22,len:4.6,wid:1.75,heading:0};
test('deterministic woodland herds exclude parks and unsuitable ground',()=>{
  const counts={};
  for(let i=0;i<1000;i++)counts[speciesAt(i/1000)]=(counts[speciesAt(i/1000)]||0)+1;
  assert.ok(counts.roe>counts.stag && counts.stag>counts.hare && counts.hare>counts.boar && counts.boar>counts.wolf && counts.wolf>counts.bear);
  assert.ok(counts.rabbit>counts.wolf && counts.rabbit<counts.hare);
  const a=patch(), b=patch('park');
  const sites=w=>Array.from({length:15},(_,i)=>territory(w,i,1)).flat();
  assert.ok(sites(a).length>4);
  assert.deepEqual(sites(a),sites(a));
  assert.equal(sites(b).length,0);
  a.forest={solid:()=>true};
  assert.equal(sites(a).length,0);
});
test('scoped shot respects cover, downs once, falls to rest and replicates without a second score',()=>{
  const w=patch(),a=w.wildlife.add(row);
  const peer=patch().wildlife;
  peer.add(row);
  const eye={x:0,y:.95,z:0},dir={x:0,y:0,z:-1};
  const fire=()=>shotPath(w,eye,dir,eye,380,[],[{}]).hit;
  assert.equal(fire().kind,'wildlife');
  w.forest={trace:()=>({distance:8,object:{}})};
  assert.equal(fire().kind,'rock');
  assert.equal(a.hp,92);
  delete w.forest;
  const camera=new PerspectiveCamera(),arms=new Armory(),sent=[],feedback=[];
  camera.position.copy(eye);
  arms.equip(3,false);
  const f=Object.assign(Object.create(FootCombat.prototype),{
    arms,world:w,cars:()=>[],stats:{shots:0,hunted:0},sounds:{fire(){}},hands:{},
    emit:ev=>sent.push(ev),combat:{now:10,targets:[{}]},
    hud:{feedback:n=>feedback.push(n)},fx:{fire:()=>{}},report:kind=>assert.fail(kind),alertAt:0,
  });
  f.fire({pos:{x:0,z:0},y:0,heading:0},camera,0);
  assert.equal(a.dead,true);
  assert.equal(f.stats.hunted,1);
  assert.match(feedback[0],/Jelen/);
  assert.equal(fire(),null);
  const ev=sent.find(e=>e.type==='hunt');
  assert.equal(sent.find(e=>e.type==='shot').mat,undefined);
  peer.remote({...ev.row,vy:1e6});
  assert.equal(peer.live.get(row.id).dead,false);
  peer.remote(ev.row);
  assert.equal(peer.live.get(row.id).dead,true);
  w.wildlife.scan=10;
  for(let i=0;i<150;i++)w.wildlife.update(1/60,{x:0,z:0},null,[]);
  assert.equal(a.fall,1);assert.equal(a.rest,true);assert.equal(a.y,0);
  assert.equal(w.wildlife.hit(a,dir,100),undefined);
});
test('only automatic roe crossings drop by 15%, keeping the gap and the other species',t=>{
  const herd=patch().wildlife;
  let draws;
  t.mock.method(Math,'random',()=>draws.shift());
  for(const [species,pick] of Object.entries({roe:.2,stag:.6,hare:.75,rabbit:.85,boar:.95,wolf:.9999})){
    const added=[],sent=[];
    herd.add=a=>added.push(a.species);
    herd.options.send=a=>sent.push(a.species);
    // Sample the original 19% chance in 20 equal steps, then one miss.
    for(let i=0;i<=20;i++){
      draws=[(i+.5)*.19/20,.4,.4,.4,pick,.4,.4];
      herd.tryCrossing(car,9);
      assert.equal(herd.odometer,i<20 ? -145 : 0);
    }
    assert.deepEqual(added,Array(species==='roe' ? 17 : 20).fill(species));
    assert.deepEqual(sent,added);
  }
});
test('a resident roe flees the car and can still run across the road if scared from the woods',()=>{
  const herd=patch().wildlife;
  const a=herd.add({...row,species:'roe',x:6,z:-5,heading:-Math.PI/2});
  herd.walk(a,.02,car,car);
  assert.ok(a.run>0 && a.x>6);
  herd.scare(18,a.z,17);
  for(let i=0;i<90;i++){
    herd.walk(a,.02,car,car);
    assert.equal(a.jump,0);
  }
  assert.ok(a.x<0);
});
test('an animal runs a fixed path through a forest road, jumps, reaches other verge',()=>{
  const w=patch(), herd=w.wildlife;
  assert.equal(crossing(patch('park'),car,()=>.4),undefined);
  const line=crossing(w,car,()=>.4);
  const a=herd.add({...line,y:0,id:'c1'});
  const x=a.x;
  let jump=0;
  herd.scan=10;
  for(let i=0;i<250;i++) {
    herd.update(.02,{x:0,z:0},null,[]);
    jump=Math.max(jump,a.y);
  }
  assert.ok(x*a.x<0 && Math.abs(a.x)>7);
  assert.ok(jump>.56);assert.equal(a.y,0);
});
test('fast crossing uses relative sweep, rejects overpasses and transfers more force from heavier species',()=>{
  const a={...row,px:0,pz:-3.8,z:2.9};
  const hit=contact(a,car,{x:0,z:0});
  assert.ok(hit.front);
  assert.equal(contact({...a,y:5},car,{x:0,z:0}),undefined);
  assert.equal(contact(a,{...car,speed:.2},{x:0,z:0}),undefined);
  const c={...car},other={...car};
  const impact=strikeVehicle(a,c,hit);
  const light=strikeVehicle({...a,species:'hare'},other,hit);
  assert.ok(impact.vy>light.vy && c.damage>other.damage && c.speed<other.speed);
});
