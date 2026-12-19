import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { diffCars } from '../../../js/coopdiff.js';
import { sleep } from './helpers.js';

export async function verifyRing(pair, output) {
  const [a,b]=pair;
  if (process.env.MP_DENSE) {
    // Match the high preset in both disposable test contexts only.
    await Promise.all(pair.map(p=>p.evaluate(async()=>{
      (await import('/js/settings.js')).getSettings().traffic=240;
    })));
  }
  const rings=await a.evaluate(()=>{
    const {world,player}=__atc;
    return world.city.roads.filter(r=>r._isl).map(r=>{
      const [x,z,radius]=r._isl;
      return {x,z,radius,d:Math.round(Math.hypot(x-player.pos.x,z-player.pos.z))};
    }).sort((a,b)=>a.d-b.d).slice(0,12);
  });
  console.log('islands',JSON.stringify(rings));
  const ring=rings[Number(process.env.MP_ISLAND)]??rings.find(r=>r.radius>7)??rings[0];
  assert.ok(ring);
  const bytes=[];
  const onFrame=({payload})=>{if(payload.includes('"street"'))bytes.push(Buffer.byteLength(payload));};
  // Measure on the game socket, excluding Vite and image requests.
  const session=await b.context().newCDPSession(b);
  await session.send('Network.enable');
  session.on('Network.webSocketFrameReceived',e=>onFrame({payload:e.response.payloadData}));
  async function move(p,i,far=0) {
    await p.evaluate(async({ring,i,far})=>{
      const {world,player,input,cam}=__atc;
      const x=ring.x+i*2+far,z=ring.z+ring.radius+12;
      await world.city.ensureTiles(x,z);
      player.pos.x=x;player.pos.z=z;player.y=world.surfaceY(x,z).y;
      player.vy=0;player.grounded=true;
      const old=input.takeDrag;
      input.takeDrag=function(){input.takeDrag=old;return{x:cam().camYaw/.004,y:(.15-cam().camPitch)/.004}};
    },{ring,i,far});
  }
  await Promise.all(pair.map((p,i)=>move(p,i)));
  await sleep(6000);
  async function measure(tag) {
    await b.waitForFunction(()=>__atc.traffic.street.frame);
    const first=Number(process.env.MP_RING_SECONDS);
    const T=Math.max(await a.evaluate(()=>__atc.traffic.now()+1),first ? first+(tag==='ring'?0:14.9) : 0);
    const both=await Promise.all(pair.map(p=>p.evaluate(async({T,x,z})=>{
      const sys=__atc.traffic, shots=[], duplicates=[], close=new Set();
      let frames=0;
      while(shots.length<20) {
        await new Promise(requestAnimationFrame);
        const t=sys.now();
        if(t<T)continue;
        frames++;
        const cars=[];
        for (const c of sys.cars) {
          const s=c.ai,key=s.key.replace(/#g-?\d+$/,'')+'#g'+s.gen;
          if(Math.hypot(c.x-x,c.z-z)>130)continue;
          for(const d of cars) {
            if(d.key===key)duplicates.push(key);
            if(Math.hypot(c.x-d.x,c.z-d.z)<2 && Math.abs(c.y-d.y)<2)
              close.add([d.key,key,d.kind,c.kind].join(' '));
          }
          cars.push({key,kind:c.kind,color:c.color,x:c.x,y:c.y,z:c.z,h:c.heading});
        }
        if(t>=T+shots.length*.35)shots.push({t,cars,age:sys.street.frame ? t-sys.street.frame.time : null});
      }
      return {shots,frames,duplicates,close:[...close]};
    },{T,...ring})));
    const totals={pairs:0,matched:0,missing:0,max:0};
    for (let i=0;i<20;i++) {
      const d=diffCars(both[0].shots[i].cars,both[1].shots[i].cars,2);
      totals.pairs+=d.pairs.length;
      totals.matched+=d.sameLook;
      totals.missing+=d.onlyA.length+d.onlyB.length;
      totals.max=Math.max(totals.max,...d.pairs.map(o=>o.d));
    }
    writeFileSync(join(output,tag+'.json'),JSON.stringify(both));
    console.log(tag,totals,both.map(({frames,duplicates,close})=>({frames,duplicates:duplicates.length,close})));
    const focus=await a.evaluate(()=>{
      const {traffic,player:{pos:p}}=__atc;
      const d=c=>Math.hypot(c.x-p.x,c.z-p.z);
      const c=[...traffic.cars].sort((a,b)=>d(a)-d(b))[0];
      return c && {x:c.x,z:c.z,kind:c.kind,d:d(c),maxCars:traffic.maxCars};
    });
    console.log('focus',focus);
    if(focus) await Promise.all(pair.map(p=>p.evaluate(({x,z})=>{
      const {input,player,cam}=__atc;
      const old=input.takeDrag,h=Math.atan2(player.pos.x-x,player.pos.z-z);
      input.takeDrag=function(){input.takeDrag=old;return{x:(cam().camYaw-h)/.004,y:(.105-cam().camPitch)/.004}};
    },focus)));
    await sleep(280);
    await Promise.all(pair.map((p,i)=>p.screenshot({path:join(output,tag+i+'.jpg')})));
    for(const obs of both)assert.deepEqual(obs.duplicates,[]);
    return totals;
  }
  const before=await measure('ring');
  await move(b,1,510);
  await b.waitForFunction(()=>!__atc.traffic.street.source);
  await sleep(2500);
  await move(b,1);
  await sleep(4000);
  const after=await measure('return');
  console.log('street frames',bytes.length,'mean',Math.round(bytes.reduce((a,b)=>a+b,0)/bytes.length),'peak',Math.max(...bytes));
  for (const t of [before,after]) {
    assert.ok(t.pairs>0);
    assert.ok(t.matched/(t.pairs+t.missing)>.95);
  }
}
