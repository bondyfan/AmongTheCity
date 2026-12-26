// Run from the project root via atc-heavy, one private Chrome context, one game.
// node --max-old-space-size=3072 tests/near-models-browser.mjs <capture directory>
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { summarize } from './blender-ab-stats.mjs';

const dir = process.argv[2];
if (!process.env.ATC_HEAVY_SLOT || !dir) throw Error('Run using atc-heavy and supply an output directory');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const duration = Number(process.env.SAMPLE_MS || 4000);
const run = { shots:[], checks:[], assets:[], errors:[], samples:[] };
mkdirSync(dir, {recursive:true});
let server, browser, page;
const log = () => writeFileSync(join(dir,'run.json'), JSON.stringify(run,null,2));
const wait = (fn, arg = null, timeout = 90000) => page.waitForFunction(fn, arg, {timeout});
const settle = async n => wait(end => probe.frame >= end, n + await page.evaluate(() => probe.frame));
const key = k => page.keyboard.press(k);

async function check(label, expected, capture = false) {
  await settle(7);
  const state = await page.evaluate(() => probe.read());
  console.log(label, JSON.stringify(state));
  assert.equal(state.api, 'webgpu');
  assert.equal(state.enabled, expected);
  assert.ok(state.rendered);
  run.checks.push({ label, ...state });
  if (capture) {
    await page.screenshot({path:join(dir,label+'.png')});
    run.shots.push({label,...state});
  }
  log();
}

async function preset(name) {
  await page.locator('#atc-set select[name=preset]').selectOption(name, {force:true});
  await wait(v => __atc.settings.preset === v, name);
  await settle(16);
}

async function pair(phase) {
  // Hide only the extra geometry for A, never the existing hands or any
  // other graphics setting. B uses the unmodified model lookup.
  const baseline = async on => {
    await page.evaluate(on => { probe.baseline = !on; },on);
    await settle(12);
  };
  await page.evaluate(phase => probe.lock(phase), phase);
  await settle(35);
  for (const on of [false,true]) {
    await baseline(on);
    await check(phase + (on ? '-after' : '-before'), on, true);
  }
  assert.deepEqual(run.shots.at(-2).cam,run.shots.at(-1).cam);
  if (duration) {
    for (const on of [false,true,true,false,true,false,false,true]) {
      await baseline(on);
      const ref = await page.evaluate(() => probe.read());
      assert.equal(ref.enabled,on);
      assert.ok(ref.rendered && ref.api === 'webgpu');
      const rows = await page.evaluate(ms => probe.measure(ms),duration);
      run.samples.push({phase,on,rows,ref});
      console.log(phase,on,((rows.length-1)*1000/(rows.at(-1)[0]-rows[0][0])).toFixed(2));
      log();
    }
    run.summary = summarize(run.samples);
    console.log(phase,run.summary[phase].delta);
  }
  await page.evaluate(() => probe.unlock());
  log();
}

