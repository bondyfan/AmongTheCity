// MP_SHOWROOM=1 with the project's two-client local game test.
import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function showroomRoom(a,b,out) {
  const close = p => p.waitForFunction(()=>__atc.net.remotes.size===1);
  await Promise.all([close(a),close(b)]);
  const displays = await Promise.all([a,b].map(async(p,i)=>{
    await p.evaluate(async i=>{
      const A=window.__atc;
      const wc=await import('/js/worldclock.js');
      wc.overrideTod(13/24); wc.overrideSky(13/24);
      await A.world.city.ensureTiles(1172,-2862);
      const x=1172+i*2, z=-2861.7-i*4;
      Object.assign(A.player.pos,{x,z});
      A.player.y=A.world.walkY(x,z);
      A.player.vy=A.player.speed=0;
      A.input.dragX=(A.cam().camYaw-2.88)/.004;
    },i);
    await p.waitForFunction(()=>__atc.world.stores.list.some(r=>r.key===2957877839 && r.full),null,{timeout:60000});
    return p.evaluate(()=>__atc.world.stores.list.find(r=>r.key===2957877839).full.shop.cars.map(({car})=>[car.kind,car.color,car.x,car.z]));
  }));
  assert.ok(displays[0].length);
  assert.deepEqual(...displays);
  await a.evaluate(()=>{
    const A=__atc;
    A.wallet.setMoney(1_000_000);
    const {layout}=A.world.stores.list.find(r=>r.key===2957877839).full;
    const {slot}=layout.stands.find(st=>st.kind==='short4x4');
    const {x,z}=layout.points.find(p=>p.slot===slot);
    Object.assign(A.player.pos,{x,z});
    A.player.y=A.world.walkY(x,z);
  });
  await a.waitForFunction(()=>__atc.world.stores.sales.target()?.entry?.car.kind==='short4x4');
  await a.keyboard.press('b');
  await a.locator('.show-detail[data-kind=short4x4]').waitFor();
  await a.locator('[aria-label="Zelená"]').click();
  await a.screenshot({path:join(out,'room-car.jpg')});
  await a.locator('.show-buy').click();
  await a.waitForFunction(()=>__atc.career.debug.garage.car);
  const own=await a.evaluate(()=>{
    const A=__atc,c=A.career.debug.garage.car;
    const x=c.x-1.65*Math.cos(c.heading),z=c.z+1.65*Math.sin(c.heading);
    Object.assign(A.player.pos,{x,z});
    A.player.y=A.world.walkY(x,z);
    return A.career.debug.garage.snapshot();
  });
  assert.equal(own.kind,'short4x4');
  await a.keyboard.press('e');
  await a.waitForFunction(()=>__atc.game.car?.owned && !__atc.player.boarding && !__atc.player.doorAnim);
  await b.waitForFunction(()=>[...__atc.net.remotes.values()][0]?.state?.veh?.kd==='short4x4');
  const other=await b.evaluate(()=>{
    const A=__atc, r=[...A.net.remotes.values()][0];
    const c=A.ghosts.proxies().find(c=>c.kind==='short4x4');
    return [A.wallet.money(),A.career.debug.garage.car,!!document.querySelector('.show-dock'),
      r.state.veh.cl&0xffffff, r.state.veh.cl>>>24, c?.kind,
      Object.keys({...r.state,...r.state.veh}).filter(k=>/inventory|wallet|money|price|owned|purchase/i.test(k))];
  });
  assert.deepEqual(other,[2500,null,false,own.color,own.look,own.kind,[]]);
  await a.keyboard.press('f',{delay:700});
  await a.waitForFunction(()=>__atc.game.car.ignition==='running');
  await a.keyboard.down('w');
  try {
    await b.waitForFunction(own=>{
      const c=[...__atc.net.remotes.values()][0]?.state?.veh;
      return c?.kd===own.kind && Math.hypot(c.x-own.x,c.z-own.z)>1;
    },own,{timeout:12000});
  } finally { await a.keyboard.up('w'); }
  await b.evaluate(()=>{
    const A=__atc,c=[...A.net.remotes.values()][0].state.veh;
    A.input.dragX=(A.cam().camYaw-Math.atan2(A.player.pos.x-c.x,A.player.pos.z-c.z))/.004;
    A.input.dragY=(.12-A.cam().camPitch)/.004;
  });
  await b.waitForTimeout(500);
  await b.screenshot({path:join(out,'room-witness.jpg')});
  const buyer=await a.evaluate(()=>[__atc.wallet.money(),__atc.game.car.kind,__atc.wanted.heat()]);
  assert.deepEqual(buyer,[151000,'short4x4',0]);
  console.log('Showroom co-op', JSON.stringify({displays,buyer,other}));
}
