import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {BAR, DOG, DUPLEX, STAIR, CLUBS, createClub, hallIndex, clubFootprint,
  layout, push, approachLength} from '../js/clubs/plan.js';
import {DOOR} from '../js/clubs/duplex/plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {MusicClubs}=await import('../js/clubs/world.js');
const {hallGuests,queuePlan}=await import('../js/clubs/guests.js');
const {GrassAccess}=await import('../js/grass-access.js');
const {stageSpots}=await import('../js/clubs/beams.js');

const spec={label:'Zkušební sál',x:4201,z:-351,angle:.63,width:11,length:26,bpm:111,
  palette:{left:[.1,.2,.3],right:[.8,.4,.1],beams:[0x21cfc3,0xfea004,0x732ea0]},
  footprint:{name:'Hala',x:4196.5,z:-350.9}};
const hall=createClub(spec);

function setup(t,venues) {
  const {window,document}=globalThis;
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{createElement:document.createElement});
  t.after(()=>Object.assign(globalThis,{window,document}));
  const world={terrain:{ready:()=>true},heightAt:()=>215};
  world.clubs=new MusicClubs(new Scene(),world,venues);
  return world;
}

test('adding a hall selects one building, keeps its namesake and rejects an unusable plan',()=>{
  assert.ok(!CLUBS.includes(hall));
  assert.equal(hall.width*2,spec.width);
  const index=hallIndex([hall]);
  const home={n:'Hala',o:[[4196.51,-350.92]]};
  const other={n:'Hala',o:[[4197,-350.92]]};
  const shop={...other,n:'Obchod',o:home.o};
  for(const f of [home,other,shop])clubFootprint(f,index);
  assert.ok(home.sealed && home.musicHall);
  for(const f of [other,shop])assert.ok(!f.sealed&&!f.musicHall);
  for(const invalid of [{width:7},{length:20},{angle:NaN},{bpm:0},{label:' '}])
    assert.throws(()=>createClub({...spec,...invalid}),RangeError);
  for(const invalid of [{palette:{beams:[]}}, {footprint:{name:'Hala'}}])
    assert.throws(()=>createClub({...spec,...invalid}),TypeError);
});

test('club crowds adapt to the floor, leave a centre aisle and keep partners together',()=>{
  for(const p of [BAR,DOG,hall,createClub({...spec,width:18,length:40})]) {
    const plan=layout(p),roster=hallGuests(p,plan);
    assert.deepEqual(roster,hallGuests(p,layout(p)));
    const dancers=roster.filter(a=>a.role==='dance');
    assert.ok(dancers.length>=20&&dancers.length<=84);
    assert.equal(new Set(dancers.map(a=>a.style)).size,7);
    assert.equal(new Set(dancers.map(a=>a.rate)).size,3);
    assert.ok(dancers.some(a=>a.pair));
    for(const [i,a] of dancers.entries()) {
      assert.ok(Math.abs(a.u)>=.67);
      assert.ok(!push(plan.blocks,{...a},.57,0,1.8));
      for(const b of dancers.slice(i+1))assert.ok(Math.hypot(a.u-b.u,a.v-b.v)>=.77);
      if(!a.pair)continue;
      const pair=dancers.filter(b=>b.pair===a.pair);
      assert.equal(pair.length,2);
      const [l,r]=pair;
      assert.equal(l.sync,r.sync);
      assert.equal(l.rate,r.rate);
      assert.notEqual(l.style,r.style);
      assert.equal(l.lead,-r.lead);
    }
    const apron=approachLength(p);
    for(const g of queuePlan(p,plan,.45,apron).guests) {
      assert.ok(Math.abs(g.u)>.9&&g.v<0&&g.v>=-apron);
      assert.equal(g.y,p.drop+.45*g.v/apron);
    }
  }
});