try {
  server = await createServer({server:{host:'127.0.0.1',port:54939,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1920,height:1080},deviceScaleFactor:1});
  page.setDefaultTimeout(90000);
  page.on('pageerror', e => { run.errors.push(e.message); console.error(e.message.slice(0,320)); });
  page.on('console', m => {
    if (/^WebGPU:|GPUValidation|shader error/.test(m.text())) run.errors.push(m.text().slice(0,320));
  });
  await page.routeWebSocket(u => u.host !== new URL(url).host, ws => ws.close());
  await page.route('**/*', r => {
    const req=r.request(), u=req.url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || !['GET','HEAD'].includes(req.method())) return r.abort();
    if (/octavia-iv\.bin|p12\.glb/.test(u)) run.assets.push(u.slice(url.length));
    return r.continue();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',resScale:1,v:2,graphicsApi:'webgpu',
      volume:0,season:'summer',weather:'clear',mouseLook:false,chatter:false,chatVoice:false}));
    window.counts = {calls:0,triangles:0};
    for (const k of ['draw','drawIndexed']) {
      const proto=GPURenderPassEncoder.prototype, fn=proto[k];
      proto[k]=function(...args) {
        counts.calls++; counts.triangles+=Math.floor(args[0]/3)*(args[1]??1);
        return fn.apply(this,args);
      };
    }
  });
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:110000});
  await page.locator('.atc-welcome:enabled').waitFor();
  await page.evaluate(async () => {
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60); clock.overrideSky(.60);
  });
  await page.locator('.atc-welcome').click();
  await wait(() => window.__atc?.game.mode==='play' && __atc.graphicsApi==='webgpu' &&
    document.querySelector('#atc-webgpu')?.width && !document.getElementById('enter-overlay'),null,480000);
  console.log('WebGPU active');
  if (await page.evaluate(() => __atc.career.welcome()?.phase === 'film')) {
    await wait(() => document.querySelector('.welcome-film'));
    await key('Escape');
  }
  await wait(() => __atc.career.welcome()?.phase === 'explore' && !document.body.classList.contains('story-cinema') &&
    __atc.parked.some(c => c.kind === 'octavia' && Math.hypot(c.x-__atc.player.pos.x,c.z-__atc.player.pos.z)<3.4));
  run.env = await page.evaluate(async () => {
    const {WorldRenderer} = await import('/js/webgpu/renderer.js');
    const {isDevMode} = await import('/js/devaccess.js');
    const {Clock} = await import('/libs/three.module.js');
    const a=__atc, camera=a.camera;
    if (isDevMode() || location.search || window.__octaviaAB || window.__p12AB) throw Error('Unexpected development mode');
    const p = window.probe={frame:0,baseline:false};
    const present = WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      const models=this.draws.nearModels;
      if (!p.original) {
        p.original = {};
        for (const name of ['octavia','pistol']) {
          const slot=models[name], get=slot.get;
          p.original[name]=get;
          slot.get=function() { if (!p.baseline) return get.call(this); };
        }
      }
      if (p.cam) {
        camera.position.copy(p.cam.position);camera.quaternion.copy(p.cam.quaternion);
        camera.fov=p.cam.fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      counts.calls=counts.triangles=0;
      const result=present.call(this,frame);
      p.frame++;
      if (p.rows) {
        const now=performance.now();
        p.rows.push([now,counts.calls,counts.triangles]);
        if (now-p.start>p.ms && p.rows.length>3) { p.done(p.rows); p.rows=null; }
      }
      return result;
    };
    const delta=Clock.prototype.getDelta;
    p.lock=phase=>{
      const cam=p.cam=camera.clone(false);
      if (phase==='car') {
        const car=a.game.car,cos=Math.cos(car.heading),sin=Math.sin(car.heading);
        cam.position.set(car.x-3.84*cos-4.58*sin,car.y+1.58,car.z-4.58*cos+3.84*sin);
        cam.lookAt(car.x-.12*sin,car.y+.72,car.z-.12*cos);
        cam.fov=35;
      }
      Clock.prototype.getDelta=()=>0;
      const hud=p.hud=document.createElement('style');
      hud.textContent='body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}';
      document.head.append(hud);
    };
    p.unlock=()=>{ p.cam=null;p.baseline=false;p.hud.remove();Clock.prototype.getDelta=delta; };
    p.measure=ms=>new Promise(done=>Object.assign(p,{start:performance.now(),ms,rows:[],done}));
    p.read=()=>{
      if (a.graphicsApi!=='webgpu' || !p.backend.canvas.isConnected || a.game.mode!=='play') throw Error('Lost WebGPU');
      const {opaque,nearModels:m}=p.backend.draws, car=a.game.car;
      const draw=g=>g && opaque.find(d=>d.buffers?.attributes?.[0]===g.attributes.position);
      let rendered,enabled,tris;
      if (car) {
        const stock=car.mesh.userData.carState.body.geometry;
        const shell=draw(m.octavia.value?.body);
        const wheels=m.octavia.value?.wheels.map(g=>draw(g));
        enabled=!!shell && wheels.every(d=>d?.count===2);
        rendered=enabled || !!draw(stock);
        tris=enabled ? (shell.size + wheels.reduce((n,d)=>n+d.size*d.count,0))/3 : (stock.index.count+
          car.wheels.reduce((n,w)=>n+w.geometry.index.count,0))/3;
      } else {
        const root=a.scene.getObjectByName('First person arms')?.getObjectByName('P12');
        const parts=root?.children.filter(o=>o.userData.viewP12) ?? [];
        enabled=parts.length===3 && parts.every(o=>draw(m.pistol.value?.get(o.name)));
        rendered=enabled || parts.length===3 && parts.every(o=>draw(o.geometry));
        tris=parts.reduce((n,o)=>n+(enabled ? draw(m.pistol.value.get(o.name)).size : o.geometry.attributes.position.count)/3,0);
      }
      return {actor:car?.kind ?? 'P12',game:a.game.mode,api:a.graphicsApi,preset:a.settings.preset,
        rendered,enabled,tris,cam:[...camera.position.toArray(),...camera.quaternion.toArray(),camera.fov],
        calls:counts.calls,frame:p.frame};
    };
    const screen=document.querySelector('#atc-webgpu');
    return {api:a.graphicsApi,screen:[screen.width,screen.height],dev:isDevMode(),traffic:a.settings.traffic,
      preset:a.settings.preset,at:new Date().toISOString()};
  });
  console.log('Ready',run.env);
  await settle(6);
  await key('e');
  await wait(() => __atc.game.car?.kind==='octavia' && !__atc.player.boarding && !__atc.player.doorAnim);
  await check('car-medium', false);
  assert.equal(run.assets.length,0);
  await preset('high');
  await wait(() => probe.read().enabled);
  await check('car-high',true,true);
  await pair('car');
  await key('c');
  await wait(()=>__atc.cam().cabin);
  assert.equal(await page.evaluate(()=>probe.backend.draws.nearModels.overrides.size),0);
  await key('c');
  await wait(()=>!__atc.cam().cabin && probe.read().enabled);
  await preset('medium');
  await check('car-back',false);
  await key('e');
  await wait(()=>!__atc.player.inCar && !__atc.player.exiting && !__atc.player.doorAnim && !__atc.game.car);
  await key('c');
  await wait(()=>__atc.cam().armFoot);
  run.loan = await page.evaluate(()=>{
    const arms=__atc.footCombat.arms;
    if (arms.owns(1)) return false;
    arms.refillSlot(1);return true; // Disposable guest page only, no purchase or save.
  });
  await key('2');
  await wait(()=>probe.read().rendered);
  await check('p12-medium',false);
  assert.equal(run.assets.length,1);
  await preset('high');
  await wait(()=>probe.read().enabled);
  await settle(60);
  await check('p12-high',true,true);
  await pair('p12');
  await preset('ultra');
  await check('p12-ultra',true);
  await preset('low');
  await check('p12-low',false);
  assert.equal(run.assets.length,2);
  assert.deepEqual(run.errors,[]);
  console.log('PASS',run.assets);
} catch(error) {
  console.error(await page?.evaluate(()=>({
    api:window.__atc?.graphicsApi,boot:document.querySelector('#enter-label')?.textContent,
    mode:window.__atc?.game.mode, phase:window.__atc?.career?.welcome()?.phase,
    state:window.probe?.backend && probe.read(), cam:window.__atc?.cam(), text:document.body.innerText.slice(0,160),
  })).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  log();
}
