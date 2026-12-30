// One offline guest. Real WebGPU game loop, deterministic police trigger
// and a simulated incoming packet through the regular PvP receiver.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { wavBytes } from '../dev/render-car-audio.mjs';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.env.CAPTURE_DIR;
const errors=[];
let page, server, browser;
const wait = fn=>page.waitForFunction(fn,null,{timeout:120000});
const button = name=>page.getByRole('button',{name,exact:true});

async function shoot(expected, {vest=0, mute=false, fatal=false}={}) {
  const result = await page.evaluate(async ({expected,vest,mute,fatal})=>{
    checkGPU();
    const {vitals,police,player,game,scene,settings,camera}=__atc;
    const gun=police.gunfire, car=game.car;
    const oldVolume=settings.volume, oldRandom=gun.rnd;
    const p=car ?? player.pos, y=car?.y ?? player.y;
    const target=car ? {car} : {foot:true,x:p.x,y,z:p.z};
    const right=camera.position.clone().set(1,0,0).applyQuaternion(camera.quaternion);
    if (vest) vitals.addArmour(vest);
    if (fatal) vitals.damage(vitals.hp()-2);
    if (mute) settings.volume=0;
    const hp=vitals.hp(), armor=vitals.armour();
    let kind, draws=[.25,.25,.25,.25,expected==='car' ? .92 : .25];
    let receive;
    if (expected==='pvp') {
      const {RoomPvp}=await import('/js/room-pvp.js');
      const {hearShot}=await import('/js/room-combat.js');
      const acks=[], x=p.x+right.x*3, z=p.z+right.z*3;
      const remote={x,z,state:{joined:1,pvp:5000,gun:[1],x,y,z}};
      const net={online:true,uid:'b',remotes:new Map([['a',remote]]),
        net:{code:'realistic',joined:2,sendEvent:ev=>acks.push(ev)}};
      const room=new RoomPvp(net,__atc.footCombat,vitals,()=>true,()=>5000);
      room.feedback=gun.feedback;
      const start=[x,y+1.4,z], end=[p.x+right.x*.18,y+1.22,p.z+right.z*.18];
      const ev={from:'a',slot:1,start,end,pvp:{id:1,world:'realistic',joined:1,
        target:'b',entered:2,time:5000,sample:room.sample(player),zone:'body',origin:start}};
      receive=()=>{
        if (!room.receive(ev,player) || room.receive(ev,player) || acks.length!==1)
          throw Error('Expected one accepted shot and one rejected duplicate');
        hearShot(ev,remote,__atc.footCombat,player);
        return 'pvp';
      };
    }
    gun.rnd=()=>draws.shift()??.25;
    const surface=gun.fx.surface, original=surface.impact, materials=[];
    surface.impact=function(hit,melee) {
      materials.push(hit.material);
      return original.call(this,hit,melee);
    };
    window.takes=[];
    try {
      kind=receive ? receive() : gun.shoot(p.x+right.x*3,y+(car?.mesh ? .76 : 1.4),p.z+right.z*3,target,false);
    } finally { gun.rnd=oldRandom; settings.volume=oldVolume; }
    const sounds=takes;
    window.takes=null;
    const mesh=scene.getObjectByName('Player hit drops');
    let count=0;
    if (mesh) mesh.onBeforeRender=()=>{ count=mesh.count; };
    for(let i=0;i<2;i++) await new Promise(requestAnimationFrame);
    checkGPU();
    surface.impact=original;
    if (mesh) delete mesh.onBeforeRender;
    const arcs=[...document.querySelectorAll('#hud .hit-direction')];
    const box=arcs[0]?.getBoundingClientRect();
    return {api:__atc.graphicsApi,kind,damage:hp-vitals.hp(),armor:armor-vitals.armour(),down:vitals.down(),
      count,arcs:arcs.length,right:!!box && box.left>innerWidth*.7 && getComputedStyle(arcs[0]).visibility==='visible',
      fp:!!(__atc.cam().armFoot || __atc.cam().fpView), sounds, materials};
  },{expected,vest,mute,fatal});
  console.log(result);
  assert.equal(result.kind,expected);
  const injury=expected!=='car';
  assert.equal(result.arcs,Number(injury && !fatal));
  assert.equal(result.right,injury && !fatal);
  assert.equal(result.count>0,injury && !vest);
  assert.equal(result.damage>0,injury && !vest);
  if (expected==='pvp') assert.equal(result.damage,34);
  assert.equal(result.armor>0,!!vest);
  assert.equal(result.down,fatal);
  assert.equal(result.sounds.filter(s=>s.impact).length,Number(injury && !mute));
  if (injury && !mute && !vest) {
    const wound=result.sounds.find(s=>s.impact);
    assert.ok(Math.abs(wound.duration-.35)<.0001 && wound.peak<.85 && wound.tail>.1);
  }
  assert.equal(result.sounds.filter(s=>s.legacy).length,0);
  assert.equal(result.materials.length,Number(!injury));
  if (result.count && dir && !fatal)
    await page.screenshot({path:dir+'/'+expected+(result.fp?'-first':'-third')+'.jpg',quality:90});
  return result;
}

