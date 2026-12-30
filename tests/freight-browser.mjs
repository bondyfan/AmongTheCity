// One offline WebGPU page on the D11. Choose a repeatable traffic slot of
// each type at the same spot, drive it, then hold the pose for inspection.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { join } from 'node:path';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
let server, browser, page;
const errors = [];
try {
  server = await createServer({ server: { host:'127.0.0.1', port:0, watch:null, hmr:false }, logLevel:'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio'] });
  page = await browser.newPage({ viewport:{width:1440,height:810}, serviceWorkers:'block' });
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,480)); });
  page.on('console', m => {
    if (/Invalid ShaderModule|GPUValidation|WGSL reader/.test(m.text())) errors.push(m.text().slice(0,300));
  });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.route('**/*', r => {
    const u = r.request().url();
    if (!u.startsWith(url) || r.request().method() !== 'GET') return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({ json:{} });
    if (/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(() => {
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,traffic:0,peds:0,police:0,volume:0,mouseLook:false,chatter:false}));
    localStorage.setItem('atc-look','1-m01-m01');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:-49845,z:-9946,heading:Math.PI},
      carry:{devPlace:'D11',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.gpu = () => document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => window.__atc?.graphicsApi === 'webgpu' && gpu() instanceof GPUDevice &&
    __atc.game.mode === 'play' && __atc.world.ready(__atc.player.pos),null,{timeout:165000});
  const device = await page.evaluate(async () => {
    const d = gpu();
    await d.queue.onSubmittedWorkDone();
    return {api:__atc.graphicsApi,vendor:d.adapterInfo?.vendor,chip:d.adapterInfo?.architecture,online:!!__atc.net};
  });
  console.log(device);
  assert.ok(device.api === 'webgpu' && device.vendor && !device.online);
  await page.addStyleTag({content:'body > :not(#atc-webgpu):not(:has(#atc-webgpu)) { visibility:hidden !important }'});
  await page.evaluate(async () => {
    const {WorldRenderer} = await import('/js/webgpu/renderer.js');
    const {overrideTod,overrideSky} = await import('/js/worldclock.js');
    const {trailerType} = await import('/js/traffic-models.js');
    const {traffic:t,camera} = __atc;
    const d = gpu();
    overrideTod(.56);
    overrideSky(.56);
    const e = t.edges.find(e => e.mw === 1 && e.fdx > .95 && !e.road.br &&
      e.a.x < -49870 && e.b.x > -49810 && Math.abs(e.a.z+9960)<120);
    if (!e) throw Error('Missing D11 carriageway');
    const start = Math.hypot(-49866-e.a.x,-9959-e.a.z);
    const piece = {e,s0:start,s1:start+.1};
    const cell = {mw:1,ci:Math.floor(e.mx/256),cj:Math.floor(e.mz/256),len:.1,pieces:[piece]};
    const now = 17899320;
    // Drive only the staged trip, independent of the wall clock while
    // acquiring a screenshot. The normal vehicle and rendering passes run.
    t.update = () => {};
    window.stage = (type) => {
      t.resetTrips();
      t._wt = t._simT = now;
      const key='test/1048576';
      for (let seed=0; seed<1000; seed++) {
        t._birth(key,cell,1048576,seed,0,now,now);
        const p = t._pool.get(key);
        if (p?.kind !== 'semi') continue;
        t._attach(p,now,t._nomPose(p,now));
        if (!p.car) throw Error('Attach failed');
        const c = p.car;
        if (c._tr.type !== trailerType(c.look)) throw Error('Wrong trailer');
        if (type !== c._tr.type) { t._detach(p); continue; }
        window.rig = c;
        const x = c.x;
        for (let i=1;i<=16;i++) {
          t._wt = t._simT = now+i*.05;
          t._step(.05,t._wt);
        }
        t.present(t._wt+.05);
        window.rigFrames = 0;
        return {type,look:c.look,paint:c.color.toString(16),speed:c.speed*3.6,travel:c.x-x,
          len:c.len,parts:c._tr.grp.children.length,heading:c.heading};
      }
      throw Error('No matching trip');
    };
    const render = WorldRenderer.prototype.render;
    WorldRenderer.prototype.render = function(frame) {
      if (this.device !== d || gpu() !== d || __atc.graphicsApi !== 'webgpu') throw Error('Device changed');
      const c = window.rig;
      if (c) {
        const fx = -Math.sin(c.heading), fz = -Math.cos(c.heading);
        const forward = window.rear ? -13 : 13, side = 14.5;
        camera.position.set(c.x+forward*fx-side*fz,c.y+5.1,c.z+forward*fz+side*fx);
        camera.lookAt(c.x+fx*1.6*(window.rear ? -1 : 1),c.y+1.8,c.z+fz*1.6*(window.rear ? -1 : 1));
        camera.fov = 31;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
      }
      const result = render.call(this,frame);
      if (c && c.mesh.parent === frame.scene && c._tr.grp.parent === c.mesh && c._tr.grp.visible &&
          c.mesh.visible && c._tr.body?.geometry?.attributes?.cfx) window.rigFrames++;
      return result;
    };
  });
  for (const type of ['carrier','curtain','tanker']) {
    const result = await page.evaluate(type => stage(type),type);
    console.log(result);
    assert.ok(result.len === 16.5 && result.speed > 65 && result.speed <= 90.01 && result.travel > 13);
    for (const rear of dir ? [false,true] : [false]) {
      await page.evaluate(rear => { window.rigFrames = 0; window.rear = rear; },rear);
      await page.waitForFunction(() => window.rigFrames >= 10,null,{timeout:35000});
      if (dir) await page.screenshot({path:join(dir,type+(rear?'-rear':'')+'.jpg'),quality:96});
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
