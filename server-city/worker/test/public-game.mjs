import { join } from 'node:path';
import assert from 'node:assert/strict';
import { sleep } from './helpers.js';

export async function publicWorld(pair,output) {
  const [a,b]=pair;
  const shots=tag=>Promise.all(pair.map((p,i)=>p.screenshot({path:join(output,tag+i+'.jpg')})));
  const move=(x,z)=>Promise.all(pair.map((p,i)=>p.evaluate(async({x,z})=>{
    const {player:P,world}=__atc;
    await world.city.ensureTiles(x,z);
    P.pos.x=x;P.pos.z=z;P.y=world.surfaceY(x,z).y;
    P.vy=0;P.grounded=true;
  },{x:x+i*1.6,z})));
  await sleep(4000);
  const target=await a.evaluate(()=>{
    const {peds,player}=__atc;
    const c=peds.peds.filter(p=>p.sch && p.state==='walk')
      .sort((a,b)=>Math.hypot(a.x-player.pos.x,a.z-player.pos.z)-Math.hypot(b.x-player.pos.x,b.z-player.pos.z))[0];
    return {key:c.sch.key,gen:c.sch.gen,hp:c.hp};
  });
  await b.waitForFunction(t=>__atc.peds._pool.get(t.key)?.body?.hp===t.hp,target);
  const phrase=await a.evaluate(t=>{
    const p=__atc.peds._pool.get(t.key).body,c=__atc.chatter;
    p._chatAt=0;
    if (c._say(p,'bang')) return c._live.at(-1).id;
  },target);
  if (phrase) {
    await b.waitForFunction(id=>__atc.chatter._live.some(u=>u.id===id),phrase,{timeout:3500});
    console.log('same line',phrase);
  }
  await b.evaluate(t=>{
    const p=__atc.peds;
    p.hurt(p._pool.get(t.key).body,{dmg:13,vx:.3,vz:0});
  },target);
  await sleep(600);
  const hp=await Promise.all(pair.map(p=>p.evaluate(t=>__atc.peds._pool.get(t.key)?.body?.hp,target)));
  console.log('pedestrian',target,hp);
  assert.deepEqual(hp,[target.hp-13,target.hp-13]);
  const bike=await a.evaluate(()=>{
    const {bikes,player}=__atc;
    for(const o of bikes.shown.slice()) {
      player.pos.x=o.x-.45;player.pos.z=o.z;player.y=o.y;
      bikes.use();
      if(bikes.active)return bikes.active.id;
    }
  });
  console.log('mounted',bike);
  assert.ok(bike);
  await b.waitForFunction(id=>__atc.bikes.room.taken.has(id),bike);
  await a.keyboard.down('w');await sleep(1000);await a.keyboard.up('w');
  await a.keyboard.press('e');
  await b.waitForFunction(id=>__atc.bikes.room.parked.has(id),bike);
  const bikes=await Promise.all(pair.map(p=>p.evaluate(id=>{
    const {x,z,rev}=__atc.bikes.room.parked.get(id);
    return [rev,+x.toFixed(3),+z.toFixed(3)];
  },bike)));
  console.log('bike parked',bikes);
  assert.deepEqual(bikes[0],bikes[1]);

  await move(330,-2031);
  await sleep(4500);
  const houses=await Promise.all(pair.map(p=>p.evaluate(()=>{
    const {world}=__atc,sim=world.interiors;
    const f=world.city.buildings.filter(f=>f.o?.length)
      .sort((a,b)=>Math.hypot(a.o[0][0]-292,a.o[0][1]+2047)-Math.hypot(b.o[0][0]-292,b.o[0][1]+2047));
    for (const q of f.slice(0,8)) {
      const h=sim._model(q)?.house;
      if (!h?.cabs.size)continue;
      window.house=h;
      const d=h.floor.doors[0];
      return [h.key,d.id,[...h.cabs.values()][0].id];
    }
  })));
  console.log('panel',houses);
  assert.ok(houses[0]);assert.deepEqual(...houses);
  await a.evaluate(()=>house.toggle(house.floor.doors[0]));
  await b.waitForFunction(()=>house.read(house.floor.doors[0]).open);
  await b.evaluate(()=>{
    house.toggle(house.floor.doors[0]);
    const cab=[...house.cabs.values()][0];
    cab.to=2;
    house.ledger.lift(house,cab);
  });
  await a.waitForFunction(()=>!house.read(house.floor.doors[0]).open && [...house.cabs.values()][0].to===2);
  console.log('door opened and closed, lift destination 2');

  await move(870,-986);
  await sleep(4000);
  await a.evaluate(()=>{__atc.waterPlay.trafficIn=0;});
  await a.waitForFunction(()=>__atc.waterPlay.boats.some(b=>b.ai));
  await b.waitForFunction(()=>__atc.waterPlay.boats.some(b=>b.ai));
  const fleet=()=>Promise.all(pair.map(p=>p.evaluate(()=>__atc.waterPlay.boats
    .map(b=>[b.bid,b.x,b.z,b.ai||0]).sort((a,b)=>a[0].localeCompare(b[0])))));
  const boats=await fleet();
  console.log('water',JSON.stringify(boats));
  assert.deepEqual(boats[0].map(r=>r[0]),boats[1].map(r=>r[0]));
  for(let i=0;i<boats[0].length;i++) {
    const [,x,z]=boats[0][i], [,u,v]=boats[1][i];
    assert.ok(Math.hypot(x-u,z-v)<2);
  }
  const boat=boats[0].find(r=>!r[3]);
  assert.ok(boat);
  await Promise.all(pair.map((p,i)=>p.evaluate(({boat,i})=>{
    const {player:P,waterPlay:g,input,cam}=__atc;
    const b=g.boats.find(o=>o.bid===boat[0]);
    P.pos.x=b.x+(i?-3:1.6);P.pos.z=b.z+(i?3:1);P.y=b.y;
    P.vy=0;P.grounded=false;
    const h=Math.atan2(P.pos.x-b.x,P.pos.z-b.z),old=input.takeDrag;
    input.takeDrag=function(){input.takeDrag=old;return{x:(cam().camYaw-h)/.004,y:(.46-cam().camPitch)/.004}};
    if(!i)g.use();
  },{boat,i})));
  await b.waitForFunction(id=>__atc.waterPlay.room.riders.has(id) && !__atc.waterPlay.boats.some(b=>b.bid===id),boat[0]);
  await sleep(850);
  await b.waitForFunction(()=>[...__atc.net.remotes.values()][0].waterPose?.hull?.parent);
  await shots('ride');
  await a.keyboard.press('e');
  await b.waitForFunction(id=>__atc.waterPlay.boats.some(b=>b.bid===id),boat[0]);
  const parked=await fleet();
  console.log('moored',JSON.stringify(parked));
  for (const group of parked)assert.equal(group.filter(b=>b[0]===boat[0]).length,1);
  await shots('moor');
}
