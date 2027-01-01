// One isolated offline profile. Check the real story host, camera, clips,
// the optional transfer and the three physical trucks. A route test covers
// continuous driving, here the fixture moves between interaction points.
import { createServer } from 'vite';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { BERANKA, keysAt, start } from '../js/welcome/story/m8/road.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.env.CAPTURE_DIR;
const errors=[];
let server, browser, page;
async function gpu() {
  assert.ok(await page.evaluate(()=>window.__atc?.graphicsApi==='webgpu' &&
    !!document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device),
    'Active WebGPU required');
}
async function inspect(name) {
  await gpu();
  console.log(name,await page.evaluate(()=>({
    hint:document.querySelector('.kb-objective')?.textContent,
    line:document.querySelector('.kb-subtitle')?.textContent,
    pos:__atc.player.pos, marker:m8.host.marker?.label, voices:window.heard,
  })));
  if (dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:80,timeout:14000});
}
const wait=(fn,timeout=32000)=>page.waitForFunction(fn,null,{timeout});
try {
  if(dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5568,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'m8-fixture',transform(code,id) {
      if(id.endsWith('/js/audio.js')) return code.replace('started?.(ctx, buffer.duration);',
        "if(name.startsWith('dubina/m8/')) window.heard.push(name.split('/').pop()); started?.(ctx, buffer.duration);");
      if(id.endsWith('/js/main.js')) return code+'\nwindow.missionHost=()=>welcome;';
      if(id.endsWith('/js/welcome/story/m8/mission.js'))
        return code.replace('try { set.prepare(); }',
          'window.m8={ctx,host:missionHost(),read:()=>({stage,bait,convoy,selected,age,shoulder,warpFailed})};try { set.prepare(); }');
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1080,height:620}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,400));});
  page.on('console',m=>{ if (/\[welcome\]|GPUValidationError/.test(m.text())) {errors.push(m.text());console.error(m.text().slice(0,280));} });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.includes('/local-assets/') || u.includes('/assets/loading/')) return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    return u.startsWith(url) ? r.continue() : r.abort();
  });
  await page.addInitScript(start=>{
    if (sessionStorage.getItem('prepared')) return;
    sessionStorage.setItem('prepared','1');
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',
      season:'summer',weather:'clear',volume:.45,chatVoice:true,v:2}));
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2500,played:460,savedAt:10,
      look:'1-m01-m01',freeCharacter:{name:'Mise Osm',initial:true},
      welcome:{v:1,revision:'m8',phase:'life',kuba:{outcome:'delivered'},next:{completed:true,passed:true,story:{through:7}}},
      pos:start,car:{kind:'octavia',x:142,z:-75.5,h:1.55,color:0x2061aa,fuel:40}}));
  },start);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:60000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:65000});
  const profile=page.getByRole('button',{name:'Mise Osm',exact:true});
  if (await profile.isVisible()) await profile.click();
  await page.locator('.fp-go:visible').or(page.getByRole('button',{name:'Pokračovat, kde jsem skončil'})).first().click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady() && __atc.career.debug.garage.car?.owned,200000);
  await gpu();
  console.log('WebGPU active');
  assert.equal(await page.evaluate(async()=>{
    window.heard=[];
    return missionHost().campaign()?.continuation?.select(8);
  }),true);
  await wait(()=>window.m8?.read().bait && document.querySelector('.kb-subtitle'));
  await page.waitForTimeout(600);
  await inspect('vasek');
  await wait(()=>document.querySelector('.kb-subtitle')?.textContent.includes('Čtyřicet'));
  await page.waitForTimeout(280);
  await inspect('glass');
  await wait(()=>m8.read().stage==='arm');
  await page.evaluate(()=>{
    const {ctx}=m8, {bait}=m8.read();
    window.place=(x,z)=>{
      Object.assign(ctx.player.pos,{x,z});
      Object.assign(ctx.player,{y:ctx.world.walkY(x,z),vy:0,grounded:true});
      ctx.camReset();
    };
    place(bait.x,bait.z-1.6);
  });
  await page.keyboard.press('e');
  await wait(()=>m8.read().stage==='armed',10000);
  await page.evaluate(()=>{
    const {ctx}=m8, car=window.owned=__atc.career.debug.garage.car;
    ctx.player.setInCar(car);
    ctx.game.car=car;
  });
  await wait(()=>m8.read().stage==='gps');
  await inspect('gps');
  assert.equal(await page.evaluate(()=>m8.host.use()),true);
  await wait(()=>owned.x < -72000 || m8.read().warpFailed,85000);
  assert.ok(await page.evaluate(()=>owned.x < -72000),'Transfer did not finish');
  await wait(()=>m8.read().stage==='gps' && m8.host.marker);
  await page.waitForTimeout(2900);
  await inspect('d11');
  await page.evaluate(({x,z})=>{
    const {ctx}=m8;
    Object.assign(owned,{x,z,y:ctx.world.surfaceY(x,z).y,speed:0});
    Object.assign(ctx.player.pos,{x,z});
  },BERANKA);
  await wait(()=>m8.read().stage==='inspect');
  await page.evaluate(()=>m8.ctx.storyCars.exitCar());
  await wait(()=>m8.ctx.active && !m8.ctx.player.inCar && heard.includes('keys') && !document.querySelector('.kb-subtitle'),50000);
  const keys=await page.evaluate(()=>m8.read().convoy.map(row=>row.bay));
  assert.equal(keys.length,3);
  for(const n of [74,47]) {
    const {x,z}=keysAt(keys.find(b=>b.number===n));
    await page.evaluate(({x,z})=>place(x+1.15,z-1.25),{x,z});
    await page.waitForFunction(n=>document.querySelector('.kb-objective')?.textContent.includes('č. '+n),n);
    await page.keyboard.press('e');
    await wait(()=>document.querySelector('.kb-subtitle'));
    await inspect('key-'+n);
    await wait(()=>!document.querySelector('.kb-subtitle'));
  }
  assert.equal(await page.evaluate(()=>m8.read().stage),'ready');
  assert.ok(await page.evaluate(()=>{
    const {ctx,host}=m8;
    const trucks=m8.read().convoy.map(r=>r.car);
    host.campaign().continuation.cancel();
    return trucks.every(c=>!ctx.vehicles.cars.has(c) && !ctx.parked.includes(c) && !c.mesh.parent) &&
      __atc.career.debug.garage.car===owned && !document.querySelector('.kb-objective') &&
      heard.includes('plates') && heard.includes('keys');
  }));
  assert.deepEqual(errors,[]);
  console.log('WebGPU station, voice playback, cut, truck choice and cleanup passed');
} catch(error) {
  if(page && !page.isClosed()) await page.evaluate(()=>({
    status:document.querySelector('#enter-label')?.textContent,
    hud:document.querySelector('.kb-objective')?.textContent,
    stage:window.m8?.read().stage,
    transfer: window.m8 && (()=>{
      const {x,z}=m8.read().shoulder, {city,terrain}=m8.ctx.world;
      return {x,z,roads:city.tileAt(Math.floor(x/city.tile),Math.floor(z/city.tile))?.state,
        height:terrain.ready(x,z),age:m8.read().age,warpFailed:m8.read().warpFailed,
        vehicle:window.owned && [owned.x,owned.z,owned.speed,owned.damage],heard:window.heard};
    })(),
    actions:[...document.querySelectorAll('button')].filter(e=>e.offsetWidth).map(e=>e.textContent.trim().slice(0,45)).slice(0,8),
  })).then(console.log).catch(()=>{});
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
