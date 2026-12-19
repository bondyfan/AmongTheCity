import { join } from 'node:path';
import assert from 'node:assert/strict';
import { sleep } from './helpers.js';

export async function interiors(pair,out,rejoin) {
  const [a,b]=pair;
  const shots=tag=>Promise.all(pair.map((p,i)=>p.screenshot({path:join(out,tag+i+'.jpg')})));
  const both=(cb,...args)=>Promise.all(pair.map((p,i)=>p.evaluate(cb,[i,...args])));
  const place=async(area,fi=0)=>{
    await both(([i,area,fi])=>window.stand(area,i,fi),area,fi);
    await sleep(850);
  };
  const expectBoth=fn=>Promise.all(pair.map(p=>p.waitForFunction(fn,null,{timeout:13000})));
  const read=async tag=>{
    const values=await both(()=>window.inspectPanel());
    console.log(tag,JSON.stringify(values));
    return values;
  };
  async function setup(p,i) {
    await p.evaluate(async i=>{
      const A=__atc,P=A.player,sim=A.world.interiors;
      const {planToWorld}=await import('/js/interiors.js');
      const {local}=await import('/js/panel-plan.js');
      await A.world.city.ensureTiles(330,-2031);
      Object.assign(P.pos,{x:330+i,z:-2031});
      P.y=A.world.surfaceY(330,-2031).y;P.vy=0;P.grounded=true;
      const model=()=>{
        const loaded=[...sim.models.values()].find(m=>m.house?.key==='331.42/-2048.35/7')?.house;
        if (loaded) return loaded;
        const dist=f=>Math.hypot(f.o[0][0]-292,f.o[0][1]+2047);
        const nearby=A.world.city.buildings.filter(f=>f.o?.length).sort((a,b)=>dist(a)-dist(b));
        for (const f of nearby.slice(0,8)) {
          const h=sim._model(f)?.house;
          if(h?.key==='331.42/-2048.35/7')return h;
        }
      };
      window.findBlock=model;
      window.stand=(area,i,fi)=>{
        const h=model(),floor=h.p.floors[fi],core=h.p.core;
        let u=core.liftU,v=h.p.block.front,du=(i?1:-1)*.34,dv=-1;
        if (area==='cab') dv=1;
        else if(area!=='landing') {
          const d=floor.doors.find(d=>d.role===area && (area!=='flat'||(d.num+h.p.block.seed)%4!==3));
          u=d.u;v=d.v;dv=-d.side*.97;
        }
        const q=planToWorld(h.p.fr,u+du,v+dv,{}),t=planToWorld(h.p.fr,u,v,{});
        Object.assign(P.pos,q);
        P.y=floor.y;P.vy=0;P.grounded=true;P.speed=0;
        const yaw=Math.atan2(q.x-t.x,q.z-t.z),old=A.input.takeDrag;
        A.input.takeDrag=function(){A.input.takeDrag=old;return{x:(A.cam().camYaw-yaw)/.004,y:(.17-A.cam().camPitch)/.004}};
      };
      window.inspectPanel=()=>{
        const h=model(),c=h.cabs.get(h.p.core),q=local(h.p.fr,P.pos.x,P.pos.z);
        const round=v=>Math.round(v*100)/100;
        const d=h.near(P)?.d,peer=[...A.net.remotes.values()][0];
        const qd=d && planToWorld(h.p.fr,d.u,d.v,{});
        const entry=h.p.floors[0].doors.find(d=>d.role==='entry');
        const blocked=d && h.occupied(qd.x,h.floor.y+1,qd.z,.09);
        return {visit:sim.visit.house===h,fi:h.fi,y:round(P.y),cab:round(c.y),gate:round(c.gate),
          at:c.at,to:c.to,selected:c.selected,rider:c.rider,pos:[round(q.u-h.p.core.liftU),round(q.v-h.p.block.front)],
          peerY:round(peer?.cit?.group.position.y),peerLift:peer?.state?.lift,blocked,
          knocks:d&&h.read(d).knocks,reply:h.response?.d.id,entry:h.opening(entry),
          door:d?.id,angle:d&&round(h.opening(d)),hint:h.hint(P)};
      };
    },i);
    await sleep(3700);
    console.log('plan',await p.evaluate(()=>{const h=window.findBlock();return [h?.key,h?.floor.doors.map(d=>d.role),h?.p.block.entrances[0]?.x,h?.p.block.entrances[0]?.z]}));
    await p.waitForFunction(()=>!!window.findBlock(),null,{timeout:25000,polling:400});
    await p.evaluate(i=>window.stand('entry',i,0),i);
    await p.waitForFunction(()=>window.findBlock()===__atc.world.interiors.visit.house && window.findBlock().detail);
  }
  await Promise.all(pair.map(setup));
  await read('entry');
  await a.keyboard.press('e');
  await expectBoth(()=>inspectPanel().angle===1);
  const opened=await read('opened');
  assert.ok(opened.every(v=>v.angle===1 && !v.blocked));
  await shots('entry');
  await b.keyboard.press('e');
  await expectBoth(()=>inspectPanel().angle===0);
  const shut=await read('closed');
  assert.ok(shut.every(v=>v.angle===0 && v.blocked));
  await b.evaluate(()=>{
    const {player:P,world}=__atc;
    Object.assign(P.pos,{x:330,z:-2031});
    P.y=world.surfaceY(330,-2031).y;P.vy=0;P.grounded=true;
  });
  await b.waitForFunction(()=>!inspectPanel().visit);
  await a.keyboard.press('e');
  await expectBoth(()=>inspectPanel().entry===1);
  const inactive=await read('outside');
  assert.equal(inactive[1].entry,1);
  await place('vestibule');
  await read('vestibule');
  await b.keyboard.press('e');
  await expectBoth(()=>inspectPanel().angle===1);
  const vestibule=await read('vestibule-open');
  assert.ok(vestibule.every(v=>v.angle===1 && !v.blocked && v.hint.includes('Zádveří')));
  await shots('vestibule');
  await place('landing');
  await read('landing');
  await b.keyboard.press('e');
  await expectBoth(()=>inspectPanel().gate===1);
  assert.ok((await read('called')).every(v=>!v.blocked));
  await place('cab');
  await read('inside');
  for(let i=0;i<3;i++)await a.keyboard.press('ArrowUp');
  await expectBoth(()=>inspectPanel().selected===3);
  const selected=await read('selected');
  assert.ok(selected.every(v=>v.selected===3));
  await shots('selected');
  await a.keyboard.press('e');
  await sleep(1860);
  const moving=await read('moving');
  assert.ok(moving.every(v=>v.rider && v.to===3 && v.gate===0 && v.peerLift && Math.abs(v.y-v.cab)<.02 && Math.abs(v.peerY-v.cab)<.02));
  assert.ok(Math.abs(moving[0].cab-moving[1].cab)<.65);
  assert.ok(moving[1].pos[0]-moving[0].pos[0]>.4);
  await shots('moving');
  await expectBoth(()=>inspectPanel().at===3 && inspectPanel().gate===1);
  const end=await read('arrived');
  await shots('arrived');
  assert.ok(end.every(v=>v.fi===3 && v.gate===1 && Math.abs(v.y-v.cab)<.05));

  await place('flat',3);
  const flats=await read('flat');
  assert.equal(flats[0].door,flats[1].door);
  await b.keyboard.press('k');
  await expectBoth(()=>!!inspectPanel().reply);
  const knock=await read('knock');
  assert.ok(knock.every(v=>v.reply && v.knocks===1));
  await shots('knock');
  await Promise.all(pair.map(p=>p.waitForFunction(()=>inspectPanel().angle===1,null,{timeout:13000})));
  const reply=await read('reply');
  assert.ok(reply.every(v=>!v.blocked && v.hint.includes('Dobrý den')));
  await shots('reply');
  await a.keyboard.press('e');
  await expectBoth(()=>inspectPanel().angle===0);
  const sounds=await both(()=>window.panning);
  console.log('door audio',JSON.stringify(sounds));
  assert.ok(sounds.every(list=>list.some(([file])=>file==='door_open.mp3') &&
    list.some(([file])=>file==='door_close.mp3')));
  assert.ok((await read('flat-closed')).every(v=>v.blocked && v.angle===0));
  await place('cab',3);
  for(let i=0;i<3;i++)await b.keyboard.press('ArrowDown');
  await expectBoth(()=>inspectPanel().selected===0);
  await b.keyboard.press('e');
  await sleep(1750);
  assert.ok((await read('return')).every(v=>v.to===0 && v.rider));
  await shots('return');
  await b.close();
  await a.waitForFunction(()=>inspectPanel().at===0 && inspectPanel().gate===1 && __atc.net.remotes.size===0);
  console.log('disconnected',await a.evaluate(()=>inspectPanel()));
  pair[1]=await rejoin();
  await setup(pair[1],1);
  await pair[1].waitForFunction(()=>inspectPanel().entry===1 && inspectPanel().gate===1);
  await place('landing');
  assert.ok((await read('rejoined')).every(v=>v.at===0 && v.gate===1 && v.entry===1 && !v.reply));
  await shots('rejoined');
  const played=await pair[1].evaluate(()=>window.played);
  console.log('rejoin door audio',played);
  assert.deepEqual(played,[]);
  await place('flat',3);
  assert.ok((await read('knock-history')).every(v=>v.knocks===1 && !v.reply && v.angle===0 && v.blocked));
}
