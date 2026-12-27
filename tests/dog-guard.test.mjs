import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {yardDog,patrol,stepSignals} from '../js/dog-behavior.js';
import {yardDepth} from '../js/dog-yard-path.js';
import {distanceGain} from '../js/spatialsfx.js';
import * as vitals from '../js/vitals.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {Dogs}=await import('../js/dogs.js');
const {GardenContacts}=await import('../js/brozanska-ultra/contacts.js');
const {dogSounds}=await import('../js/dog-sound.js');
const {dogYard}=await import('../js/garden-dog-yard.js');

const large=0x10003;
const box=(x,z,w,h)=>[[x,z],[x,z+h],[x+w,z+h],[x+w,z]];
const lot=(seed=large,x=0)=>({seed,id:'cz/garden/'+x,ring:box(x,0,20,16),
  points:[{x:x+2,z:3},{x:x+11,z:3}]});

function encounter(yard=lot(),hour=12) {
  let now=0;
  const calls=[],bites=[],d=yardDog(yard);
  const player={x:18,y:0,z:13,bite:n=>bites.push({n,now})};
  const env={hourOf:()=>hour,groundY:()=>0,quietUntil:100,world:{gardens:{contacts:new GardenContacts()}},
    sound:(dog,kind)=>calls.push({kind,now})};
  d.silentUntil=100;
  const tick=(frames=1,who=player)=>{
    for(let i=0;i<frames;i++) {
      now+=1/30;
      stepSignals(d,1/30);
      patrol(d,1/30,now,env,[],who);
      assert.ok(yardDepth(yard.ring,d.x,d.z)>.25);
    }
  };
  return {d,env,calls,bites,tick,player};
}

test('the generated plot supplies all sides including the gate, independently of patrol or breed',()=>{
  const poly=box(0,0,31,20).map(([x,z])=>({x,z}));
  const plan={poly,drives:[],gate:[{x:0,z:9},{x:1.2,z:9}],beds:[]};
  const site={obstacles:[],roads:[]};
  for (const region of ['cz','liege','mahe']) {
    let count=0;
    for (let i=0;i<80;i++) {
      const yard=dogYard(region,{_id:i},site,plan,p=>({...p,y:0}));
      if (!yard) continue;
      count++;
      assert.deepEqual(yard.ring,box(0,0,31,20));
      const {tick,player,calls,d}=encounter(yard,10);
      Object.assign(player,{x:33,z:17});
      assert.ok(Math.hypot(d.x-33,d.z-17)>12);
      tick();
      assert.equal(calls[0]?.kind,'yard');
      assert.equal(d.aggressive,yardDog(yard).aggressive);
    }
    assert.ok(count>0 && count<80);
  }
});

test('one pair of barks at 2 m from fence segments and corners, day and night',()=>{
  for (const hour of [0,5.99,6,9,15,20.99,21,23]) {
    const {d,player,calls,bites,tick}=encounter(lot(),hour);
    Object.assign(player,{x:21.5,z:17.5});
    tick(10);
    assert.deepEqual(calls,[]);
    Object.assign(player,{x:21.2,z:17.6});
    tick();
    assert.equal(calls.length,1);
    player.z=10;
    for(let i=0;i<90;i++) { player.x=i%2 ? 21.95 : 22.05; tick(12); }
    assert.equal(calls.length,2);
    assert.ok(calls[1].now-calls[0].now>=.52 && calls[1].now-calls[0].now<.82);
    player.x=23;
    tick(30);
    player.x=22;
    tick();
    assert.equal(calls.length,3);
    player.x=20;
    tick(90);
    assert.equal(calls.length,4);
    assert.deepEqual(bites,[]);
    assert.equal(d.mode,'patrol');
  }
  const diamond=[[0,10],[10,20],[20,10],[10,0]];
  assert.ok(Math.abs(yardDepth(diamond,2,5)+3/Math.sqrt(2))<1e-6);
  assert.ok(yardDepth(diamond,3,7)===0);
  assert.ok(yardDepth(diamond,3.01,7)>0);
});

