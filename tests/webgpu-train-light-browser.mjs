// Offline test account, one real game page. Run under atc-heavy with CAPTURE_DIR.
// Stage each service at the same platform. Use the actual door, seat controller,
// day preview, first-person camera and WebGPU canvas throughout.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
if (dir) await mkdir(dir,{recursive:true});
let server,browser,page;
const errors = [];
const wait = (fn,timeout=30000) => page.waitForFunction(fn,null,{timeout});
async function active() {
  const vendor = await page.evaluate(() => {
    const canvas = document.getElementById('atc-webgpu');
    if (window.__atc?.graphicsApi!=='webgpu' || !canvas?.getClientRects().length) return;
    const d = canvas.getContext('webgpu')?.getConfiguration()?.device;
    if (d instanceof GPUDevice) return d.adapterInfo.vendor || 'WebGPU';
  });
  assert.ok(vendor,'Expected an active WebGPU device');
  return vendor;
}
// Sample the rendered frame of the Bee 238. The window used to clip to
// white while the vestibule and table were as dark as the exterior paint.
async function checkNight(view,jpeg) {
  const areas = {
    platform:[[350,211,130,16,45,210,'window'],[100,205,125,109,0,50,'paint']],
    aisle:[[172,199,129,92,75,235,'partition']],
    seat:[[394,424,178,50,75,235,'table']],
  }[view];
  const levels=await page.evaluate(async ({buffer,areas})=>{
    const bytes=Uint8Array.from(atob(buffer),c=>c.charCodeAt(0));
    const shot=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
    const ctx=new OffscreenCanvas(shot.width,shot.height).getContext('2d',{willReadFrequently:true});
    ctx.drawImage(shot,0,0);
    shot.close();
    return areas.map(([x,y,w,h])=>{
      const {data}=ctx.getImageData(x,y,w,h);
      let total=0;
      for(let i=0;i<data.length;i+=4) total+=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
      return total/(w*h);
    });
  },{buffer:jpeg.toString('base64'),areas});
  for(const [i,value] of levels.entries()) {
    const [,,,,lo,hi,label]=areas[i];
    assert.ok(value>=lo && value<=hi,`Night ${label}: ${value.toFixed(1)} outside ${lo}–${hi}`);
  }
}
async function photograph(view,day) {
  await page.evaluate(({day,view})=>{
    const {clock,f,u,side} = window.railTest;
    clock.setDevTime(day ? 12 : 0,0);
    clock.pauseDevTime(true);
    const {input,cam} = __atc;
    const forward = Math.atan2(f.c,f.s);
    const sitting = view!=='platform' && view!=='aisle';
    const yaw = view==='platform' ? forward-side*1.17 :
      sitting ? forward+.18 : forward+(u<0 ? Math.PI : 0);
    const sens = input.locked ? .0026 : .004;
    input.dragX = (cam().camYaw-yaw)/sens;
    input.dragY = ((sitting ? .26 : .16)-cam().camPitch)/sens;
  },{day,view});
  await page.waitForFunction(day=>day ? __atc.sky.nightK<.01 : __atc.sky.nightK>.99,day);
  await page.evaluate(async () => {
    for(let i=0;i<10;i++) await new Promise(requestAnimationFrame);
  });
  await active();
  const data = await page.evaluate(()=>{
    const {camera,trains,sky,cam,player,settings}=__atc;
    const {f,t,deck,i}=window.railTest;
    return {family:t.family??'local',id:t.id,car:i,coach:f.spec?.type,stop:t.stopName,next:t.nextStopName,
      aboard:trains.riding===t,seated:trains.seated,first:cam().armFoot,night:sky.nightK,preset:settings.preset,speed:t.speed,
      eye:deck.toLocal(f,camera.position.x,camera.position.z),y:camera.position.y-f.y,
      at:deck.toLocal(f,player.pos.x,player.pos.z),yaw:cam().camYaw,
      riders:t.cars[i].coach.model.children.filter(o=>o.isCitizen).length};
  });
  console.log(view,JSON.stringify(data));
  assert.equal(data.aboard,view!=='platform');
  assert.equal(data.seated,view!=='platform' && view!=='aisle');
  assert.equal(data.preset,'medium');
  if(view==='moving') assert.ok(data.speed>0);
  if(view==='arrival') assert.equal(data.stop,'Přelouč');
  assert.ok(data.first);
  const check=data.coach==='Bee 238' && !day && ['platform','aisle','seat'].includes(view);
  if(dir || check) {
    const path=dir ? join(dir,[data.family,view,day?'day':'night'].join('-')+'.jpg') : undefined;
    const jpeg=await page.screenshot({path,type:'jpeg',quality:90});
    if(check) await checkNight(view,jpeg);
  }
}
async function stage(family) {
  const staged=await page.evaluate(async family=>{
    const {trains,player,tickets}=__atc;
    const {Express}=await import('/js/express.js');
    const {service}=await import('/js/railops/services.js');
    const deck=await import('/js/traindeck.js');
    const clock=await import('/js/worldclock.js');
    const express=new Express(trains,trains.city,player);
    const {R,st}=express._origin();
    trains.eject();
    for(const old of [...trains.trains]) trains._remove(old);
    trains._spawnT=600;
    // Passenger appearance is seeded by the train number. Keep the same
    // reference commuters even if more background trains spawned on load.
    const seed={rychlik:4,regiojet:5,local:7}[family];
    if(seed!==undefined) trains._tid=seed;
    const now=clock.worldT();
    express._spawn(R,st,now+180,now,player.pos);
    const dir=express.train.dir;
    let t=express.train;
    if(family!=='rychlik'){
      trains._remove(t);
      t=trains._spawn(R,st.s,dir,3,family==='local'?{flip:0}:service(family,false));
    }
    t.s=trains.stopS(t,st);
    trains._halt(t,st,t.dwellFor?.(st)??180);
    trains._place(t,0);
    trains._doors(t,0);
    const i=family==='local'?1:t.frames.findIndex((f,j)=>j>=(family==='regiojet'?2:4) && f.spec.role==='saloon' && f.enabled?.some(Boolean));
    if(i<0) throw Error('No enabled saloon door for '+family);
    const f=t.frames[i],side=f.side||-1;
    if(family==='rychlik' && f.spec.type!=='Bee 238') throw Error('Expected the Bee 238 reference coach');
    const u=f.spec?.doors[f.enabled.lastIndexOf(true)]??14;
    const p=deck.toWorld(f,u-Math.sign(u)*2.5,side*4.4);
    Object.assign(player.pos,p);
    player.y=f.y;
    player.vy=0;
    if (!tickets.buy(t.express ? 'r' : 'os').ok) throw Error('Ticket purchase failed for '+family);
    window.railTest={deck,clock,t,i,f,u,side};
    return {family,i,u,side,mode:tickets.fareMode(),allowed:trains._mayBoard(t)};
  },family);
  console.log('Platform',staged);
  assert.ok(staged.allowed);
  await page.evaluate(async()=>{for(let i=0;i<18;i++)await new Promise(requestAnimationFrame);});
  if(!(await page.evaluate(()=>__atc.cam().armFoot))) await page.keyboard.press('c');
  await wait(()=>__atc.cam().armFoot);
}
async function walk(seat) {
  await page.evaluate(seat=>{
    const {player}=__atc;
    const {f,u,side,deck}=window.railTest;
    const target=f.spec?.seats[4]??3;
    const path=seat?[deck.toWorld(f,target,0)]:[deck.toWorld(f,u,3.4*side),deck.toWorld(f,u,0)];
    const update=player.update;
    window.railTest.walking=true;
    player.update=function(dt,options){
      const dx=path[0].x-this.pos.x,dz=path[0].z-this.pos.z,d=Math.hypot(dx,dz);
      if(d<.16) path.shift();
      if(!path.length){
        player.update=update;
        window.railTest.walking=false;
        return update.call(this,dt,options);
      }
      const input={keys:new Set(),moveX:0,moveZ:-Math.min(1,d)};
      return update.call(this,dt,{...options,input,camYaw:Math.atan2(-dx,-dz)});
    };
  },seat);
  await wait(()=>!railTest.walking && __atc.trains.riding===railTest.t,40000);
  if(seat){
    await wait(()=>__atc.trains.seatAction==='sit');
    await page.keyboard.press('e');
    await wait(()=>__atc.trains.seated);
  }
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:5672,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1088,height:612}});
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack?.slice(0,400));});
  page.on('console',m=>{if(/GPUValidationError|WebGPU:|shader error|Error while parsing WGSL/i.test(m.text())){
    errors.push(m.text().slice(0,600));console.error(errors.at(-1));
  }});
  await page.routeWebSocket('**/*',ws=>ws.close());
  const uid='rail-light-test';
  const state={v:3,money:850,played:220,savedAt:10,look:'1-m01-m01',
    freeCharacter:{name:'Test světel',realistic:true},pos:{x:132,z:-75.65,h:1.55},
    welcome:{v:1,phase:'life'}};
  await page.route('**/*',route=>{
    const req=route.request(),u=req.url();
    if(u===url+'account/profile')return route.fulfill({json:{uid,email:'fixture@example.invalid',
      premiumBilling:'test',saves:{'atc-save-free':{revision:crypto.randomUUID(),state}}}});
    if(u===url+'account/premium/status')return route.fulfill({json:{uid,mode:'test',plan:'monthly',
      active:true,serverTime:Date.now(),expiresAt:Date.now()+600000}});
    if(u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if(!u.startsWith(url)||u.includes('/local-assets/')||!['HEAD','GET'].includes(req.method()))return route.abort();
    return route.continue();
  });
  // Synthetic passenger account above, no saved games on the test device.
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',mouseLook:false,preset:'medium',
      season:'summer',weather:'clear',volume:0,chatVoice:false,v:2}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  await page.locator('.fp-go:enabled').first().click();
  console.log('Loading Pardubice',new Date());
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && document.querySelector('#atc-webgpu')?.clientWidth,180000);
  console.log('Active WebGPU',await active());
  await wait(()=>__atc.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady() && __atc.player.grounded,180000);
  await active();
  const families=(process.env.FAMILIES??'rychlik,regiojet,local').split(',');
  if(process.env.ARRIVAL) families.sort((a,b)=>Number(a==='rychlik')-Number(b==='rychlik'));
  for(const family of families){
    await stage(family);
    for(const view of ['platform','aisle','seat']){
      if(view!=='platform') await walk(view==='seat');
      await photograph(view,false);
      await photograph(view,true);
    }
    if(family==='rychlik'){
      await page.evaluate(()=>{railTest.t.dwellT=.8;});
      await wait(()=>railTest.t.speed>1 && !railTest.t.halted);
      await photograph('moving',false);
      if(process.env.ARRIVAL){
        await page.keyboard.press('n');
        await wait(()=>railTest.t.stopName==='Přelouč' && railTest.t.closed===0,120000);
        await photograph('arrival',false);
        break;
      }
    }
  }
  assert.deepEqual(errors,[]);
} catch(error) {
  if(page && await active().catch(()=>false)) console.error(await page.evaluate(()=>({
    at:__atc.trains?._at,pos:__atc.player?.pos,cam:__atc.cam(),time:__atc.tod,mode:__atc.game.mode,
    local:window.railTest?.deck.toLocal(railTest.f,__atc.player.pos.x,__atc.player.pos.z),
    ready:__atc.career.welcomeReady(),overlay:!!document.getElementById('enter-overlay'),
    hint:document.querySelector('.kb-objective')?.textContent,
  })));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