async function clear() {
  await wait(()=>!document.querySelector('.hit-direction') &&
    !__atc.scene.getObjectByName('Player hit drops')?.visible);
}

// Use the real police scatter and car trace. Aim through the centre of the
// windscreen with a different penetration roll for the second hit.
async function windscreen(stage) {
  const result=await page.evaluate(async stage=>{
    checkGPU();
    const {CAR_CY,aimSigma}=await import('/js/policetune.js');
    const {game,police,vitals}=__atc, car=game.car, gun=police.gunfire;
    const {x,y,z,heading:h}=car, hp=vitals.hp(), before=car.damage??0;
    const distance=Math.hypot(6,1.42-CAR_CY);
    const sig=Math.max(aimSigma(false,0),.7/distance);
    const pitch=(Math.atan2(1.16-1.42,6)-Math.atan2(CAR_CY-1.42,6))/sig;
    const draws=[.25,.25,Math.exp(-pitch*pitch/2),0,stage===2?.1:.9,.25];
    const old=gun.rnd, fx=gun.fx.surface, impact=fx.impact, calls=[];
    gun.rnd=()=>draws.shift()??.25;
    fx.impact=function(hit,melee) {
      calls.push([hit.material,hit.paneStage,hit.pane?.key]);
      return impact.call(this,hit,melee);
    };
    let kind;
    try {
      kind=gun.shoot(x-6*Math.sin(h),y+1.42,z-6*Math.cos(h),{car},false);
      for (let i=0;i<10 && !calls.length;i++) await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    } finally {gun.rnd=old;fx.impact=impact;}
    checkGPU();
    const key=calls[0]?.[2];
    return {kind,calls,loss:hp-vitals.hp(),damage:car.damage-before,
      hits:car.panes?.[key]?.hits.length,cracks:car.glassMarks?.get(key)?.length??0,
      edge:!!car.mesh.getObjectByName('Broken glass'),rain:car.mesh.getObjectByName('Driver rain')?.visible};
  },stage);
  console.log('Windscreen',stage,result);
  assert.equal(result.kind,stage===2?'cabin':'car');
  assert.deepEqual(result.calls,[['glass',stage,'0/1']]);
  assert.equal(result.hits,stage);
  // The pane shares each hit between the near and far meshes.
  assert.equal(result.cracks,stage===3?0:2*stage);
  assert.equal(result.edge,stage===3);
  assert.equal(result.rain,stage<3);
  assert.equal(result.loss,stage===2?7:0);
  assert.ok(Math.abs(result.damage-.012)<1e-6);
  if (dir) await page.screenshot({path:dir+'/windscreen-'+stage+'.jpg',quality:92});
}