test('grass stays off the stairs and rotated approaches, including future venues',t=>{
  const world=setup(t,[BAR,DOG,hall]);
  const access=new GrassAccess();
  for(const p of [BAR,DOG,hall,DUPLEX]) {
    const u=p===DUPLEX?DOOR:0;
    const covered=(du,v)=>{
      const {x,z}=p.at(u+du,v);
      return access.contains(x,z,{distance:Infinity});
    };
    assert.ok(access.update(world,p.x,p.z));
    assert.ok(!access.update(world,p.x,p.z));
    assert.ok(covered(0,p===DUPLEX?-2.4:-approachLength(p)));
    assert.ok(covered(1.34,-.1));
    if(p===BAR)assert.ok(covered(-1.25,STAIR.end));
    assert.ok(!covered(2,-.6));
  }
  assert.ok(access.update(world,0,0));
  assert.equal(access.grid.size,0);
});

test('a fourth hall gets lights, guests, E actions and cleanup without venue-specific hooks',t=>{
  const other=createClub({...spec,label:'Vedlejší sál',...hall.at(12,16),footprint:null});
  const {clubs}=setup(t,[hall,other]);
  const player={grounded:true,speed:0};
  function go(u,v) {
    player.pos=hall.at(u,v);
    clubs.update(player.pos.x,player.pos.z);
    assert.equal(clubs.near.p,hall);
    player.y=clubs.near.base;
  }
  const frame=()=>clubs.animate(.033,player,{x:hall.s,z:hall.c},false,{});
  go(0,-2);
  const s=clubs.near;
  frame();
  assert.ok(s.queue.people.length>0);
  go(0,16);
  for(let n=0;n<36;n++)frame();
  assert.equal(s.guests.people.length,s.plan.guests.length);
  assert.match(clubs.hint(player),/E  tančit/);
  assert.ok(clubs.use(player)&&clubs.dancing);
  assert.ok(clubs.danceView(player,hall.angle)>1);
  assert.ok(clubs.use(player)&&!clubs.dancing);
  clubs.use(player);
  player.speed=1;
  frame();
  assert.ok(!clubs.dancing);
  const a=s.guests.people.find(g=>g.role==='dance');
  assert.notEqual(a.mat,a.source);
  const shader={uniforms:{},fragmentShader:'#include <opaque_fragment>'};
  a.mat.onBeforeCompile(shader);
  const {dxSource,dxPeople,lampTint}=shader.uniforms;
  assert.equal(dxSource,stageSpots(s.room).dxSource);
  assert.equal(dxSource.value.length,6);
  assert.ok(dxPeople.value.image.data.some(x=>x>0));
  assert.deepEqual(lampTint.value.map(c=>c.getHex()),spec.palette.beams);
  const bar=s.plan.bars[0];
  go(bar.u-1,bar.v);
  assert.match(clubs.hint(player),/E  dát si džus/);
  assert.ok(clubs.use(player));
  frame();
  assert.ok(s.served>0&&s.served<3);
  assert.ok(clubs.use(player)&&s.served<3);
  clubs.update(0,0);
  assert.ok(!s.guests&&!s.queue&&!s.room.visible&&!clubs.near);
  assert.ok(!dxPeople.value.image.data.some(x=>x>0));
});

test('a neighbour near the Prague club cannot capture its door or upper floors',t=>{
  const adjacent=createClub({...spec,...DUPLEX.at(DOOR-10,0),angle:DUPLEX.angle,footprint:null});
  const {clubs}=setup(t,[adjacent]);
  const visit=(p,u,v,level)=>{
    const {x,z}=p.at(u,v);
    clubs.update(x,z,215.13+level);
    assert.equal(clubs.near.p,p);
  };
  visit(DUPLEX,DOOR,-1,0);
  visit(DUPLEX,DOOR,1,0);
  visit(DUPLEX,-17,24,23.8);
  assert.ok(clubs.duplex.floors[0].root.visible);
  visit(adjacent,0,10,0);
  assert.ok(!clubs.duplex.floors[0].root.visible);
});
