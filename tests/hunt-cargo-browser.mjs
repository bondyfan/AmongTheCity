// Run tests/hunt-journey-browser.mjs <dir> --cargo [--touch] under atc-heavy.
// Reuse that one offline guest, isolated assets and live WebGPU checks.
import assert from 'node:assert/strict';

export async function cargoJourney({page,wait,press,expect,log,shot,touch,saveClip}) {
  const record=process.argv.includes('--joints') && !touch;
  await page.evaluate(async()=>{
    const p=probe, {world,player,vehicles,parked,fuel,camera,scene,traffic,settings}=__atc;
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {kitInCar}=await import('/js/hunting/trunk-gear.js');
    const {strapCount}=await import('/js/stores/tie-downs.js');
    settings.traffic=0;traffic.resetTrips();
    p.kits=()=>strapCount(world.stores.bag);
    p.actors=[];
    p.stand=(x,z)=>{
      p.place(...p.byCar(x,z));
      player.heading=p.car.heading+(Math.abs(x)>1 ? Math.sign(x)*Math.PI/2 : 0);
    };
    p.behind=(x=0)=>p.stand(x,p.car.len*.5+.89);
    p.spawn=kind=>{
      if(p.car) {
        const i=parked.indexOf(p.car);
        if(i>=0) parked.splice(i,1);
        vehicles.remove(p.car);
      }
      const c=p.car=vehicles.add(kind,92800,62083.7,Math.atan2(60,-6.11),
        kind==='van'?0xe2e1de:kind==='ranger'?0xc4551a:0x264f7c);
      c.unlocked=true;
      if(kind==='fabia') for(let i=0;i<500;i++) {
        c.cid='k:421,'+i;
        if(kitInCar(c)) break;
      }
      fuel.fill(c,Infinity);
      parked.push(c);
      p.behind();
    };
    p.down=([species,scale])=>{
      p.stand(-3.3,1.3);
      const {x,z}=player.pos;
      const a=world.wildlife.add({species,scale,id:'quest-'+p.actors.length,
        x,y:player.y,z:z-.73,heading:Math.PI*.5});
      world.wildlife.down(a,{vx:0,vz:0,vy:0,spin:0});
      p.actors.push(a);p.deer=a;
    };
    const draw=WorldRenderer.prototype.render;
    p.scaleError=0;
    WorldRenderer.prototype.render=function(frame) {
      for(const a of p.actors) if(a.root.parent) {
        const s=a.root.scale;
        p.scaleError=Math.max(p.scaleError,Math.abs(s.x-a.scale),Math.abs(s.y-a.scale),Math.abs(s.z-a.scale));
      }
      if(!p.view || frame.scene!==scene || frame.camera!==camera) return draw.call(this,frame);
      const prev=camera.position.clone(),q=camera.quaternion.clone(),fov=camera.fov,visible=player.mesh.visible;
      const [x,y,z,lookY,lookZ]=p.view;
      const c=p.car,[a,b]=p.byCar(x,z),[u,v]=p.byCar(0,lookZ);
      camera.position.set(a,c.y+y,b); camera.lookAt(u,c.y+lookY,v);
      camera.fov=39;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      if(!p.keepPlayer) player.mesh.visible=false;
      try {return draw.call(this,frame);}
      finally {
        player.mesh.visible=visible;
        camera.position.copy(prev);camera.quaternion.copy(q);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
    };
  });

  async function beginClip(loading) {
    await page.evaluate(loading=>{
      const p=probe;
      if(!p.live()) throw Error('Expected live WebGPU canvas');
      p.view=loading?[3.49,2.25,-1.69,1.48,-.01]:[-3.38,2.32,-1.37,1.48,-.09];
      p.keepPlayer=true;
      const stream=p.backend.canvas.captureStream(30);
      p.parts=[];
      p.rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:5600000});
      p.rec.ondataavailable=ev=>p.parts.push(ev.data);
      p.rec.start();
    },loading);
  }
  async function endClip(name) {
    await saveClip(name);
    await page.evaluate(()=>{probe.keepPlayer=false;probe.view=null;});
  }

  async function photo(name,view) {
    const n=await page.evaluate(v=>{probe.view=v;return probe.frames;},view);
    await wait(n=>probe.live() && probe.frames>n+4,n);
    await shot(name, !touch);
    await page.evaluate(()=>{probe.view=null;});
  }
  async function use(label,key='KeyE') {
    await expect(label);
    await press(key);
  }
  async function behind(x=0) { await page.evaluate(x=>probe.behind(x),x); }
  async function side() {await page.evaluate(()=>probe.stand(-1.48,.68));}
  async function collect(species,scale) {
    await page.evaluate(a=>probe.down(a),[species,scale]);
    await wait(()=>probe.deer.rest);
    await use('Vzít');
    await wait(()=>__atc.player.huntLoad?.plant===false);
    await expect('Odložit');
  }
  async function sell(i,amount) {
    await page.evaluate(()=>{
      const {door,nx,nz}=probe.shop().e;
      probe.place(door[0]+nx*1.35,door[1]+nz*1.35);
    });
    await use('Výkup zvěře');
    await wait(()=>probe.visit?.includes('U zajíčků'));
    await page.keyboard.down('KeyW');
    try {await expect('Prodat');} finally {await page.keyboard.up('KeyW');}
    const money=await page.evaluate(()=>__atc.wallet.money());
    await press();
    await expect('Vyplaceno');
    assert.equal(await page.evaluate(()=>__atc.wallet.money()),money+amount);
    assert.ok(await page.evaluate(i=>!probe.actors[i].root.parent,i));
    await shot('sale-'+i);
    await press();
    await wait(()=>!probe.visit);
  }
  async function drive(tied) {
    await page.evaluate(()=>probe.stand(-1.5,-.4));
    await use('nastoupit');
    await wait(()=>__atc.game.car===probe.car && !__atc.player.doorAnim);
    if(await page.evaluate(()=>probe.car.ignition==='off')) await page.keyboard.press('f',{delay:700});
    await wait(()=>probe.car.ignition==='running');
    if(record && tied) await beginClip(false);
    const result=await page.evaluate(async()=>{
      const p=probe,c=p.car, touch=__atc.input.touch, a=p.deer;
      const heading=c.heading, x=c.x,z=c.z, before=a.root.position.clone();
      const body=c.mesh.userData.body, skull=a.root.children[0].children[0].children[0];
      const local=()=>body.worldToLocal(skull.getWorldPosition(before.clone()));
      const base=local();
      let headTravel=0;
      const tick=async()=>{
        await new Promise(requestAnimationFrame);
        if(a.root.parent===body) headTravel=Math.max(headTravel,local().distanceTo(base));
      };
      let slide=0,speed=0,turn=0,lost=false,atTurn=false;
      try {
        Object.assign(touch,{active:true,mx:0,mz:-.44});
        for(let i=0;i<480 && c.speed<8.5;i++) await tick();
        speed=c.speed;
        atTurn=a.root.parent===c.mesh.userData.body;
        Object.assign(touch,{mx:-1,mz:-.18});
        for(let i=0;i<130 && Math.abs(c.heading-heading)<.86;i++) {
          await tick();
          if(a.root.parent===c.mesh.userData.body) slide=Math.max(slide,before.distanceTo(a.root.position));
          else lost=true;
        }
        turn=Math.abs(c.heading-heading);
        Object.assign(touch,{mx:0,mz:1});
        for(let i=0;i<140 && Math.abs(c.speed)>.08;i++) await tick();
      } finally {Object.assign(touch,{active:false,mx:0,mz:0});}
      return {atTurn,turn,slide,lost,speed,headTravel,metres:Math.hypot(c.x-x,c.z-z),damage:c.damage};
    });
    if(record && tied) await endClip('02-jizda');
    log(tied?'Tied':'Loose',result);
    assert.ok(result.atTurn && result.turn>.36 && result.speed>6);
    assert.equal(result.lost,!tied);
    assert.ok(tied?result.slide<.001:result.slide>.03);
    if(tied) assert.ok(result.headTravel>.04,JSON.stringify(result));
    await press();
    await wait(()=>!__atc.player.inCar && !__atc.player.exiting && !__atc.player.doorAnim);
  }

  await page.evaluate(()=>probe.spawn('fabia'));
  await use('Otevřít kufr');
  await expect('Vzít popruhy');
  await photo('01-kit',[.45,1.4,4.19,.8,1.84]);
  await press();
  await wait(()=>probe.kits()===1);
  await use('Zavřít kufr');
  await collect('stag',1);
  await behind();await use('Otevřít kufr');await expect('Nevejde se');
  await shot('02-no-room');await press('KeyF');
  await expect('Otevřít kufr');
  await side();
  if(record) await beginClip(true);
  await use('Položit na střechu');
  await expect('nezajištěno');
  if(record) {
    const start=await page.evaluate(()=>probe.frames);
    await wait(n=>probe.live() && probe.frames>n+40,start);
    await endClip('01-dosednuti');
  }
  await shot('03-warning');
  await photo('03-loose',[3.65,2.52,-2.8,1.29,.1]);
  if(touch) {
    await press('KeyF');await expect('Položit na střechu');
    await press();await expect('nezajištěno');
  }
  await press();await expect('Uvolnit popruhy');
  assert.equal(await page.evaluate(()=>probe.kits()),0);
  await photo('04-secured',[3.68,2.86,-2.54,1.21,.09]);
  await photo('05-anchors',[-2.63,2.61,1.22,1.65,.32]);
  if(!touch) {
    await drive(true);
    // Reset only the car's pose so both turns start on the same road.
    await page.evaluate(()=>{
      const c=probe.car;
      Object.assign(c,{x:92800,z:62083.7,y:__atc.world.walkY(92800,62083.7),
        speed:0,yaw:0,_lat:0,heading:Math.atan2(60,-6.11)});
    });
  }
  await side();await use('Uvolnit popruhy');await expect('nezajištěno');
  assert.equal(await page.evaluate(()=>probe.kits()),1);
  if(touch) {
    await press('KeyF');await expect('Položit na střechu');
    assert.ok(await page.evaluate(()=>__atc.player.huntLoad && probe.deer.root.parent===__atc.scene));
    return;
  }
  await drive(false);
  await wait(()=>probe.deer.rest);
  await page.evaluate(()=>{const a=probe.deer;probe.place(a.x,a.z+1);});
  await expect('Vzít na ramena');
  await shot('06-ground');
  await press();await wait(()=>__atc.player.huntLoad?.plant===false);
  await page.evaluate(()=>probe.spawn('van'));
  await use('Otevřít kufr');await use('Naložit');
  await expect('Vyložit');
  await collect('stag',.96);
  await behind(-.46);await use('Naložit');await expect('4/4');
  await shot('07-selection');
  await photo('07-two-stags',[.19,1.58,5.04,1.13,1.7]);
  await press('KeyF');await expect('Otevřít kufr');
  await press();await expect('1. Jelen');
  await behind(.54);await use('2. Jelen');await expect('Naložit');
  await press('KeyF');
  await sell(1,Math.round(1600*.96**3));
  await behind();await use('Otevřít kufr');await use('Vyložit');await expect('Naložit');
  await press('KeyF');await sell(0,1600);
  await page.evaluate(()=>probe.spawn('ranger'));
  await collect('hare',1);
  await behind();await use('Otevřít čelo');await use('Naložit');await expect('Vyložit');
  await photo('08-ranger-open',[1.58,2.61,5.38,1.03,1.88]);
  await press('KeyF');await expect('Otevřít čelo');
  await photo('09-ranger-closed',[2.39,3.54,5.73,1.09,1.53]);
  await press();await use('Vyložit');await expect('Naložit');
  await press('KeyF');await sell(2,160);
  const end=await page.evaluate(()=>({kits:probe.kits(),error:probe.scaleError,money:__atc.wallet.money()}));
  log('Cargo delivered',end);
  assert.ok(end.error<1e-8 && end.kits===1);
}
