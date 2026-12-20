import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sleep } from './helpers.js';

export async function aid(pair,out,rejoin) {
  const [a,b]=pair;
  const shots=tag=>Promise.all(pair.map((p,i)=>p.screenshot({path:join(out,tag+i+'.jpg')})));
  const fall=async()=>a.evaluate(()=>{
    const {vitals,roomAid,player}=__atc;
    vitals.damage(400,'zranění');
    return {...player.pos,y:player.y,id:roomAid.mine?.id};
  });
  const stat=p=>p.evaluate(()=>{
    const {player,net,roomAid,vitals,ambulance,wallet}=__atc;
    const r=[...net.remotes.values()][0], box=document.querySelector('#room-aid');
    return {hp:vitals.hp(),money:wallet.money(),x:player.pos.x,z:player.pos.z,revives:window.revives,
      down:vitals.down(),id:roomAid.mine?.id,peer:r?.state?.aid?.id,lying:r?.down,by:roomAid.mine?.by,
      text:box.hidden?'':box.innerText,units:ambulance.responses.size};
  });
  const peerDown=async(p,id)=>p.waitForFunction(id=>{
    const r=[...__atc.net.remotes.values()][0];
    return r?.down && r?.state.aid?.id===id;
  },id,{timeout:10000});
  const first=await a.evaluate(async()=>{
    const {approach}=await import("/js/rescue-route.js");
    const A=__atc,P=A.player;
    // Leave time for a cold third page to log back in. The shared clock
    // and both game simulations run at normal speed.
    A.roomAid.random=()=>.86;
    window.revives=0;
    A.vitals.onRevive(()=>window.revives++);
    // Find an open patch where a real passer-by will not call before Pavel.
    for(let d=0;d<120;d+=4) for(let j=0;j<20;j++) {
      const x=P.pos.x+d*Math.cos(.32*j),z=P.pos.z+d*Math.sin(.32*j);
      if (A.peds.peds.some(q=>Math.hypot(q.x-x,q.z-z)<22)) continue;
      const pos={x,z};
      if (A.world.collide(pos,3) || A.world.buildingHitAt(x,A.world.surfaceY(x,z).y+1,z)) continue;
      if ([...A.parked,...A.traffic.cars].some(c=>Math.hypot(c.x-x,c.z-z)<5)) continue;
      const route=approach(A.traffic,{x,z});
      if (!route || route.walk<4 || route.walk>10) continue;
      P.pos.x=x; P.pos.z=z; P.y=A.world.surfaceY(x,z).y;
      P.grounded=true; P.vy=P.speed=0;
      return {x,z};
    }
  });
  assert.ok(first);
  const position=async(p,d,q)=>p.evaluate(({q,d})=>{
    const P=__atc.player;
    P.pos.x=q.x+d; P.pos.z=q.z; P.y=q.y; P.vy=P.speed=0;
    P.grounded=true;
    const old=__atc.input.takeDrag;
    __atc.input.takeDrag=function() {
      __atc.input.takeDrag=old;
      return {x:(__atc.cam().camYaw-Math.PI/2)/.004,y:(.34-__atc.cam().camPitch)/.004};
    };
  },{q,d});
  const q=await fall();
  console.log('patient',q,await stat(a));
  assert.ok(q.id);
  await position(b,4,q);
  await peerDown(b,q.id);
  await a.keyboard.down('w');
  await sleep(4200);
  await a.keyboard.up('w');
  const held=await stat(a);
  console.log('waiting',held,await stat(b));
  assert.ok(held.down && Math.hypot(held.x-q.x,held.z-q.z)<.01);
  await shots('waiting');
  // Simultaneous key and placement in one browser task so ground slopes,
  // collision correction and queued animation frames cannot round the range.
  const call=d=>b.evaluate(({q,d})=>{
    const P=__atc.player;
    P.pos.x=q.x+d; P.pos.z=q.z; P.y=q.y;
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyH'}));
    window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyH'}));
  },{q,d});
  await call(10.001);
  await sleep(350);
  assert.equal((await stat(a)).by,undefined);
  await call(10);
  await a.waitForFunction(()=>__atc.roomAid.mine?.eta,null,{timeout:5000});
  const callInfo=await a.evaluate(()=>__atc.roomAid.mine);
  const {by,eta,called}=callInfo;
  assert.equal(by,'Pavel');
  assert.ok(eta-called>=30000 && eta-called<=70000);
  console.log('manual request at 10 m',by,eta-called,'ms',callInfo.line.length/3,'route points');
  await b.keyboard.press('h');
  await b.close();
  await a.waitForFunction(()=>!__atc.net.remotes.size);
  assert.deepEqual(await a.evaluate(()=>__atc.roomAid.mine),callInfo);
  const c=pair[1]=await rejoin();
  await position(c,4,q);
  await peerDown(c,q.id);
  assert.deepEqual(await c.evaluate(()=>[...__atc.net.remotes.values()][0].state.aid),callInfo);
  await shots('called');
  const units=()=>Promise.all(pair.map(p=>p.evaluate(()=>{
    const a=__atc.ambulance.responses, u=[...a][0];
    return {count:a.size,now:__atc.roomAid.clock(),x:u?.x,z:u?.z,speed:u?.speed,
      visible:u?.car.mesh.visible && !!u.car.mesh.parent,siren:u?.car.siren,
      crew:u?.crew?.actors.filter(i=>i.body.group.visible).length,phase:u?.crew?.phase};
  })));
  await Promise.all(pair.map(p=>p.waitForFunction(()=>[...__atc.ambulance.responses][0]?.speed>1,null,{timeout:75000})));
  const driving=await units();
  console.log('approach',driving);
  for(const u of driving) assert.ok(u.count===1 && u.visible && u.siren);
  // Look back towards the kerb, so the patient can see the cab doors open.
  await a.evaluate(line=>{
    const yaw=Math.atan2(-line.at(-3),-line.at(-1))+.36, input=__atc.input;
    const old=input.takeDrag;
    input.takeDrag=function() {
      input.takeDrag=old;
      return {x:(__atc.cam().camYaw-yaw)/.004,y:(.24-__atc.cam().camPitch)/.004};
    };
  },callInfo.line);
  await Promise.all(pair.map(p=>p.waitForFunction(()=>[...__atc.ambulance.responses][0]?.crew,null,{timeout:24000})));
  const arrived=await units();
  console.log('arrival',arrived,'observed ms',arrived.map(u=>u.now-called));
  for (const u of arrived) assert.ok(u.now>=eta && u.now-eta<2000 && u.speed===0);
  assert.ok(Math.hypot(arrived[0].x-arrived[1].x,arrived[0].z-arrived[1].z)<.1);
  assert.ok(Math.hypot(arrived[0].x-driving[0].x,arrived[0].z-driving[0].z)>5);
  await sleep(1200);
  await shots('arrival');
  await Promise.all(pair.map(p=>p.waitForFunction(()=>[...__atc.ambulance.responses][0]?.crew?.phase==='aid',null,{timeout:60000})));
  await shots('aid');
  for(const u of await units()) assert.equal(u.crew,2);
  await a.waitForFunction(()=>window.revives===1);
  await c.waitForFunction(()=>![...__atc.net.remotes.values()][0].down && !__atc.ambulance.responses.size);
  const healed=await stat(a);
  assert.ok(healed.hp===100 && !healed.down && healed.money===held.money && !healed.units);
  assert.ok(Math.hypot(healed.x-q.x,healed.z-q.z)<.2);
  console.log('revived once at scene',healed);
  const npc=await a.evaluate(()=>{
    const {player:p,peds}=__atc;
    const q=peds.peds.find(i=>i.hp>0 && !i.dead && i.state==='walk' && i.mesh?.visible && i.pose!==2);
    if (!q) return;
    p.pos.x=q.x; p.pos.z=q.z; p.y=q.gy ?? peds.groundAt(q.x,q.z);
    return q.pid;
  });
  assert.ok(npc!=null,'no live passer-by');
  const again=await fall();
  await a.waitForFunction(()=>__atc.roomAid.mine?.by==='Kolemjdoucí',null,{timeout:12000});
  await c.waitForFunction(()=>[...__atc.net.remotes.values()][0]?.state.aid?.by==='Kolemjdoucí');
  console.log('NPC called',npc,await stat(a));
  await shots('npc');
  await a.keyboard.press('h');
  await a.keyboard.press('h');
  await c.waitForFunction(()=>{
    const r=[...__atc.net.remotes.values()][0];
    return r && !r.down && !r.state.aid && Math.hypot(r.state.x-2291,r.state.z-295)<1;
  });
  await c.evaluate(id=>__atc.net.net.sendEvent({type:'callAid',id}),again.id);
  await sleep(700);
  const hospital=await stat(a);
  console.log('hospital after cancellation',hospital);
  assert.equal(hospital.revives,2);
  assert.equal(hospital.hp,100);
  assert.ok(Math.hypot(hospital.x-2291,hospital.z-295)<1);
  assert.equal(hospital.money,held.money);
  assert.ok(!hospital.id && !hospital.units);
  await shots('hospital');
  await fall();
  await a.keyboard.press('h');
  assert.equal((await stat(a)).revives,3);
  console.log('aid ok: wait, boundary, call, rejoin, arrival, crew, local revival, NPC, hospital');
}

