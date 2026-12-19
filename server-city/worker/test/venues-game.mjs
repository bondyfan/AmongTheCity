import { join } from 'node:path';
import assert from 'node:assert/strict';
import { sleep } from './helpers.js';

export async function venues(pair,out) {
  const [a,b]=pair;
  const shots=tag=>Promise.all(pair.map((p,i)=>p.screenshot({path:join(out,tag+i+'.jpg')})));
  const both=(cb,...args)=>Promise.all(pair.map((p,i)=>p.evaluate(cb,[i,...args])));
  const read=async tag=>{
    const values=await both(()=>inspectVenue());
    console.log(tag,JSON.stringify(values));
    return values;
  };
  await both(async()=>{
    const A=__atc,P=A.player,W=A.world,S=W.stores;
    const {toWorld,DOORS}=await import('/js/airport-plan.js');
    window.positionAt=async(x,z,floor,focus)=>{
      await W.city.ensureTiles(x,z);
      Object.assign(P.pos,{x,z});
      P.y=floor??W.surfaceY(x,z).y;
      P.vy=P.speed=0;
      P.grounded=true;
      if (!focus) return;
      const yaw=Math.atan2(x-focus.x,z-focus.z),old=A.input.takeDrag;
      A.input.takeDrag=function(){A.input.takeDrag=old;return{x:(A.cam().camYaw-yaw)/.004,y:(.21-A.cam().camPitch)/.004}};
    };
    const front=DOORS.find(d=>d.id==='main-w');
    window.atAirport=async steps=>{
      const q=toWorld(front.u,front.v-steps);
      await positionAt(q.x,q.z,null,toWorld(front.u,front.v));
    };
    window.findStore=id=>S.list.find(r=>r.chain.id===id && r.full);
    const {actors,actorSource}=await import('/js/npc-impact.js');
    window.venuePeople=()=>[...actors(W.scene)??[]].filter(p=>p.roomId);
    window.testImpact=(id,dmg)=>actorSource(W).hurt(venuePeople().find(p=>p.roomId===id),{dmg,vx:0,vy:0,vz:0});
    window.inspectVenue=()=>{
      const remote=[...A.net.remotes.values()][0],h=S.here,shop=h?.full.shop;
      const terminal=W.airport.terminal,door=terminal?.doors.find(d=>d.id===front.id);
      return {id:h?.chain.id,hint:S.hint(),own:S.carry?.kind,prop:remote.prop?.kind,pose:remote.state.shop,
        seated:remote.seated,seat:shop?.seat?.i,reserved:h&&S.peerSeat(h,window.seatId),
        order:S.order.state,terminal:door?.k,blocked:terminal?.collide(toWorld(front.u,front.v),.25,{interior:true}),
        gate:terminal?.doors.find(d=>d.gate)?.k,storeDoor:h?.doorK};
    };
  });
  const visit=async(id,x,z)=>{
    await both(([i,x,z])=>positionAt(x+i,z),x,z);
    await Promise.all(pair.map(p=>p.waitForFunction(id=>!!findStore(id),id,{timeout:24000})));
  };
  const impact=async(sender,prefix)=>{
    await Promise.all(pair.map(p=>p.waitForFunction(prefix=>venuePeople().some(o=>o.roomId.startsWith(prefix)),prefix)));
    const ids=await both(([i,prefix])=>venuePeople().map(o=>o.roomId).filter(id=>id.startsWith(prefix)),prefix);
    const id=ids[0].find(k=>ids[1].includes(k));
    assert.ok(id);
    await sender.evaluate(id=>testImpact(id,13),id);
    await Promise.all(pair.map(p=>p.waitForFunction(id=>venuePeople().some(o=>o.roomId===id && o.hp===87),id)));
    console.log('shared actor',id,await both(([i,id])=>venuePeople().find(o=>o.roomId===id).hp,id));
  };
  await visit('lidl',-388,-125);
  await both(([i])=>{
    const rec=findStore('lidl'),[x,z]=rec.full.shop.bay;
    return positionAt(x+(i?3:0),z-(i?3:0),null,{x:x+(i?0:1),z});
  });
  await sleep(1450);
  await read('Lidl');
  await a.keyboard.press('e');
  await b.waitForFunction(()=>inspectVenue().prop==='trolley');
  const market=await read('trolley');
  assert.equal(market[0].own,'trolley');
  assert.equal(market[1].prop,'trolley');
  assert.equal(market[1].pose.length,2);
  assert.ok(!market[1].own);
  await shots('trolley');
  await a.keyboard.press('e');
  await b.waitForFunction(()=>!inspectVenue().prop);
  assert.ok((await read('returned')).every(v=>!v.prop && !v.own));
  await both(([i])=>{
    const r=findStore('lidl'),pt=r.full.layout.points.find(p=>p.kind==='baskets');
    return positionAt(pt.x+(i?0:6),pt.z,r.base+r.site.floor+.03,pt);
  });
  await b.waitForFunction(()=>inspectVenue().hint?.includes('vzít košík'));
  await b.keyboard.press('e');
  await a.waitForFunction(()=>inspectVenue().prop==='basket');
  await Promise.all(pair.map(p=>p.waitForFunction(()=>inspectVenue().storeDoor>.85)));
  const basket=await read('basket');
  assert.equal(basket[1].own,'basket');
  await shots('basket');
  await b.keyboard.press('e');
  await a.waitForFunction(()=>!inspectVenue().prop);
  await impact(a,'store:'+await a.evaluate(()=>findStore('lidl').f._id)+':s');
  await visit('mcdonalds',-150,-196);
  const seats=await both(async ([i])=>{
    const r=findStore('mcdonalds'),shop=r.full.shop;
    const s=shop.layout.seats.find(s=>!shop.d.seatBusy(r,s.i));
    window.seatId=s.i;
    const {ax,az}=shop.layout.room;
    await positionAt(s.x+az*(i?.5:2.9),s.z-ax*(i?.5:2.9),r.base+r.site.floor+.03,s);
    return s.i;
  });
  assert.equal(...seats);
  await sleep(1000);
  // Prepare a test tray without charging an account or opening a menu.
  await b.evaluate(async()=>{
    const {menuOf}=await import('/js/stores/catalog.js');
    const r=findStore('mcdonalds'),shop=r.full.shop;
    shop.order.add(menuOf(r.chain.id)[0]);
    shop.order.place(shop.d.time()-100,45,r.key);
    shop._collect();
  });
  await a.waitForFunction(()=>inspectVenue().prop==='tray');
  await b.waitForFunction(()=>inspectVenue().hint?.includes('sednout'));
  await read('tray');
  await b.keyboard.press('e');
  await b.waitForFunction(()=>inspectVenue().seat!=null);
  try {
    await a.waitForFunction(()=>inspectVenue().seated && inspectVenue().pose?.[3]===100,null,{timeout:16000});
  } catch(e) { await read('waiting-seat');throw e; }
  const meal=await read('seated');
  assert.equal(meal[0].prop,'tray');
  assert.equal(meal[0].order,'none');
  assert.ok(meal[0].reserved && meal[0].seated && meal[1].seat===seats[1]);
  await shots('meal');
  await b.keyboard.press('e');
  await b.waitForFunction(()=>inspectVenue().seat==null);
  await a.waitForFunction(()=>!inspectVenue().prop && !inspectVenue().seated);
  assert.ok((await read('standing')).every(v=>!v.reserved && !v.seated && !v.prop));
  await both(()=>atAirport(7));
  await Promise.all(pair.map(p=>p.waitForFunction(()=>__atc.world.airport.terminal.built)));
  await sleep(1500);
  assert.ok((await read('airport')).every(v=>v.blocked));
  await impact(b,'airport:');
  for (const p of pair) {
    await p.evaluate(()=>atAirport(1.6));
    await Promise.all(pair.map(q=>q.waitForFunction(()=>inspectVenue().terminal>.9)));
    assert.ok((await read('automatic')).every(v=>!v.blocked && v.terminal>.9 && !v.gate));
    await shots(p===a?'airport':'reverse');
    await p.evaluate(()=>atAirport(7));
    await Promise.all(pair.map(q=>q.waitForFunction(()=>inspectVenue().terminal<.1)));
    assert.ok((await read('shut')).every(v=>v.blocked && v.terminal<.1));
  }
}
