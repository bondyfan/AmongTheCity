// Isolate the insert on the actual city renderer. Hold the test clock at
// each mark, leaving the actor, director's cut, lens and GPU passes intact.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR:dir, TOUCH, TIMES, PRESET='medium' } = process.env;
const viewport = TOUCH ? {width:390,height:844} : {width:1152,height:648};
const marks = (TIMES || '0,.68,1.35,1.36,1.96,2.47,2.48,3.7,3.76,4.52,5.15,5.16,5.68,5.71,5.91,6,6.23,6.65,6.66,7.44,7.74,8.35,8.71,8.72,9.42,10.19').split(',').map(Number);
let server, browser, page;
const errors = [];
try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({
    logLevel:'error', server:{host:'127.0.0.1',port:5537,hmr:false,watch:null},
    plugins:[{name:'pursuit-clock',enforce:'pre',transform(code,id) {
      if (!id.endsWith('/js/welcome/film/director.js')) return;
      return code.replace(/function update\(dt\) \{[^}]*?rig\.restore\(\);/,`$&
        if (extended) {
          priming = false;
          if (!factories.pursuit || window.mark == null) return;
          if (!insert) {
            index = shots.indexOf(byName.miru);
            cursor = inserts.indexOf(byName.pursuit);
            t = byName.pursuit.at;
          } else insert.elapsed = window.mark;
          return;
        }`)
        .replace('rig.frame(view, time);',`rig.frame(view, time);
          if (cut === byName.pursuit) window.rendered = elapsed;`);
    }}],
  });
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport,isMobile:!!TOUCH,hasTouch:!!TOUCH});
  await page.routeWebSocket('**/*',ws=>ws.close());
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack?.slice(0,440));});
  page.on('console',m=>{
    if (/\[welcome film\]|Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text())) {
      errors.push(m.text().slice(0,580));
      console.error(errors.at(-1));
      if (m.text().includes('WebGPU:')) page.close().catch(()=>{});
    }
  });
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(preset=>{
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset,graphicsApi:'webgpu',mouseLook:false,v:2,season:'summer',weather:'clear',volume:0}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:0,savedAt:10,
      freeCharacter:{name:'Kamera',realistic:true,initial:true}}));
    window.checkGPU=()=>{
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
      return device;
    };
    window.liveTargets=new Set();
    if (!window.GPUDevice) return;
    const create=GPUDevice.prototype.createTexture, destroy=GPUTexture.prototype.destroy;
    GPUDevice.prototype.createTexture=function(desc) {
      const texture=create.call(this,desc);
      if (desc.label==='Pursuit focus') liveTargets.add(texture);
      return texture;
    };
    GPUTexture.prototype.destroy=function() {
      liveTargets.delete(this);
      destroy.call(this);
    };
  },PRESET);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  assert.ok(await page.evaluate(async()=>!!await navigator.gpu?.requestAdapter({powerPreference:'high-performance'})),
    'No WebGPU adapter available, stop before entering the game');
  await page.locator('.atc-welcome:enabled').click({timeout:90000});
  await page.getByRole('button',{name:'Začít v Pardubicích',exact:true}).click({timeout:30000});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && document.getElementById('atc-webgpu') &&
    __atc.game.mode==='play',null,{timeout:120000});
  console.log(await page.evaluate(async()=>{
    const device=checkGPU();
    await device.queue.onSubmittedWorkDone();
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.49); clock.overrideSky(.49);
    const {WORLD_SAMPLES}=await import('/js/webgpu/world-samples.js');
    const {vendor,architecture}=device.adapterInfo;
    return {api:__atc.graphicsApi,device:device.constructor.name,vendor,architecture,samples:WORLD_SAMPLES};
  }));
  for (const t of [...marks,6]) {
    await page.evaluate(t=>{ checkGPU(); window.mark=t; },t);
    await page.waitForFunction(t=>window.rendered===t && !document.getElementById('enter-overlay'),t,{timeout:30000});
    const result=await page.evaluate(async()=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      await checkGPU().queue.onSubmittedWorkDone();
      const {camera,scene}=__atc;
      const stage=scene.getObjectByName('pursuit/junction');
      const cars=stage.children.filter(o=>o.isGroup && o.name.startsWith('pursuit/'));
      const focus=camera.userData.pursuitFocus;
      return {cars:cars.length,mm:focus?.mm,distance:focus?.distance,targets:liveTargets.size,fov:+camera.fov.toFixed(2)};
    });
    console.log(t,result.mm??'wide',result.fov,result.targets);
    assert.equal(result.cars,4);
    if (result.mm) assert.ok(result.distance>0 && result.targets===1);
    if (dir) await page.screenshot({path:join(dir,t+'.jpg'),quality:92});
  }
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('.welcome-film'),null,{timeout:15000});
  assert.equal(await page.evaluate(()=>{
    checkGPU();
    return !__atc.scene.getObjectByName('pursuit/junction') &&
      !('pursuitFocus' in __atc.camera.userData) && liveTargets.size===0;
  }),true);
  assert.deepEqual(errors,[]);
  console.log('Skip cleared actors, camera focus and GPU target');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
