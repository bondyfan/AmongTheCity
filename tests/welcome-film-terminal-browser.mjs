// Isolated shot in local solo play. No dependency on the other films.
import { createServer } from 'vite';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const {CAPTURE_DIR, API='webgpu', MOBILE, REDUCED, TIMES, MOVIE, PRESET='high'} = process.env;
assert.equal(API,'webgpu');
const mobile=!!MOBILE;
const viewport=mobile ? {width:390,height:844} : {width:1280,height:720};
let server, browser, page;
const errors=[];
try {
  if (CAPTURE_DIR) await mkdir(CAPTURE_DIR,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5493,strictPort:true,hmr:false,watch:null},
    logLevel:'error',plugins:[{name:'terminal-test',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code
        .replace('window.__atc.career = career;', 'window.__atc.career = career; window.filmHost=careerHost;')
        .replace('welcome?.afterCamera(dt);','welcome?.afterCamera(dt); window.frameTerminal?.();')
        .replace('welcome?.update(dt, visibleSeconds);','welcome?.update(dt, visibleSeconds); window.restoreTerminal?.();');
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page=await browser.newPage({viewport,serviceWorkers:'block',hasTouch:mobile,isMobile:mobile});
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack?.slice(0,320));});
  page.on('console',e=>{
    if (/THREE.WebGLProgram: Shader Error|GPUValidationError/.test(e.text())) errors.push(e.text().slice(0,320));
  });
  await page.route('**/*',route=>{
    const u=route.request().url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    return u.startsWith(url) && route.request().method()==='GET' && !u.startsWith(url+'api/')
      ? route.continue() : route.abort();
  });
  await page.addInitScript(({api,preset})=>{
    for (const key of ['atc-settings','atc-settings-mobile'])
      localStorage.setItem(key,JSON.stringify({preset,mouseLook:false,graphicsApi:api,
        season:'summer',weather:'clear',volume:0,v:2}));
    localStorage.setItem('atc-look','1-m06-m06');
  },{api:API,preset:PRESET});
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-mode.free').click();
  await page.locator('.atc-cities input').check();
  await page.getByRole('button',{name:'Pardubice',exact:true}).click();
  await page.waitForFunction(()=>window.__atc?.game.mode==='play' && window.filmHost?.().loanCar &&
    !document.getElementById('enter-overlay'),null,{timeout:150000});
  const info=await page.evaluate(async ({mobile,reduced,movie})=>{
    const {createShot}=await import('/js/welcome/film/terminal/index.js');
    const {shots}=await import('/js/welcome/film/cut.js');
    const terminal=shots.find(shot=>shot.name==='terminal');
    const {Group}=await import('/libs/three.module.js');
    const {camera,renderer,scene,graphicsApi}=window.__atc;
    if (graphicsApi!=='webgpu' || !document.querySelector('#atc-webgpu')?.width) throw Error('WebGPU unavailable');
    const ctx=Object.assign(window.filmHost(),{camera,renderer});
    const {player,world,loanCar:car}=ctx;
    const root=new Group();
    scene.add(root);
    const ground=(x,z)=>world.heightAt(x,z,world.terrain.heightAt(x,z)+1);
    const shot=createShot({ctx,root,ground,mobile,reduced});
    const saved=camera.clone();
    const lens=movie ? (await import('/js/welcome/film/lens.js')).lens(camera) : null;
    document.body.classList.add('story-cinema');
    const toasts=document.getElementById('toasts');
    if (toasts) toasts.style.visibility='hidden';
    const shared=new Set();
    root.traverse(o=>{
      if (o.isSkinnedMesh && o.material.map)
        for (const resource of [o.geometry,o.material,o.material.map]) shared.add(resource);
    });
    let destroyed=0;
    const lost=()=>destroyed++;
    for (const resource of shared) resource.addEventListener('dispose',lost);
    window.restoreTerminal=()=>lens ? lens.restore() : camera.copy(saved);
    window.frameTerminal=()=>{
      const t=window.inspectAt??0;
      const view=shot.sample(t);
      if (lens) {
        saved.copy(camera);
        lens.frame(view,terminal.start+t);
        if (t===9.45) window.handoff=[camera.position.distanceTo(saved.position),
          camera.quaternion.angleTo(saved.quaternion), Math.abs(camera.fov-saved.fov)];
      } else {
        camera.position.fromArray(view.eye);
        camera.lookAt(...view.target);
        camera.near=.045;
        camera.fov=Math.min(92,view.fov*(1+Math.max(0,1-camera.aspect/1.6)*.82));
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      }
      window.viewAt=t;
    };
    window.stopTerminal=()=>{
      shot.dispose();
      for (const resource of shared) resource.removeEventListener('dispose',lost);
      if (destroyed) throw Error('Released shared actor assets');
      root.removeFromParent();
      window.restoreTerminal();
      window.frameTerminal=window.restoreTerminal=null;
      return root.children.length;
    };
    let people=0,draws=0;
    root.traverse(o=>{if(o.isMesh) draws++; if(o.isSkinnedMesh && o.material.map) people++;});
    return {api:graphicsApi,player:[player.pos.x,player.y,player.pos.z,player.heading],
      car:[car.x,car.y,car.z,car.heading],people,draws};
  },{mobile,reduced:!!REDUCED,movie:!!MOVIE});
  console.log(info);
  const times=MOVIE ? Array.from({length:238},(_,i)=>Math.min(9.45,i/25))
    : (TIMES || '0,1.15,1.65,2.4,2.9,3.55,3.9,4.2,4.6,5.2,6.8,7.8,8.6,9.45').split(',').map(Number);
  for (const [i,t] of times.entries()) {
    await page.evaluate(t=>{window.inspectAt=t;},t);
    await page.waitForFunction(t=>window.viewAt===t,t,{timeout:15000});
    const name=MOVIE ? 'frame-'+String(i).padStart(3,'0') : String(t);
    if (CAPTURE_DIR) await page.screenshot({path:join(CAPTURE_DIR,name+'.jpg'),quality:91});
  }
  if (MOVIE) {
    const delta=await page.evaluate(()=>window.handoff);
    console.log('frames',times.length,'handoff delta',delta);
    assert.ok(delta.every(v=>v<1e-6));
  }
  assert.equal(await page.evaluate(()=>window.stopTerminal()),0);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
