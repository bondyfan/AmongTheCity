// Run through atc-heavy, with an output directory. One private local guest.
// Seed the deer, a rifle and an unlocked car. Walk and drive using gameplay
// inputs. Aim the real shot and change the observation camera for the clip.
import {createServer} from 'vite';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
// --touch uses a shorter walk-in fixture with a hare beside the shop.
const touch=process.argv.includes('--touch'), payout=touch ? 160 : 650;
const dir=process.argv[2];
if(!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
let server,browser,page;
mkdirSync(dir,{recursive:true});
const run={log:[],errors:[]};
const log=(event,data)=>{console.log(event,data);run.log.push({event,data});};
const wait=(fn,arg,timeout=24000)=>page.waitForFunction(fn,arg,{timeout});
const shot=(name,clean=false)=>page.screenshot({path:join(dir,name+'.jpg'),quality:93,timeout:12000,
  style:clean?'#hud, #action-hint, #touch {visibility:hidden!important}':undefined});
const press=(key='KeyE')=>{
  if(!touch || (key!=='KeyE' && key!=='KeyF'))return page.keyboard.press(key);
  return page.locator(key==='KeyE' ? '.touch-actions [data-control="KeyE"]' : '#action-hint button').tap({timeout:8000});
};
async function expect(label) {
  await wait(s=>probe.live() && probe.hint().includes(s) && !document.getElementById('action-hint').classList.contains('hidden'),label);
  log(label,await page.evaluate(()=>probe.state()));
}
async function walk(target) {
  await page.evaluate(t=>probe.walk(t),target);
  await wait(()=>probe.live() && !probe.moving);
  await wait(()=>__atc.player.speed<.05);
}
async function saveClip(name='carry') {
  const b64=await page.evaluate(async()=>{
    const r=probe.rec;
    if(!r || r.state==='inactive')return;
    await new Promise(resolve=>{r.onstop=resolve;r.stop();});
    r.stream.getTracks().forEach(t=>t.stop());
    const reader=new FileReader();
    return new Promise(resolve=>{
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.readAsDataURL(new Blob(probe.parts,{type:r.mimeType}));
    });
  });
  if(b64) writeFileSync(join(dir,name+'.webm'),Buffer.from(b64,'base64'));
}

try {
  server=await createServer({server:{host:'127.0.0.1',port:54987,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({hasTouch:touch,serviceWorkers:'block',viewport:{width:1024,height:576}});
  page.on('pageerror',e=>{if(run.errors.length<8){run.errors.push(e.stack?.slice(0,440));console.error(e.message);}});
  page.on('console',m=>{if(/GPUValidation|Invalid ShaderModule|WGSL reader|shader error/i.test(m.text()) && run.errors.length<8) run.errors.push(m.text().slice(0,460));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(url) || r.request().method()!=='GET')return r.abort();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.includes('/dubina-v1/'))return r.fulfill({json:{top:[],best:null}});
    if(/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,preset:'medium',
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Marek',realistic:false},look:'1-m06-m06',pos:{x:92774,z:62109,h:-1.9}}));
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts) {
      configure.call(this,opts);
      if(this.canvas.id==='atc-webgpu') {
        window.huntGPU=opts.device;
        huntGPU.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
      }
    };
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-mode.free:enabled,.atc-welcome:enabled').first().waitFor({timeout:80000});
  const free=page.locator('.atc-mode.free:enabled');
  if(await free.count()) {
    const dialog=await free.getAttribute('aria-haspopup')==='dialog';
    await free.click();
    if(dialog) {
      await page.locator('.atc-cities input').uncheck();
      await page.getByRole('button',{name:'Pardubice',exact:true}).click();
    }
  } else {
    await page.locator('.atc-welcome:enabled').click();
    await page.locator('.fp-rules input').uncheck({timeout:150000});
    await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:150000});
  }
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,200000);
  log('GPU',await page.evaluate(()=>{
    const d=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    if(!(d instanceof GPUDevice) || d!==window.huntGPU || __atc.graphicsApi!=='webgpu') throw Error('Inactive renderer');
    if(__atc.net) throw Error('Expected offline guest');
    return [__atc.graphicsApi,d.constructor.name,d.adapterInfo.vendor,d.adapterInfo.architecture];
  }));
  if(await page.locator('.welcome-film').count())await press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film'));
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {overrideTod}=await import('/js/worldclock.js');
    if(!(await import('/js/playrules.js')).relaxed) throw Error('Expected free play without police');
    overrideTod(.61);
    const {player,world,interiors,camera,game,input,wallet}=__atc;
    const p=window.probe={frames:0};
    p.hint=()=>document.getElementById('action-hint').textContent;
    p.shop=()=>[...interiors.butchers?.keys()||[]].find(u=>u.name.includes('U zajíčků'));
    p.live=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===huntGPU &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected;
    p.state=()=>({hint:p.hint(),pos:player.pos,y:player.y,holding:!!player.huntLoad,mode:game.mode,
      onFoot:!player.inCar,car:p.car && [p.car.x,p.car.z,p.car.speed,p.car.ignition],
      mesh:!!p.deer?.root.parent && p.deer.root.visible,visit:p.visit,money:wallet.money(),frames:p.frames});
    p.walk=([x,z])=>{
      p.moving=true;
      function step() {
        const a=__atc.cam().camYaw,dx=x-player.pos.x,dz=z-player.pos.z,d=Math.hypot(dx,dz);
        const r=Math.max(d,.55);
        if(d<.19) {
          Object.assign(input.touch,{active:false,mx:0,mz:0});
          p.moving=false;
          return;
        }
        Object.assign(input.touch,{active:true,mx:(dx*Math.cos(a)-dz*Math.sin(a))/r,mz:(dx*Math.sin(a)+dz*Math.cos(a))/r});
        requestAnimationFrame(step);
      }
      step();
    };
    p.byCar=(side,back)=>{
      const {x,z,heading:h}=p.car,c=Math.cos(h),s=Math.sin(h);
      return [x+side*c+back*s,z-side*s+back*c];
    };
    const draw=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      p.visit=frame.scene.userData?.interiorVisit?.pickup?.group?.name;
      p.frames++;
      if(player.huntLoad && player.speed>1 && !player.huntLoad.plant) {
        const j=player._cit.parts;
        p.stride=Math.max(p.stride||0,Math.abs(j.legL.rotation.x-j.legR.rotation.x));
      }
      if(p.angle && frame.camera===camera && !p.visit) {
        const {x,z}=player.pos,y=player.y;
        const [dx,dy,dz]=p.angle;
        camera.position.set(x+dx,y+dy,z+dz);
        camera.lookAt(x,y+1.01,z);
        camera.fov=43;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      return draw.call(this,frame);
    };
    p.place=(x,z)=>{
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,grounded:true});
    };
    await world.city.ensureTiles(92793,62098);
    p.place(92793,62098);
  });
  await wait(()=>probe.live() && probe.frames>16 && __atc.world.ready(__atc.player.pos) && probe.shop(),null,95000);
  if(process.argv.includes('--cargo')) {
    const { cargoJourney }=await import('./hunt-cargo-browser.mjs');
    await cargoJourney({page,wait,press,expect,log,shot,touch,saveClip});
  } else await journey();
  assert.deepEqual(run.errors,[]);
  run.complete=true;
} catch(error) {
  run.failure=String(error);
  if(page && !page.isClosed()) {
    log('Last state',await page.evaluate(()=>window.probe?.state?.()??document.body.innerText.slice(0,140)).catch(()=>null));
    if(await page.evaluate(()=>window.probe?.live?.()).catch(()=>false)) {
      await shot('failed').catch(()=>{});
      await saveClip().catch(()=>{});
    }
  }
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  writeFileSync(join(dir,'journey.json'),JSON.stringify(run,null,2));
}

