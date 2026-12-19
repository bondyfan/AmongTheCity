import { join } from 'node:path';
import assert from 'node:assert/strict';
import { sleep } from './helpers.js';

export async function enter(a) {
  await a.waitForFunction(()=>[...__atc.traffic.cars].some(c=>!c.ai.fixed && !c.police && /octavia/i.test(c.kind) && Math.hypot(c.x-__atc.player.pos.x,c.z-__atc.player.pos.z)<145));
  console.log('before join',await a.evaluate(()=>{
    const {player,input,traffic}=__atc;
    const c=[...traffic.cars].find(c=>!c.ai.fixed && !c.police && /octavia/i.test(c.kind) && Math.hypot(c.x-player.pos.x,c.z-player.pos.z)<145);
    c.speed=0;
    player.pos.x=c.x-1.6*Math.cos(c.heading);
    player.pos.z=c.z+1.6*Math.sin(c.heading);
    player.y=c.y;
    window.testCar=c;
    const ref=traffic.stealRef(c);
    input.keyHandlers.get('KeyE')();
    return {match:player.boarding?.veh===c,ref,kind:c.kind,x:c.x,z:c.z};
  }));
  await a.waitForFunction(()=>__atc.game.car && __atc.game.car===window.testCar);
}

export async function verify(a,b,out,rejoin) {
  const pair=[a,b];
  const shots=tag=>Promise.all(pair.map((p,i)=>p.screenshot({path:join(out,tag+i+'.jpg')})));
  await b.waitForFunction(()=>__atc.ghosts.proxies().length===1);
  const pose=await a.evaluate(()=>{const c=window.testCar;return {x:c.x,y:c.y,z:c.z,h:c.heading,cid:c.cid,kind:c.kind,color:c.color}});
  for(const p of pair) await p.evaluate(()=>{
    const A=__atc;
    window.pointCamera=(x,z,pitch=.12)=>{
      const h=Math.atan2(A.player.pos.x-x,A.player.pos.z-z);
      const old=A.input.takeDrag;
      A.input.takeDrag=function(){A.input.takeDrag=old;return{x:(A.cam().camYaw-h)/.004,y:(pitch-A.cam().camPitch)/.004}};
    };
    const f=A.footCombat;
    window.received=[];
    for(const [obj,k] of [[f.sounds,'sound'],[f.fx,'flash']]) {
      const old=obj.fire;
      obj.fire=function(...args) {
        window.received.push([k,k==='sound'?args[1].x:args[0].x]);
        return old.apply(this,args);
      };
    }
  });
  await b.evaluate(({x,y,z,h})=>{
    const p=__atc.player;
    p.pos.x=x-3.7*Math.cos(h)+2.5*Math.sin(h);p.pos.z=z+3.7*Math.sin(h)+2.5*Math.cos(h);p.y=y;
    pointCamera(x,z);
  },pose);
  await sleep(900);
  await a.keyboard.press('e');
  await b.waitForFunction(id=>[...__atc.ghosts.proxies(),...__atc.parked].some(c=>
    c.cid===id && c._door?.seat===0 && c._door.k>.45),pose.cid);
  console.log('driver door visible to observer');
  await shots('swing');
  await a.waitForFunction(()=>!__atc.player.inCar && !__atc.player.exiting);
  await b.waitForFunction(()=>!__atc.ghosts.proxies().length);
  await sleep(900);
  const count=()=>Promise.all(pair.map(p=>p.evaluate(({x,z,kind})=>__atc.parked.filter(c=>c.mesh.visible&&c.kind===kind&&Math.hypot(c.x-x,c.z-z)<2).length,pose)));
  const parked=await count();
  console.log('driver exit, visible parked cars',parked);
  await shots('exit');
  await a.keyboard.press('2');
  await a.waitForFunction(()=>__atc.footCombat.armed);
  await sleep(450);
  assert.deepEqual(parked,[1,1]);
  const carState=()=>Promise.all(pair.map(p=>p.evaluate(id=>{
    const c=__atc.parked.find(c=>c.cid===id);
    return c && {kind:c.kind,x:+c.x.toFixed(2),z:+c.z.toFixed(2),damage:+(c.damage||0).toFixed(3),
      panes:Object.values(c.panes??{}).map(p=>[p.key,p.hits.length]),marks:c.glassMarks?.size??0};
  },pose.cid)));
  await b.waitForFunction(()=>[...__atc.net.remotes.values()][0].hands?.current?.root.parent);
  await a.evaluate(({x,z,h})=>{
    const p=__atc.player;
    p.pos.x=x-3.1*Math.cos(h);p.pos.z=z+3.1*Math.sin(h);
    pointCamera(x,z);
  },pose);
  await sleep(600);
  const pitch=await a.evaluate(async()=>{
    const A=__atc,c=window.testCar,p=A.player,f=A.footCombat;
    const {shotPath}=await import('/js/foot-trace.js');
    const o={x:p.pos.x,y:p.y+(p._cit.headTop??1.76)*.8,z:p.pos.z};
    const options=[];
    for(let i=-25;i<5;i++){
      f.pitch=i/100;
      f.frame(A.camera,p,A.cam().camYaw,0,.03);
      const dir=A.camera.getWorldDirection(A.camera.position.clone());
      const {hit}=shotPath(A.world,A.camera.position,dir,o,75,f.cars(),A.combat.targets);
      if(hit?.object===c && hit.pane)options.push(i/100);
    }
    return f.pitch=options[options.length>>1]??-.09;
  });
  console.log('aim pitch',pitch);
  await sleep(450);
  for(let i=1;i<=3;i++) {
    await a.mouse.click(524,340);
    await sleep(740);
    const cars=await carState();
    console.log('car shot',i,JSON.stringify(cars),await a.evaluate(()=>__atc.footCombat.stats.last?.part));
    if(i===1 || i===3) await shots(i===1?'crack':'broken');
    assert.deepEqual(cars[1],cars[0]);
    assert.equal(cars[0].panes[0][1],i);
  }
  const sounds=await b.evaluate(()=>window.received);
  console.log('remote shots',sounds);
  assert.equal(sounds.filter(([k])=>k==='sound').length,3);
  assert.equal(sounds.filter(([k])=>k==='flash').length,3);
  await a.keyboard.press('1');
  await b.keyboard.press('3');
  await sleep(600);
  // Check the actual spatial audio graph, then reverse roles.
  const pan=await b.evaluate(()=>window.panning);
  console.log('remote panner',pan);
  assert.equal(pan.filter(([n])=>n==='p12_fire.mp3').length,3);
  assert.ok(pan.some(([n,v])=>n==='p12_fire.mp3' && Math.abs(v)>.05));
  console.log('remote web audio',await b.evaluate(()=>window.played));
  await Promise.all(pair.map(p=>p.evaluate(async()=>{
    const A=__atc,P=A.player,x=1257,z=-569;
    P.pos.x=x;P.pos.z=z;
    await A.world.city.ensureTiles(x,z);
    P.y=A.world.surfaceY(x,z).y;P.vy=0;P.grounded=true;
  })));
  await sleep(3500);
  console.log('models',await b.evaluate(()=>[...__atc.world.interiors.models.values()].map(m=>[m.f._id,m.pieces.filter(b=>b.kind==='glass').length]).slice(0,8)));
  const target=await b.evaluate(async()=>{
    const A=__atc,sim=A.world.interiors;
    const {trace}=await import('/js/foot-trace.js');
    const choices=[];
    const buildings=A.world.city.buildings.filter(f=>f.o?.length)
      .map(f=>[Math.hypot(f.o[0][0]-A.player.pos.x,f.o[0][1]-A.player.pos.z),f])
      .sort((a,b)=>a[0]-b[0]).slice(0,12);
    for(const [,f] of buildings) sim._model(f);
    for(const m of sim.models.values()) for(const b of m.pieces) {
      if(b.kind!=='glass'||b.dead||b.y-m.plan.y0>5) continue;
      const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
      for(const sign of [1,-1]) {
        const point={x:b.x+c*.4*b.hx,y:b.y-.12*b.hy,z:b.z-s*.4*b.hx};
        const x=point.x+s*sign*3.3,z=point.z+c*sign*3.3;
        const d=Math.hypot(x-A.player.pos.x,z-A.player.pos.z);
        if(d>105)continue;
        const y=A.world.surfaceY(x,z).y;
        const o={x,y:y+(A.player._cit.headTop??1.76)*.8,z};
        const dir=A.camera.position.clone().copy(point).sub(o).normalize();
        const test=trace(A.world,o,dir,6,A.footCombat.cars(),A.combat.targets);
        if(test?.object?.box===b && test.object.section!==-1) choices.push({x,y,z,point,d,id:m.f._id});
      }
    }
    return choices.sort((a,b)=>a.d-b.d)[0];
  });
  console.log('building',target);
  assert.ok(target);
  await Promise.all(pair.map((p,i)=>p.evaluate(({t,i})=>{
    const A=__atc,P=A.player;
    P.pos.x=t.x+(i?0:1.55);P.pos.z=t.z;P.y=t.y;P.vy=0;
    pointCamera(t.point.x,t.point.z,.04);
  },{t:target,i})));
  await sleep(1200);
  for(let i=1;i<=3;i++) {
    // Correct for the shoulder camera. The actual click passes through
    // input, magazine, recoil, muzzle and both ray tests.
    await b.evaluate(t=>{
      const A=__atc,p=A.player,f=A.footCombat;
      const x=p.pos.x-t.point.x,z=p.pos.z-t.point.z,r=Math.hypot(x,z);
      const side=.54-.18*f.arms.zoom;
      const yaw=Math.atan2(x,z)+Math.asin(side/r);
      f.pitch=Math.atan2(t.point.y-p.y-(p._cit.headTop??1.76)*.8-.23,Math.sqrt(r*r-side*side));
      const old=A.input.takeDrag;
      A.input.takeDrag=function(){
        A.input.takeDrag=old;
        const k=(A.input.locked?.0026:.004)*(1-.38*f.arms.zoom);
        return {x:(A.cam().camYaw-yaw)/k,y:0};
      };
    },target);
    await sleep(220);
    await b.mouse.click(524,340);
    await sleep(640);
    const hit=await b.evaluate(()=>__atc.footCombat.stats.last);
    const windows=await Promise.all(pair.map(p=>p.evaluate(id=>[...__atc.world.interiors.windows.records.get(id)??[]],target.id)));
    console.log('building shot',i,hit?.material,JSON.stringify(windows));
    if(i===1 || i===3) await shots(i===1?'window':'open');
    assert.deepEqual(windows[1],windows[0]);
    assert.equal(windows[0][0][1].length,i);
  }
  console.log('return fire web audio',await a.evaluate(()=>window.played));
  const other=await a.evaluate(()=>window.panning);
  console.log('return panner',other);
  assert.equal(other.filter(([n])=>/^s30_(cycle|fire)/.test(n)).length,3);
  assert.equal(other.filter(([n])=>n==='glass_break.mp3').length,2);
  await b.close();
  await a.waitForFunction(()=>!__atc.net.remotes.size);
  pair[1]=await rejoin();
  await pair[1].waitForFunction(id=>__atc.world.interiors.windows.records.get(id)?.size, target.id);
  console.log('rejoin audio',await pair[1].evaluate(()=>window.played));
  assert.deepEqual(await pair[1].evaluate(()=>window.played),[]);
  const back=async(p,i)=>p.evaluate(async({pose,i})=>{
    const A=__atc,P=A.player,{x,y,z,h}=pose;
    P.pos.x=x+(i?-1.65:2.1)*Math.cos(h);
    P.pos.z=z-(i?-1.65:2.1)*Math.sin(h);P.y=y;P.vy=0;
    await A.world.city.ensureTiles(x,z);
  },{pose,i});
  await back(pair[1],1);
  await pair[1].waitForFunction(()=>!__atc.traffic.street.source);
  await back(a,0);
  await pair[1].waitForFunction(()=>!!__atc.traffic.street.frame);
  await sleep(2200);
  const resumed=await carState();
  console.log('rejoin',JSON.stringify(resumed));
  assert.deepEqual(resumed[0],resumed[1]);
  await shots('rejoin');
  const driver=pair[1];
  await back(driver,1);
  await driver.keyboard.press('e');
  await driver.waitForFunction(id=>__atc.game.car?.cid===id,pose.cid);
  await a.waitForFunction(()=>__atc.ghosts.proxies().length===1);
  // The spectator now sees a moving proxy, not the parked mesh. Exercise
  // the same ray and damage handlers against two real parts on that proxy.
  await a.waitForFunction(()=>__atc.ghosts.proxies()[0]?.panes?.['3/-1']?.hits.length===3);
  const hits=await a.evaluate(async()=>{
    const c=__atc.ghosts.proxies()[0],w=c.wheels[0];
    const {trace}=await import('/js/foot-trace.js');
    function strike(x,y,z,dx,dz) {
      c.mesh.updateMatrixWorld(true);
      const o=c.mesh.localToWorld(c.mesh.position.clone().set(x,y,z));
      const d=c.mesh.position.clone().set(dx,0,dz).transformDirection(c.mesh.matrixWorld);
      const h=trace({},o,d,30,[c]);
      if(h)__atc.footCombat.surface(h,'bullet',34);
      return h?.part;
    }
    return [strike(-.709,.692,-9,0,1),strike(-3,w.position.y,w.position.z+.86*c.mesh.userData.wheelR,1,0)];
  });
  console.log('spectator hits',hits);
  assert.deepEqual(hits,['lamp','tyre']);
  await driver.waitForFunction(()=>__atc.game.car?.flatTyres===1 && __atc.game.car?.brokenLamps===1);
  const parts=await Promise.all(pair.map((p,i)=>p.evaluate(i=>{
    const c=i?__atc.game.car:__atc.ghosts.proxies()[0];
    return [c.brokenLamps,c.flatTyres,+c.damage.toFixed(3),+c.wheels[0].position.y.toFixed(3)];
  },i)));
  console.log('driver and observer parts',parts);
  assert.deepEqual(parts[0],parts[1]);
  await back(a,0);
  await a.keyboard.press('e');
  await driver.waitForFunction(()=>__atc.game.car?._door?.seat===1 && __atc.game.car._door.k>.45);
  console.log('passenger door visible to driver');
  await a.waitForFunction(()=>!!__atc.player.inCar?.proxy);
  await driver.waitForFunction(()=>!__atc.game.car._door);
  await shots('seats');
  await driver.keyboard.press('e');
  await a.waitForFunction(()=>!__atc.player.inCar && !__atc.ghosts.proxies().length);
  await driver.waitForFunction(()=>!__atc.player.inCar);
  await sleep(850);
  console.log('driver first, passenger released',await count());
  assert.deepEqual(await count(),[1,1]);
  await shots('leave');
  await back(driver,1);
  await driver.keyboard.press('e');
  await driver.waitForFunction(id=>__atc.game.car?.cid===id,pose.cid);
  await a.waitForFunction(()=>__atc.ghosts.proxies().length===1);
  await back(a,0);
  await a.keyboard.press('e');
  await a.waitForFunction(()=>!!__atc.player.inCar?.proxy);
  await a.keyboard.press('e');
  await a.waitForFunction(()=>!__atc.player.inCar);
  assert.ok(await driver.evaluate(()=>!!__atc.game.car));
  await driver.close();
  await a.waitForFunction(()=>!__atc.net.remotes.size && !__atc.ghosts.proxies().length);
  await sleep(600);
  const remaining=await a.evaluate(id=>__atc.parked.filter(c=>c.cid===id&&c.mesh.visible).length,pose.cid);
  console.log('passenger first, driver disconnect',remaining);
  assert.equal(remaining,1);
}
