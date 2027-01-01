// One disposable Chrome page. No dev mode, no seeded storage or remote writes.
// Run via atc-heavy, with PLAYWRIGHT_MODULE pointing to playwright-core/index.mjs.
import { createServer } from 'vite';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR, TOUCH, COMPARE } = process.env;
const key = TOUCH ? 'atc-settings-mobile' : 'atc-settings';
const errors = [];
let server, browser, page;
const shot = async name => {
  if (CAPTURE_DIR) await page.screenshot({path:join(CAPTURE_DIR,name+'.jpg'),quality:92,timeout:15000});
};
const wait = (fn,timeout=30000) => page.waitForFunction(fn,null,{timeout});
const saved = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const select = (name,value) => page.locator('#atc-set select[name="'+name+'"]').selectOption(value);
const choice = () => page.locator('#atc-set select[name="preset"]').inputValue();
const close = () => page.keyboard.press('Escape');
async function open() {
  await page.locator('#atc-gear').click();
  await page.locator('#atc-set.atc-open').waitFor();
}
async function state(label) {
  const data = await page.evaluate(k=>{
    const a=window.__atc, canvas=document.getElementById('atc-webgpu');
    if (a.graphicsApi!=='webgpu' || !canvas?.isConnected) throw Error('Active WebGPU required');
    const s=a.settings;
    return {api:a.graphicsApi, phase:a.career.welcome()?.phase, mode:document.querySelector('[name=preset]').value,
      effective:s.preset, shadows:s.shadows, shadowRes:s.shadowRes, width:canvas.width, height:canvas.height,
      scale:s.resScale, fps:a.fps, car:a.game.car?.kind, speed:a.game.car?.speed, traffic:s.traffic,
      estimate:JSON.parse(localStorage.getItem(k+'-quality-estimate'))};
  },key);
  console.log(label,JSON.stringify(data));
  assert.equal(data.traffic,120);
  return data;
}

// Separate render-only comparison AFTER the ordinary drive. Stop simulation
// time in this throwaway tab, still using the real menu and WebGPU queue.
async function compare() {
  const signature = () => page.evaluate(()=>({
    camera:__atc.camera.matrixWorld.toArray(), sun:__atc.sky.sunDir.toArray(), tod:__atc.tod,
    cars:Array.from(__atc.traffic.cars,c=>[c.x,c.z,c.heading]),
  }));
  await page.evaluate(async ()=>{
    const { Clock }=await import('/libs/three.module.js');
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(__atc.tod);
    Clock.prototype.getDelta=()=>0;
  });
  const initial=await signature();
  console.log('Fixed scene',JSON.stringify({...initial,cars:initial.cars.length}));
  for (const [preset,scale] of [['medium','1'],['high','1'],['ultra','1'],['medium','0.75']]) {
    await open();
    await select('resScale',scale);
    await select('preset',preset);
    await close();
    await page.waitForTimeout(2200);
    // Measure submitted frames in a fresh interval. The in-game rolling
    // average could otherwise still include the preceding tier.
    const fps=await page.evaluate(async ()=>{
      const context=document.querySelector('#atc-webgpu').getContext('webgpu');
      const texture=context.getCurrentTexture;
      let n=0;
      const start=performance.now();
      context.getCurrentTexture=function(){n++; return texture.call(this);};
      try {
        await new Promise(resolve=>setTimeout(resolve,4000));
        return Math.round(10000*n/(performance.now()-start))/10;
      } finally { delete context.getCurrentTexture; }
    });
    const name=preset+'-'+scale;
    const result=await state(name);
    assert.equal(result.effective,preset);
    assert.deepEqual(await signature(),initial);
    assert.ok(fps>0);
    console.log('Fixed scene FPS',name,fps);
    await shot(name);
  }
}