async function journey() {
  log('Shot',await page.evaluate(async touch=>{
    const {world,player,footCombat,input,vehicles,parked,fuel,camera}=__atc;
    const {forestAt,clearGround}=await import('/js/wildlife/habitat.js');
    const sx=92754,sz=62089.2;
    let spot=touch ? {x:sx,z:sz,y:world.surfaceY(sx,sz).y} : null;
    for(let i=0;i<8 && !spot;i++)for(let j=0;j<12;j++) {
      const x=92805+i*.47,z=62101.2+j*.36,y=world.surfaceY(x,z).y;
      if(forestAt(world,x,z) && clearGround(world,x,z,y,.54)) {spot={x,y,z};break;}
    }
    if(!spot)throw Error('Missing woodland');
    const {x,y,z}=spot;
    const car=probe.car=vehicles.add('octaviaCombi',touch?92745.5:92800,touch?62089.2:62083.7,Math.atan2(60,-6.11),0x46688b);
    car.unlocked=true;fuel.fill(car,Infinity);parked.push(car);
    const dx=touch ? 4.1 : -.7,dz=touch ? 0 : -5.4;
    probe.place(x+dx,z+dz);
    player.heading=Math.atan2(dx,dz);
    const deer=probe.deer=world.wildlife.add({...spot,id:'c77309112',species:touch?'hare':'roe',heading:.12,scale:1});
    if(!deer)throw Error('Wildlife capacity');
    footCombat.arms.refillSlot(3);footCombat.select(3,player,input);
    const aim=camera.clone();
    aim.position.set(player.pos.x,player.y+1.4,player.pos.z);
    aim.lookAt(x,y+(touch ? .204 : .568),z);aim.updateMatrixWorld(true);
    footCombat.fire(player,aim,0);
    if(!deer.dead)throw Error('Shot blocked by '+footCombat.stats.last?.kind);
    return {spot,shop:probe.shop().e.door,hunted:footCombat.stats.hunted,hit:footCombat.stats.last};
  },touch));
  await wait(()=>probe.live() && probe.deer.rest);
  await walk(await page.evaluate(touch=>touch?[probe.deer.x+1.05,probe.deer.z]:[probe.deer.x-.1,probe.deer.z-1.05],touch));
  await expect(touch ? 'Vzít do rukou' : 'Vzít na ramena');
  await page.evaluate(()=>{probe.angle=[2.93,1.6,2.1];});
  await shot('01-les');
  await page.evaluate(()=>{
    const p=probe;
    const stream=p.backend.canvas.captureStream(24);
    p.parts=[];
    p.rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:4100000});
    p.rec.ondataavailable=ev=>p.parts.push(ev.data);
    p.rec.start();
  });
  await press();
  await wait(()=>__atc.player.huntLoad && __atc.player._cit.parts.body.position.y<-.31);
  await shot('02-uchop');
  await expect('Odložit');
  assert.equal(await page.evaluate(()=>__atc.footCombat.armed),false);
  const palms=await page.evaluate(()=>{
    const v=__atc.camera.position.clone(), j=__atc.player._cit.parts;
    const b=probe.deer.root.children.find(c=>c.isSkinnedMesh).skeleton.bones;
    return ['L','R'].map((sd,i)=>{
      const n=10+6*i;
      const shin=probe.deer.species==='hare' ? b[0].getWorldPosition(v) : b[n].localToWorld(v.copy(b[n+1].position).multiplyScalar(.84));
      const hand=j['hand'+sd].localToWorld(v.clone().set(0,-.061,0));
      return {sd,gap:hand.distanceTo(shin),local:__atc.player.mesh.worldToLocal(hand)};
    });
  });
  log('Grip',palms);
  assert.ok(palms.every(p=>p.gap<(touch ? .15 : .075)));
  if(touch) {
    await page.evaluate(()=>{probe.angle=[-2.1,1.34,1.64];probe.pickFrame=probe.frames;});
    await shot('03-zajic');
    await wait(()=>__atc.player.huntLoad && probe.live() && probe.frames>probe.pickFrame+12);
    await press();await expect('Vzít do rukou');
    await page.waitForTimeout(360);
    await press();await expect('Odložit');
  } else await shot('03-ramena');
  await page.evaluate(()=>{probe.angle=[2.78,1.37,-2.28];});
  await walk(await page.evaluate(()=>probe.byCar(0,3.25)));
  const stride=await page.evaluate(()=>probe.stride);
  log('Stride',stride);
  assert.ok(stride>.38);
  await expect('Otevřít kufr');
  await page.evaluate(()=>{probe.angle=[3.35,1.86,-2.15];});
  await press();await expect('Naložit');
  await shot('04-otevreno');
  if(touch) {
    // Decline to load, leave the same hare in hand all the way to the shop.
    await press('KeyF');await expect('Otevřít kufr');
    await saveClip();
    assert.ok(await page.evaluate(()=>probe.deer.root.parent===__atc.scene && !!__atc.player.huntLoad));
    await page.evaluate(()=>{probe.angle=null;});
  } else {
    await press();await expect('Vyložit');
    await shot('05-nalozeno');
    await press('KeyF');await expect('Otevřít kufr');
    await saveClip();
    assert.ok(await page.evaluate(()=>!probe.deer.root.visible && !__atc.player.huntLoad));
    await page.evaluate(()=>{probe.angle=null;});
    await walk(await page.evaluate(()=>probe.byCar(-1.72,3.12)));
    await walk(await page.evaluate(()=>probe.byCar(-1.65,-.4)));
    await expect('nastoupit');
    await press();await wait(()=>__atc.game.car===probe.car && !__atc.player.doorAnim);
    if(await page.evaluate(()=>probe.car.ignition==='off'))await page.keyboard.press('f',{delay:700});
    await wait(()=>probe.car.ignition==='running');
    await page.keyboard.down('KeyW');
    try {await wait(()=>probe.car.x<92757);} finally {await page.keyboard.up('KeyW');}
    await page.keyboard.down('KeyS');
    try {await wait(()=>Math.abs(probe.car.speed)<.08);} finally {await page.keyboard.up('KeyS');}
    log('Drive',await page.evaluate(()=>probe.state()));
    await shot('06-jizda');
    await press();await wait(()=>!__atc.player.inCar && !__atc.player.exiting && !__atc.player.doorAnim);
    await walk(await page.evaluate(()=>probe.byCar(-1.74,3.22)));
    await walk(await page.evaluate(()=>probe.byCar(0,3.21)));
    await expect('Otevřít kufr');await press();await expect('Vyložit');
    await press();await expect('Naložit');
    assert.ok(await page.evaluate(()=>probe.deer.root.visible && probe.deer.root.parent===__atc.scene && !!__atc.player.huntLoad));
    await press('KeyF');await expect('Otevřít kufr');
  }
  await walk(await page.evaluate(()=>probe.byCar(1.66,3.27)));
  await walk(await page.evaluate(()=>probe.byCar(1.66,-1.7)));
  await walk(await page.evaluate(()=>{
    const {door,nx,nz}=probe.shop().e;
    return [door[0]+nx*1.35,door[1]+nz*1.35];
  }));
  await expect('Výkup zvěře');await shot('07-reznictvi');
  await press();await wait(()=>probe.visit?.includes('U zajíčků'));
  await page.keyboard.down('KeyW');
  try {await expect('Prodat');} finally {await page.keyboard.up('KeyW');}
  await shot('08-pult');
  const before=await page.evaluate(()=>__atc.wallet.money());
  await press();await expect('Vyplaceno');
  await wait(v=>document.querySelector('#money .mn-val').textContent.replace(/\D/g,'')===String(v),before+payout);
  await shot('09-vyplaceno');
  await press();await wait(()=>!probe.visit);
  if(!touch) {
    // Both hands and the boot are empty. The lid must still work, and
    // revisiting the car must not bring back the sold animal.
    await walk(await page.evaluate(()=>probe.byCar(1.66,-1.7)));
    await walk(await page.evaluate(()=>probe.byCar(1.66,3.27)));
    await walk(await page.evaluate(()=>probe.byCar(0,3.21)));
    await expect('Otevřít kufr');await press();await expect('Zavřít kufr');
    assert.equal(await page.evaluate(()=>probe.hint()),'E Zavřít kufr');
    await page.evaluate(()=>{probe.angle=[3.35,1.86,-2.15];});
    await shot('10-prazdny-kufr');
    await press();await expect('Otevřít kufr');
  }
  const end=await page.evaluate(()=>({balance:__atc.wallet.money(),removed:!probe.deer.root.parent,
    noWeapon:!__atc.footCombat.armed,noCarry:!__atc.player.huntLoad,active:probe.live()}));
  log('Done',end);
  assert.deepEqual(end,{balance:before+payout,removed:true,noWeapon:true,noCarry:true,active:true});
}