// A real page reload exercises storage, the account handshake, the spawn
// point and the paid hospital on the realistic server.
export async function resumePatient(a,b,out) {
  await a.waitForFunction(()=>__atc.net.remotes.size===1);
  const position=await a.evaluate(()=>{
    const {roomAid,vitals,player}=__atc;
    roomAid.random=()=>.96;
    for (let i=0;i<60;i++) {
      const x=player.pos.x+Math.sin(i)*i,z=player.pos.z+Math.cos(i)*i;
      if (__atc.peds.peds.some(p=>Math.hypot(p.x-x,p.z-z)<17) || __atc.world.collide({x,z},3)) continue;
      player.pos.x=x; player.pos.z=z; player.y=__atc.world.surfaceY(x,z).y;
      break;
    }
    vitals.damage(400,'zranění');
    return {...player.pos,y:player.y};
  });
  await b.evaluate(({x,y,z})=>{
    const p=__atc.player;
    p.pos.x=x+2; p.pos.z=z; p.y=y; p.vy=p.speed=0;
  },position);
  await b.waitForFunction(()=>document.querySelector('#room-aid')?.innerText.includes('Zavolat sanitku'));
  await b.keyboard.press('h');
  await a.waitForFunction(()=>__atc.roomAid.mine?.by==='Pavel');
  const request=await a.evaluate(()=>__atc.roomAid.mine);
  await a.reload({waitUntil:'domcontentloaded'});
  await b.waitForFunction(()=>!__atc.net.remotes.size && !__atc.ambulance.responses.size &&
    document.querySelector('#room-aid').hidden);
  await a.locator('.atc-multi').click();
  // The same tab still has its test session after reload.
  await a.locator('.mp-world.realistic').click();
  await a.getByRole('button',{name:'Pardubice',exact:true}).click();
  await a.waitForFunction(()=>window.__atc?.game?.mode==='play' && __atc.roomAid,null,{timeout:100000});
  const resumed=await a.evaluate(()=>{
    const {vitals,player,wallet,roomAid}=__atc;
    window.revives=0;
    vitals.onRevive(()=>window.revives++);
    return {down:vitals.down(),x:player.pos.x,z:player.pos.z,aid:roomAid.mine,money:wallet.money()};
  });
  assert.equal(resumed.down,true);
  assert.deepEqual(resumed.aid,request);
  assert.ok(Math.hypot(resumed.x-position.x,resumed.z-position.z)<.1);
  await b.waitForFunction(id=>[...__atc.net.remotes.values()][0]?.state.aid?.id===id,request.id);
  await a.screenshot({path:join(out,'resumed.jpg')});
  await Promise.all([a,b].map(p=>p.waitForFunction(()=>
    [...__atc.ambulance.responses][0]?.crew?.phase==='aid',null,{timeout:110000})));
  await a.screenshot({path:join(out,'resumed-aid.jpg')});
  await a.waitForFunction(()=>window.revives===1);
  await b.waitForFunction(()=>{
    const r=[...__atc.net.remotes.values()][0];
    return r && !r.state.aid && !r.down && !__atc.ambulance.responses.size;
  });
  const healed=await a.evaluate(()=>{
    const {vitals,player,wallet,roomAid}=__atc;
    return {hp:vitals.hp(),x:player.pos.x,z:player.pos.z,revives:window.revives,
      saved:localStorage.getItem(roomAid.key),money:wallet.money()};
  });
  assert.ok(Math.hypot(healed.x-position.x,healed.z-position.z)<.2);
  assert.ok(healed.hp===100 && healed.revives===1 && healed.saved===null && healed.money===resumed.money);
  console.log('patient rejoin ok: original ETA, one on-site revival, no charge');
  await a.evaluate(()=>__atc.vitals.damage(400,'zranění'));
  await b.waitForFunction(()=>[...__atc.net.remotes.values()][0]?.state.aid);
  await b.keyboard.press('h');
  await a.waitForFunction(()=>__atc.roomAid.mine?.eta);
  await a.keyboard.press('h');
  await a.keyboard.press('h');
  await b.waitForFunction(()=>![...__atc.net.remotes.values()][0]?.state.aid);
  const result=await a.evaluate(()=>{
    const {vitals,player,wallet,roomAid}=__atc;
    return {hp:vitals.hp(),x:player.pos.x,z:player.pos.z,revives:window.revives,
      saved:localStorage.getItem(roomAid.key),money:wallet.money()};
  });
  assert.deepEqual(result,{hp:100,x:2291,z:295,revives:2,saved:null,money:resumed.money-300});
  console.log('second fall: double H, one hospital revival and one 300 Kč hospital fee');
}