try {
  if (CAPTURE_DIR) await mkdir(CAPTURE_DIR,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5499,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true});
  page=await browser.newPage({serviceWorkers:'block',viewport:TOUCH ? {width:844,height:390} : {width:1280,height:720},
    hasTouch:!!TOUCH,isMobile:!!TOUCH});
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack?.slice(0,350));});
  page.on('console',m=>{
    if (m.text().includes('[welcome') || m.text().startsWith('WebGPU:') ||
      m.type()==='error' && !m.text().startsWith('Failed to load resource')) console.log(m.text().slice(0,350));
  });
  await page.route('**/*',route=>{
    const u=route.request().url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    return u.startsWith(url) && ['GET','HEAD'].includes(route.request().method()) ? route.continue() : route.abort();
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:70000});
  await wait(()=>document.getElementById('atc-api-info')?.textContent==='');
  assert.equal(await saved(),null);
  await open();
  assert.equal(await choice(),'auto');
  const note=await page.locator('#atc-quality-status').textContent();
  console.log('Clean menu',note);
  assert.match(note,TOUCH ? /Nízká.*75/ : /Střední.*100/);
  await shot('menu-auto');
  await page.mouse.move(400,200);
  await page.mouse.down();
  await page.mouse.move(15,10);
  await page.mouse.up();
  assert.ok(await page.locator('#atc-set.atc-open').isVisible());
  await page.mouse.click(15,10);
  assert.equal(await page.locator('#atc-set.atc-open').count(),0);
  await page.locator('.atc-welcome').click();
  await wait(()=>{
    if (document.getElementById('atc-api-info')?.textContent.includes('Pokračuje')) throw Error('WebGPU unavailable');
    return window.__atc?.graphicsApi==='webgpu' && document.querySelector('#atc-webgpu') &&
      __atc.game.mode==='play' && document.querySelector('.welcome-film');
  },165000);
  const start=await state('Opening');
  assert.equal(start.estimate,null);
  assert.equal(start.effective,TOUCH ? 'low' : 'medium');
  await page.waitForTimeout(2200);
  await shot('opening');
  const cuts=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const seen=new Set(), start=performance.now();
    const timer=setInterval(()=>{
      if (__atc.graphicsApi!=='webgpu' || performance.now()-start>95000) {
        clearInterval(timer);
        reject(Error('Lost renderer or film timed out'));
      }
      const current=document.querySelector('.welcome-film')?.dataset.shot;
      if (current) seen.add(current);
      if (__atc.career.welcome()?.phase==='explore') {
        clearInterval(timer);
        resolve([...seen]);
      }
    },250);
  }));
  console.log('Opening shots',cuts);
  const handover=await state('Handover');
  assert.equal(handover.estimate,null);
  assert.equal(handover.effective,start.effective);
  await wait(()=>__atc.career.welcome()?.elapsed>2);
  await page.keyboard.press('e');
  await wait(()=>__atc.game.car && !__atc.player.boarding && !__atc.player.doorAnim);
  if (await page.evaluate(()=>__atc.game.car.ignition!=='running')) await page.keyboard.press('f',{delay:700});
  await wait(()=>__atc.game.car.ignition==='running');
  await page.keyboard.down('w');
  await wait(()=>__atc.game.car.speed>1);
  await state('Drive');
  await shot('drive');
  await page.keyboard.up('w');
  await page.keyboard.down('Space');
  await page.waitForTimeout(1100);
  await page.keyboard.up('Space');
  for (let i=0;i<15;i++) {
    await page.waitForTimeout(4000);
    const reading=await state('Auto '+(i+1));
    if (reading.estimate && i>=5) break;
  }
  await open();
  assert.equal(await choice(),'auto');
  await shot('game-auto');
  await select('preset','high');
  await select('resScale','1');
  await close();
  await page.waitForTimeout(9000);
  assert.equal((await state('Manual')).effective,'high');
  await open();
  assert.equal(await choice(),'high');
  await shot('game-manual');
  await close();
  let comparisonError;
  if (COMPARE) {
    try { await compare(); }
    catch (e) { comparisonError=e; console.error('Comparison failed',e.message.slice(0,250)); }
  }
  await open();
  await select('preset','high');
  await select('resScale','1');
  await close();
  assert.equal((await saved()).preset,'high');
  await page.reload({waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:70000});
  await open();
  assert.equal(await choice(),'high');
  assert.equal(await page.locator('[name=resScale]').inputValue(),'1');
  await select('preset','auto');
  assert.equal((await saved()).preset,'auto');
  assert.equal((await saved()).resScale,1);
  await page.locator('#atc-set [name=shadows]').click();
  assert.equal((await saved()).preset,'custom');
  await page.getByRole('button',{name:'Obnovit výchozí kvalitu a rozlišení'}).click();
  assert.equal((await saved()).preset,'auto');
  assert.equal((await saved()).resScale,0);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k+'-quality-estimate'),key),null);
  await page.reload({waitUntil:'domcontentloaded',timeout:90000});
  await open();
  assert.equal(await choice(),'auto');
  assert.deepEqual(errors,[]);
  console.log('PASS manual restart, Auto, custom, reset, Auto restart');
  if (comparisonError) throw comparisonError;
} catch (error) {
  if (page && !page.isClosed()) {
    console.error(await page.evaluate(()=>document.body.innerText.slice(0,900)).catch(()=>null));
    await shot('problem').catch(()=>{});
  }
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