try {
  if (dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5547,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page=await browser.newPage({viewport:{width:1152,height:720},serviceWorkers:'block'});
  page.setDefaultTimeout(75000);
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(), u=req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || req.method()!=='GET' || /\/(api|local-assets|assets\/(loading|music|radio))\//.test(u))
      return route.abort();
    return route.continue();
  });
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,320));});
  page.on('console',m=>{ if (/WebGPU:|GPUValidationError/.test(m.text())) console.log(m.text().slice(0,320)); });
  await page.addInitScript(capture=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    if (capture) window.impactTakes=[];
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'low',mouseLook:false,
      season:'summer',weather:'clear',volume:.6,v:2}));
    localStorage.setItem('atc-look','1-m06-m06');
    window.checkGPU=()=>{
      const surface=document.querySelector('#atc-webgpu');
      if (__atc.graphicsApi!=='webgpu' || !surface?.width || !surface.height || !surface.clientWidth ||
          !surface.getContext('webgpu')?.getConfiguration()?.device)
        throw Error('No active WebGPU surface');
    };
    // Measure the actual Web Audio signal before the browser output mute.
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args) {
      if (window.takes && this.buffer) {
        const duration=this.buffer.duration;
        const impact=((duration>=.135 && duration<.191)||Math.abs(duration-.35)<.0001) && args.length===0;
        const legacy=args[2]===.3;
        if (impact || legacy) {
          const peak=this.buffer.getChannelData(0).reduce((a,b)=>Math.max(a,Math.abs(b)),0);
          const rate=this.buffer.sampleRate;
          const tail=this.buffer.getChannelData(0).subarray(.1*rate,.2*rate);
          if (peak>0) takes.push({impact,legacy,duration,peak,tail:Math.sqrt(tail.reduce((s,x)=>s+x*x,0)/tail.length)});
          if (impact && capture) impactTakes.push([this.buffer.sampleRate,Array.from(this.buffer.getChannelData(0))]);
        }
      }
      return start.apply(this,args);
    };
  },!!dir);
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded'});
  await button('Město a pravidla').click();
  await page.locator('.atc-cities input').check();
  await button('Brno').click();
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && document.querySelector('#atc-webgpu')?.clientWidth &&
    __atc.game.mode==='play' && !document.getElementById('enter-overlay'));
  await page.evaluate(()=>checkGPU());
  console.log('WebGPU active');
  await page.evaluate(async()=>{
    const {cachedSound}=await import('/js/audio.js');
    window.woundReady=()=>cachedSound('player-wounds')!==undefined;
  });
  await wait(()=>woundReady());
  await shoot('foot',{vest:10.25});
  await clear();
  assert.equal((await shoot('foot')).fp,false);
  await page.locator('#atc-gear').evaluate(el=>el.click());
  await clear();
  await page.keyboard.press('Escape');
  await page.keyboard.press('c');
  await wait(()=>__atc.cam().armFoot);
  assert.equal((await shoot('foot',{mute:true})).fp,true);
  await clear();
  await page.keyboard.press('c');
  await wait(()=>!__atc.cam().armFoot);
  await shoot('pvp');
  await clear();
  await page.evaluate(()=>{
    checkGPU();
    const {game,player,parked}=__atc;
    const car=parked.find(c=>c.parkOrigin==='loan' && c.color===0x2061aa &&
      Math.hypot(c.x-player.pos.x,c.z-player.pos.z)<48);
    if (!car) throw Error('Missing local loan car');
    player.setInCar(car);
    game.car=car;
  });
  await wait(()=>__atc.player.inCar && __atc.game.car && !__atc.cam().fpView);
  await shoot('car');
  assert.equal((await shoot('cabin')).fp,false);
  await clear();
  await page.keyboard.press('c');
  await wait(()=>__atc.cam().fpView && __atc.cam().cabin);
  assert.equal((await shoot('cabin')).fp,true);
  await clear();
  await wait(()=>__atc.game.car.mesh.getObjectByName('Driver rain'));
  for (const stage of [1,2,3]) await windscreen(stage);
  await clear();
  await page.keyboard.press('c');
  await wait(()=>!__atc.cam().cabin);
  assert.ok(await page.evaluate(()=>{checkGPU();return !!__atc.game.car.mesh.getObjectByName('Broken glass');}));
  await page.keyboard.press('c');
  await wait(()=>__atc.cam().cabin && __atc.game.car.mesh.getObjectByName('Driver rain')?.visible===false);
  await page.evaluate(async()=>{
    checkGPU();
    const {straighten}=await import('/js/garage.js');
    straighten(__atc.game.car);
  });
  await wait(()=>__atc.game.car.mesh.getObjectByName('Driver rain')?.visible);
  assert.ok(await page.evaluate(()=>!__atc.game.car.panes && !__atc.game.car.mesh.getObjectByName('Broken glass')));
  await shoot('cabin',{fatal:true});
  await wait(()=>!__atc.vitals.down() && __atc.vitals.hp()===100 && !__atc.player.inCar);
  await clear();
  await page.evaluate(()=>checkGPU());
  console.log('Hospital respawn OK');
  if (dir) {
    // Isolated, unprocessed in-game cues: vest, foot, PvP, two cabin hits, lethal.
    const clips=await page.evaluate(()=>impactTakes);
    assert.equal(clips.length,6);
    const rate=clips[0][0], spacing=Math.round(rate*.65);
    const samples=new Float32Array(spacing*clips.length);
    clips.forEach(([,data],i)=>samples.set(data,i*spacing));
    await writeFile(dir+'/impacts.wav',wavBytes([samples],rate));
  }
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.atc-mode.free:enabled').waitFor();
  assert.equal(await page.locator('.hit-direction').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Menu OK');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