test('moving away before the second call cancels it, including after a busy sound pool',()=>{
  const {player,calls,tick,env}=encounter();
  player.x=21;
  const play=env.sound;
  let busy=true;
  env.sound=(d,k)=>busy ? false : play(d,k);
  tick(8);
  assert.equal(calls.length,0);
  busy=false;
  tick(12);
  assert.equal(calls.length,1);
  player.x=23;
  tick(180);
  assert.equal(calls.length,1);
});

test('a shy dog runs around the player, changes direction, varies calls and never bites',()=>{
  for (const seed of [0,1,2,3,0x10001]) {
    const {d,calls,bites,tick}=encounter(lot(seed));
    assert.equal(d.aggressive,false);
    const headings=new Set();
    for(let i=0;i<450;i++) {
      tick();
      if (i>160) headings.add(Math.round(Math.sin(d.h)*3));
    }
    assert.ok(headings.size>=4);
    assert.ok(calls.length>=6 && calls.length<25);
    const delta=calls.slice(1).map((v,i)=>v.now-calls[i].now);
    assert.ok(Math.min(...delta)>.62 && Math.max(...delta)-Math.min(...delta)>.19);
    assert.deepEqual(bites,[]);
    tick(300,null);
    assert.equal(d.mode,'patrol');
    assert.equal(d.z,3);
  }
});

test('an attacking dog rounds the house, bites with a cooldown, then returns inside the lot',()=>{
  const yard=lot();
  yard.blocks=[{o:box(5,5,10,5)}];
  const {d,tick,player,bites,calls}=encounter(yard);
  Object.assign(player,{x:10,z:13});
  d.x=10;
  for(let i=0;i<240;i++) {
    tick();
    assert.ok(!(d.x>5 && d.x<15 && d.z>5 && d.z<10));
  }
  assert.ok(bites.length>=2 && bites.length<=5,JSON.stringify({bites,x:d.x,z:d.z}));
  assert.ok(bites.every(({n,now},i)=>n===14 && (!i || now-bites[i-1].now>=1.12)));
  assert.ok(calls.filter(s=>s.kind==='yard').length>=3);
  const before=calls.length;
  player.z=16.02;
  tick();
  assert.equal(d.mode,'return');
  tick(300);
  assert.equal(calls.length,before);
  assert.equal(d.mode,'patrol');
  assert.equal(d.z,3);
});

test('leaving during the lunge, a closed panel, a different floor or losing bite permission cancels damage',()=>{
  for (const end of ['left','fence','upstairs','bike','gone']) {
    const {d,player,tick,env,bites}=encounter();
    Object.assign(player,{x:10,z:.35});
    Object.assign(d,{x:10,z:1.1});
    for(let i=0;i<60 && !d.windup;i++) tick();
    assert.ok(d.windup>0);
    if (end==='left') player.z=-.01;
    if (end==='fence') env.world.gardens.contacts.segment(0,.71,20,.71,.047,0,1.3);
    if (end==='upstairs') player.y=3;
    if (end==='bike') player.bite=null;
    tick(100,end==='gone'?null:player);
    assert.deepEqual(bites,[],end);
    assert.equal(d.windup,0);
  }
});

