import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sleep } from './helpers.js';

export async function pvp(pair,out,rejoin) {
  const [a,b]=pair;
  const shots=tag=>Promise.all(pair.map((p,i)=>p.screenshot({path:join(out,tag+i+'.jpg')})));
  const health=p=>p.evaluate(()=>{
    const v=__atc.vitals;
    return [v.hp(),v.armour(),v.down(),window.downs];
  });
  const locate=await a.evaluate(async()=>{
    const A=__atc,P=A.player,F=A.footCombat;
    const {trace}=await import('/js/foot-trace.js');
    const cars=F.cars();
    // Look for an unobstructed line, including room for both cameras.
    for(let i=0;i<32;i++) {
      const t=i*.79, x=Math.sin(t),z=Math.cos(t);
      const at=d=>({x:P.pos.x+x*d,y:P.y,z:P.pos.z+z*d});
      const start=at(-3);
      if ([...Array(15)].some((_,j)=>{
        const q=at(j-3);
        return Math.abs(A.world.surfaceY(q.x,q.z).y-q.y)>.2;
      })) continue;
      if ([.3,1,1.55].every(dy=>!trace(A.world,{...start,y:start.y+dy},{x,y:0,z},15,cars,A.combat.targets)))
        return [at(0),at(8)];
    }
  });
  assert.ok(locate);
  console.log('firing line',locate);
  await Promise.all(pair.map((p,i)=>p.evaluate(q=>{
    const A=__atc,P=A.player,F=A.footCombat;
    P.pos.x=q.x;P.pos.z=q.z;P.y=q.y;P.vy=0;
    window.downs=0;
    A.vitals.onDown(()=>window.downs++);
    window.sent=[];
    const send=F.emit;
    F.emit=e=>{
      if (window.otherMap) e.rg='mahe';
      window.sent.push(e);
      send(e);
    };
    window.notes=[];
    window.receipts=[];
    const receive=F.pvp.receive.bind(F.pvp);
    F.pvp.receive=(e,p)=>{
      const {time,sample,id}=e.pvp;
      const age=Math.round(F.pvp.clock()-time);
      const state=A.net.remotes.get(e.from)?.state;
      const ok=receive(e,p);
      window.receipts.push({id,ok,age,pose:time-sample,shooter:time-state?.pvp});
      return ok;
    };
    const feedback=F.hud.feedback.bind(F.hud);
    F.hud.feedback=(...args)=>{window.notes.push(args[0]);feedback(...args)};
  },locate[i])));
  await sleep(1100);
  await Promise.all(pair.map(async(p,i)=>{
    await p.keyboard.press(i?'3':'2');
    await p.waitForFunction(()=>__atc.footCombat.armed && !__atc.footCombat.arms.draw &&
      [...__atc.net.remotes.values()][0]?.state.pvp);
  }));
  async function fire(p,zone) {
    await p.waitForFunction(()=>__atc.footCombat.arms.bloom<.01);
    const before=await p.evaluate(zone=>{
      const A=__atc,P=A.player,F=A.footCombat,r=[...A.net.remotes.values()][0];
      const head=zone==='head'||zone==='glass';
      const j=r.cit.joints(),q=head?j.head.clone():j.chest.clone();
      if (head) q.y+=.045;
      if (zone==='miss') q.y+=1.2;
      const x=P.pos.x-q.x,z=P.pos.z-q.z,side=.54;
      const yaw=Math.atan2(x,z)+Math.asin(side/Math.hypot(x,z));
      F.pitch=Math.atan2(q.y-P.y-P._cit.headTop*.8-.23,Math.sqrt(x*x+z*z-side*side));
      const drag=A.input.takeDrag;
      A.input.takeDrag=function() {
        A.input.takeDrag=drag;
        return {x:(A.cam().camYaw-yaw)/(A.input.locked?.0026:.004),y:0};
      };
      return {shots:F.stats.shots,ammo:F.arms.ammo.rounds,notes:window.notes.length,foreign:window.otherMap};
    },zone);
    await sleep(300);
    await p.mouse.click(524,340);
    await p.waitForFunction(n=>__atc.footCombat.stats.shots>n,before.shots);
    if (['body','head'].includes(zone) && !before.foreign) {
      try {
        await p.waitForFunction(n=>window.notes.length>n,before.notes,{timeout:3500});
      } catch (e) {
        console.log('missing reply',await (p===a?b:a).evaluate(()=>window.receipts));
        throw e;
      }
    } else await sleep(500);
    const result=await p.evaluate(()=>{
      const f=__atc.footCombat;
      return {ammo:f.arms.ammo.rounds,last:f.stats.last,peer:window.sent.at(-1)?.pvp?.zone,note:window.notes.at(-1)};
    });
    console.log(zone,result,await health(a),await health(b));
    assert.equal(result.ammo,before.ammo-1);
    if (zone==='glass') assert.equal(result.last?.material,'glass');
    assert.equal(result.peer,['miss','glass'].includes(zone)?undefined:zone);
  }
  await fire(a,'miss');
  assert.deepEqual(await health(b),[100,0,false,0]);
  // Keep the correct geometry and target, but send from another region.
  await a.evaluate(()=>window.otherMap=true);
  await fire(a,'body');
  await a.evaluate(()=>window.otherMap=false);
  assert.deepEqual(await health(b),[100,0,false,0]);
  await b.evaluate(()=>__atc.vitals.addArmour(10));
  await fire(a,'body');
  assert.deepEqual(await health(b),[76,0,false,0]);
  await a.evaluate(()=>__atc.net.net.sendEvent(window.sent.at(-1)));
  await sleep(400);
  assert.deepEqual(await health(b),[76,0,false,0]);
  assert.equal(await a.evaluate(()=>window.notes.filter(n=>n==='Zásah').length),1);
  await fire(b,'body');
  assert.deepEqual(await health(a),[75,0,false,0]);
  await shots('wounded');
  // Place the second player in a real Octavia. The first client traces
  // the streamed proxy, and the second checks its own car before damage.
  await b.evaluate(([o,t])=>{
    const A=__atc,h=Math.atan2(o.z-t.z,t.x-o.x);
    const car=A.vehicles.add('octavia',o.x+5*Math.cos(h),o.z-5*Math.sin(h),h,0x325689);
    car.cid='u:pvp-glass';
    A.player.setInCar(car);
    A.game.car=car;
  },locate);
  await a.waitForFunction(()=>__atc.ghosts.proxies().some(c=>c.cid==='u:pvp-glass'));
  await sleep(900);
  for (let i=1;i<=3;i++) {
    await fire(a,'glass');
    const counts=await Promise.all(pair.map(p=>p.evaluate(()=>{
      const c=__atc.game.car??__atc.ghosts.proxies()[0];
      return Object.values(c.panes??{}).map(p=>p.hits.length);
    })));
    assert.deepEqual(counts,[[i],[i]]);
    assert.deepEqual(await health(b),[76,0,false,0]);
    if (i===2) await shots('glass');
  }
  await fire(a,'head');
  assert.deepEqual(await health(b),[0,0,true,1]);
  assert.equal(await a.evaluate(()=>window.notes.at(-1)),'Sražen');
  await a.waitForFunction(()=>[...__atc.net.remotes.values()][0].down);
  await shots('down');
  await b.keyboard.press('h');
  await b.waitForFunction(()=>!__atc.vitals.down());
  await a.evaluate(()=>__atc.net.net.sendEvent(window.sent.at(-1)));
  await sleep(600);
  assert.deepEqual(await health(b),[100,0,false,1]);
  // Return both players to the clear stretch in front of the car.
  await Promise.all(pair.map((p,i)=>p.evaluate(({line:[o,t],d})=>{
    const P=__atc.player;
    P.pos.x=o.x+(t.x-o.x)*d/8;P.pos.z=o.z+(t.z-o.z)*d/8;
    P.y=o.y;P.vy=0;P.grounded=true;
  },{line:locate,d:i?1.4:-2})));
  await sleep(1400);
  await b.keyboard.press('3');
  await b.waitForFunction(()=>__atc.footCombat.arms.slot===2 && !__atc.footCombat.arms.draw);
  for (const hp of [50,25,0]) {
    await fire(b,'body');
    assert.deepEqual(await health(a),[hp,0,!hp,Number(!hp)]);
  }
  assert.equal(await b.evaluate(()=>window.notes.at(-1)),'Sražen');
  await b.waitForFunction(()=>[...__atc.net.remotes.values()][0].down);
  for (const p of pair) console.log('shot receipts',await p.evaluate(()=>window.receipts));
  await shots('reverse');
  await b.close();
  await a.waitForFunction(()=>__atc.net.remotes.size===0);
  const c=await rejoin('realistic');
  await sleep(650);
  assert.deepEqual(await Promise.all([a,c].map(p=>p.evaluate(()=>__atc.net.remotes.size))),[0,0]);
  await c.evaluate(()=>{
    const ws=__atc.net.net, handler=ws._handlers.event;
    window.received=0;
    ws.onEvent(ev=>{if(ev?.type==='shot') window.received++;handler(ev)});
  });
  await a.evaluate(()=>__atc.net.net.sendEvent(window.sent.at(-1)));
  await sleep(450);
  assert.deepEqual(await c.evaluate(()=>[window.received,__atc.vitals.hp()]),[0,100]);
  await c.close();
  console.log('pvp ok: miss, armour, duplicate, return shot, car glass, headshot, revive, one down each, separate regions and worlds');
}
