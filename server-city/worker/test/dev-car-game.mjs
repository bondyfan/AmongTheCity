import { join } from 'node:path';
import assert from 'node:assert/strict';
import { sleep } from './helpers.js';

export async function devCar(pair,out,rejoin) {
  const shot=tag=>Promise.all(pair.map((p,i)=>p.screenshot({path:join(out,tag+i+'.jpg')})));
  const both=(cb,...args)=>Promise.all(pair.map((p,i)=>p.evaluate(cb,[i,...args])));
  const [a,b]=pair;
  assert.equal(await b.locator('#atc-dev-grid').count(),0);
  const target=await a.evaluate(()=>{
    const {player,world,parked,traffic}=__atc;
    for (let r=0;r<75;r+=4) for (let n=0;n<16;n++) {
      const x=player.pos.x+r*Math.sin(n*.4),z=player.pos.z-7+r*Math.cos(n*.4);
      const q={x,z};
      world.collide(q,5);
      if (Math.hypot(x-q.x,z-q.z)>.1 ||
          [...parked,...traffic.cars].some(c=>Math.hypot(c.x-x,c.z-z)<9)) continue;
      return {x,z};
    }
  });
  assert.ok(target);
  const face=async(p,x,z,focus)=>p.evaluate(({x,z,focus})=>{
    const A=__atc,P=A.player;
    P.pos.x=x; P.pos.z=z; P.y=A.world.surfaceY(x,z).y;
    P.grounded=true; P.vy=P.speed=0;
    const h=P.heading=Math.atan2(x-focus.x,z-focus.z);
    const old=A.input.takeDrag;
    A.input.takeDrag=function(){A.input.takeDrag=old;return{x:(A.cam().camYaw-h)/.004,y:(.24-A.cam().camPitch)/.004}};
  },{x,z,focus});
  const spawn=async(p,kind)=>{
    await p.locator('#atc-gear').click();
    await p.locator('.atc-set-tab').filter({hasText:'Dev'}).click();
    const grid=p.locator('#atc-dev-grid');
    await grid.getByLabel('Vozidlo').selectOption(kind);
    await grid.getByText('Spawnout',{exact:true}).click();
    await p.keyboard.press('Escape');
  };
  const views=async(tag,target,kind)=>{
    const rows=await both(([,target,kind])=>{
      const A=__atc;
      return A.parked.filter(c=>c.kind===kind && Math.hypot(c.x-target.x,c.z-target.z)<3).map(c=>({
        id:c.cid,kind:c.kind,color:c.color,look:c.look,unlocked:c.unlocked,visible:c.mesh.visible&&!!c.mesh.parent,
        x:+c.x.toFixed(2),y:+c.y.toFixed(2),z:+c.z.toFixed(2),h:+c.heading.toFixed(2)
      }));
    },target,kind);
    console.log(tag,JSON.stringify(rows));
    return rows;
  };
  await face(a,target.x,target.z+7,target);
  await face(b,target.x-6,target.z+3,target);
  await sleep(900);
  console.log('target',target);
  await spawn(a,'roadster');
  await b.waitForFunction(t=>__atc.parked.some(c=>c.kind==='roadster' && c.mesh.visible &&
    Math.hypot(c.x-t.x,c.z-t.z)<3),target,{timeout:10000});
  await sleep(650);
  const rows=await views('spawn',target,'roadster');
  await shot('spawn');
  assert.deepEqual(rows.map(r=>r.length),[1,1]);
  assert.ok(rows[0][0].id && rows[0][0].visible && rows[0][0].unlocked);
  assert.deepEqual(...rows);

  const car=rows[0][0];
  const visible=(p,id)=>p.waitForFunction(id=>__atc.parked.some(c=>c.cid===id &&
    c.mesh.visible && c.mesh.parent && c.unlocked),id);
  await a.close();
  await b.waitForFunction(()=>!__atc.net.remotes.size);
  await visible(b,car.id);
  const back=pair[0]=await rejoin('Marek');
  await face(back,target.x,target.z+7,target);
  await visible(back,car.id);
  const restored=await views('rejoin',target,car.kind);
  assert.deepEqual(restored,rows);
  const second={x:target.x+10,z:target.z};
  await face(back,second.x,second.z+7,second);
  await sleep(550);
  await spawn(back,car.kind);
  await b.waitForFunction(t=>__atc.parked.some(c=>c.kind==='roadster' && c.mesh.visible &&
    Math.hypot(c.x-t.x,c.z-t.z)<3),second,{timeout:10000});
  const more=await views('second',second,car.kind);
  assert.deepEqual(more.map(r=>r.length),[1,1]);
  assert.deepEqual(...more);
  const other=more[0][0].id;
  assert.ok(other && other!==car.id);
  assert.deepEqual(await views('original',target,car.kind),rows);
  const centre={x:target.x+5,z:target.z};
  await face(back,centre.x,centre.z+10,centre);
  await face(b,centre.x-3,centre.z+10,centre);
  await sleep(1100);
  await shot('two');
  // The account without Dev Mode takes the first car, then leaves it.
  await face(b,car.x-1.6*Math.cos(car.h),car.z+1.6*Math.sin(car.h),car);
  await face(back,car.x-6,car.z+4,car);
  await sleep(650);
  await b.keyboard.press('e');
  await b.waitForFunction(id=>__atc.game.car?.cid===id,car.id);
  await back.waitForFunction(id=>__atc.ghosts.proxies().some(c=>c.cid===id),car.id);
  const count=async()=>both(([,id])=>{
    const A=__atc;
    return [A.parked.filter(c=>c.cid===id).length,A.ghosts.proxies().filter(c=>c.cid===id).length,
      +(A.game.car?.cid===id)];
  },car.id);
  const boarding=await count();
  console.log('parked, proxy, driving',boarding);
  assert.deepEqual(boarding,[[0,1,0],[0,0,1]]);
  await shot('drive');
  await b.keyboard.down('w');
  try {
    await b.waitForFunction(t=>Math.hypot(__atc.game.car.x-t.x,__atc.game.car.z-t.z)>2,target,{timeout:7000});
  } finally { await b.keyboard.up('w'); }
  await b.keyboard.press('e');
  await b.waitForFunction(()=>!__atc.player.inCar && !__atc.player.exiting);
  await Promise.all(pair.map(p=>visible(p,car.id)));
  await sleep(800);
  const final=await b.evaluate(id=>{
    const c=__atc.parked.find(c=>c.cid===id);
    return {x:c.x,z:c.z};
  },car.id);
  const after=await views('exit',final,car.kind);
  assert.deepEqual(await count(),[[1,0,0],[1,0,0]]);
  assert.deepEqual(...after);
  assert.equal(after[0][0].id,car.id);
  assert.deepEqual(await views('untouched',second,car.kind),more);
  await shot('exit');
}