test('one local target per client, no bites for the neighbour, no lingering attack on boarding or unload',t=>{
  vitals.reset();
  t.after(()=>vitals.reset());
  const a=lot(),b=lot(3,20);
  let car=null,loaded=true;
  const player={x:20.1,z:3,y:0,bite:n=>vitals.damage(n,'pokousání psem')};
  const dogs=new Dogs(new Scene(),{player,playerCar:()=>car,sound:()=>true,
    forEachDogYard:(_p,_range,visit)=>{ if (loaded) {visit(a);visit(b);} }});
  t.after(()=>dogs.dispose());
  const neighbor={x:4,z:3,state:'walk',speed:2,bite:()=>assert.fail('wrong target')};
  const tick=n=>{for(let i=0;i<n;i++) dogs.update(1/30,[neighbor],player);};
  tick(120);
  assert.equal(vitals.hp(),100);
  assert.equal(dogs.yards.get(a.id).mode,'patrol');
  player.x=19.9;
  tick(120);
  assert.ok(vitals.hp()<=86);
  const hp=vitals.hp();
  car={};
  tick(60);
  assert.equal(vitals.hp(),hp);
  car=null;
  player.x=9;
  tick(4);
  const old=dogs.yards.get(a.id);
  loaded=false;
  tick(60);
  loaded=true;
  tick(1);
  assert.notEqual(dogs.yards.get(a.id),old);
  assert.equal(vitals.hp(),hp);
  player.gone=true;
  tick(60);
  assert.equal(vitals.hp(),hp);
});

test('nearby dogs share the audio throttle, retry a missed greeting and vary the spatial sample',()=>{
  const ctx={currentTime:0,createBuffer:(c,n)=>({getChannelData:()=>new Float32Array(n)})};
  const voices=[],sound=dogSounds(()=>({ctx}),(...args)=>{voices.push(args);return true;});
  const left=encounter(lot()),right=encounter(lot(3,21));
  for (const f of [left,right]) { f.env.sound=sound;f.player.x=20.5; }
  for(let i=0;i<80;i++) { ctx.currentTime+=1/30;left.tick();right.tick(); }
  assert.equal(voices.length,4);
  assert.ok(voices[0][3]<20 && voices[1][3]>21);
  assert.ok(voices.every(v=>v[1]*distanceGain(30,v[5],v[6])>.30));
  for (const side of [true,false]) {
    const pair=voices.filter(v=>(v[3]<20)===side);
    assert.equal(pair.length,2);
    assert.notEqual(pair[0][0],pair[1][0]);
  }
  left.player.x=17;
  for(let i=0;i<150;i++) { ctx.currentTime+=1/30;left.tick(); }
  assert.ok(voices.length>=5);
  assert.notEqual(voices.at(-1)[0],voices.at(-2)[0]);
});

test('two local clients agree on temperament, only the one inside can take damage',t=>{
  const yard=lot(),hits=[0,0];
  const clients=[19.9,20.1].map((x,i)=>{
    const player={x,z:4,y:0,bite:()=>hits[i]++};
    const dogs=new Dogs(new Scene(),{player,sound:()=>true,forEachDogYard:(_p,_r,visit)=>visit(yard)});
    t.after(()=>dogs.dispose());
    return {player,dogs};
  });
  const tick=()=>{
    for (let i=0;i<150;i++) for (const {dogs,player} of clients) dogs.update(1/30,[],player);
  };
  tick();
  assert.ok(clients.every(c=>c.dogs.yards.get(yard.id).aggressive));
  assert.ok(hits[0]>0 && hits[1]===0);
  const old=hits[0];
  clients[0].player.x=20.1;
  clients[1].player.x=19.9;
  tick();
  assert.ok(hits[0]===old && hits[1]>0);
});

test('a small dog can reach the gate and return along the narrow gap between two angled walls',()=>{
  const rotate=([x,z])=>[.8*x-.6*z,.6*x+.8*z];
  const yard=lot(1);
  yard.ring=yard.ring.map(rotate);
  yard.points=yard.points.map(p=>{const [x,z]=rotate([p.x,p.z]);return {x,z};});
  yard.blocks=[{o:box(0,6,9.55,5).map(rotate)},{o:box(10.45,6,9.55,5).map(rotate)}];
  const {tick,d,player,bites}=encounter(yard);
  [d.x,d.z]=rotate([4,3]);
  [player.x,player.z]=rotate([14,13]);
  tick(250);
  assert.ok(Math.hypot(d.x-player.x,d.z-player.z)<3.5);
  tick(360,null);
  assert.equal(d.mode,'patrol');
  assert.deepEqual(bites,[]);
});
