// One offline WebGPU page. TOUCH=1 exercises the mobile controls. Speed up
// only the crime clock between real door interactions and rendering steps.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const touch = process.env.TOUCH === '1', dir = process.env.CAPTURE_DIR;
const tmp = await mkdtemp(join(tmpdir(),'atc-emergency-'));
const viewport = touch ? {width:844,height:390} : {width:1280,height:720};
let server, browser, page;
const errors=[];
const wait = (fn,timeout=30000)=>page.waitForFunction(fn,null,{timeout});
const use = ()=>touch ? page.locator('[data-control="KeyE"]').tap() : page.keyboard.press('e');

async function enter() {
  await page.evaluate(()=>{
    checkGPU();
    const {player,world}=__atc;
    const x=target.x-1.6*Math.cos(target.heading), z=target.z+1.6*Math.sin(target.heading);
    Object.assign(player.pos,{x,z});
    Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,grounded:true});
  });
  await wait(()=>__atc.player.grounded);
  await use();
  await wait(()=>__atc.game.car===target && !__atc.player.doorAnim && meter.offsetWidth);
}
async function exit() {
  await use();
  await wait(()=>!__atc.game.car && !__atc.player.exiting && !__atc.player.doorAnim && !meter.offsetWidth);
}
async function snapshot(name,seconds) {
  const expected=await page.evaluate(dt=>{
    checkGPU();
    const {crimeLaw,police}=__atc;
    crimeLaw.update(dt,target,police);
    return crimeLaw.emergency.progress;
  },seconds);
  assert.ok(expected>0 && expected<100);
  await page.waitForFunction(n=>Number(meter.getAttribute('aria-valuenow'))>=n,expected);
  const state=await page.evaluate(()=>{
    checkGPU();
    const box=meter.getBoundingClientRect();
    if (!box.width || box.top<0 || box.right>innerWidth || box.bottom>innerHeight || meter.scrollWidth>box.width+1)
      throw Error('Missing or clipped progress indicator');
    for (const other of document.querySelectorAll(
      '#hud > :not(.touch-controls,#status-hud), #status-hud > :not(#vehicle-suspicion), .touch-controls > *, #atc-gear')) {
      const b=other.getBoundingClientRect();
      if (!b.width || !b.height || getComputedStyle(other).visibility==='hidden') continue;
      if (b.left<box.right && b.right>box.left && b.top<box.bottom && b.bottom>box.top)
        throw Error('Progress indicator overlaps '+(other.id || other.className));
    }
    return {text:meter.innerText,position:[box.x,box.y,box.width,box.height],stars:__atc.wanted.stars()};
  });
  assert.equal(state.stars,0);
  console.log(name,state);
  if (dir) await page.screenshot({path:join(dir,(touch?'touch-':'desktop-')+name+'.png'),
    clip:{x:viewport.width-340,y:0,width:340,height:190}});
}

try {
  server=await createServer({configFile:false,root:process.cwd(),cacheDir:tmp,logLevel:'error',
    resolve:{alias:{three:resolve('libs/three.module.js')}},worker:{format:'es'},
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport,isMobile:touch,hasTouch:touch});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,250));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>r.request().url().startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort());
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,JSON.stringify({
      graphicsApi:'webgpu',preset:'low',v:2,season:'summer',weather:'clear',volume:0,mouseLook:false,
      chatter:false,chatVoice:false,traffic:0,police:0,peds:0}));
    localStorage.setItem('atc-look','1-m01-m01');
    const live={name:'Local',choice:{mode:'single',freeroam:true,realistic:true,start:null}};
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:1292,z:294,heading:0},carry:{devPlace:'Pardubice',live}}));
    window.checkGPU=()=>{
      const device=document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || device.adapterInfo.isFallbackAdapter!==false)
        throw Error('Hardware WebGPU is required');
      return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play',180000);
  console.log('GPU',await page.evaluate(()=>checkGPU()));
  await wait(()=>__atc.world.ready(__atc.player.pos) && !document.getElementById('enter-overlay') &&
    __atc.parked.some(c=>c.stationPatrol),65000);
  assert.equal(await page.evaluate(()=>{
    checkGPU();
    window.meter=document.getElementById('vehicle-suspicion');
    window.target=__atc.parked.filter(c=>c.stationPatrol).sort((a,b)=>b.x-a.x)[0];
    target._lockDraw=0; // the unlocked-door draw, not a previously taken car
    return document.documentElement.classList.contains('mobile');
  }),touch);
  await enter();
  await snapshot('station',65);
  await exit();
  await enter();
  assert.ok(await page.evaluate(()=>__atc.crimeLaw.emergency.progress>=54));
  await exit();
  await page.evaluate(()=>{
    checkGPU();
    const {ambulance,world}=__atc;
    const car=window.target=ambulance._van(1292,294,0);
    car.y=world.walkY(car.x,car.z);
    car.mesh.position.set(car.x,car.y,car.z);
    ambulance.abandon({car});
    ambulance._sync();
  });
  await enter();
  await snapshot('ambulance',115);
  await page.evaluate(()=>__atc.crimeLaw.update(36,target,__atc.police));
  await wait(()=>__atc.wanted.stars()===1 && !meter.offsetWidth && document.getElementById('wanted').offsetWidth);
  assert.deepEqual(await page.evaluate(()=>{
    checkGPU();
    const e=__atc.wanted.lastStarEvent();
    return [e.reason,e.source,__atc.wanted.heat(),__atc.police.tier?.stars];
  }),['kradez','call',24,1]);
  assert.deepEqual(errors,[]);
  console.log('PASS',touch?'touch':'desktop','station, re-entry, ambulance and dispatch');
} catch (error) {
  console.error(error,errors.slice(0,3));
  if (page) console.error(await page.evaluate(()=>[window.__atc?.graphicsApi,window.__atc?.game.mode,
    window.__atc?.player?.boarding?.phase,window.__atc?.wanted?.stars(),window.meter?.outerHTML,
    document.getElementById('action-hint')?.innerText]).catch(()=>null));
  process.exitCode=1;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close();
  await server?.close();
  await rm(tmp,{recursive:true,force:true});
}
