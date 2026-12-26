// One local WebGPU page. The isolated warehouse matches the integration
// fixture. PLAYWRIGHT_MODULE can point to an external playwright-core.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
let server, browser, page;
const errors = [];
try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:54352,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1024,height:640}});
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/GPUValidation|shader error|\[incidents\]/.test(m.text())) errors.push(m.text().slice(0,320));
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u = r.request().url();
    if (u===url+'smoke-test') return r.fulfill({contentType:'text/html',
      body:'<!doctype html><style>body{margin:0}</style><body></body>'});
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.goto(url+'smoke-test');
  const api = await page.evaluate(async () => {
    const {openRenderer} = await import('/js/webgpu/renderer.js');
    window.errors = [];
    const gpu = window.gpu = await openRenderer(e=>errors.push(String(e.message ?? e)));
    document.body.append(gpu.canvas);
    if (gpu.context !== gpu.canvas.getContext('webgpu') || !(gpu.context instanceof GPUCanvasContext) ||
        gpu.context.getConfiguration().device !== gpu.device) throw Error('Inactive WebGPU canvas');
    return {api:'webgpu',adapter:gpu.label};
  });
  console.log(api);
  assert.equal(api.api,'webgpu');
  await page.evaluate(async () => {
    const T = await import('/libs/three.module.js');
    const {makeSky, updateSky} = await import('/js/sky.js');
    const {climate} = await import('/js/climate.js');
    const {CityWorld} = await import('/js/city.js');
    const {Interiors} = await import('/js/interiorsim.js');
    const {Weapons} = await import('/js/weapons.js');
    const {createIncidents} = await import('/js/incidents/index.js');
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(49,1.6,.1,1100);
    camera.position.set(611,202,-167);
    camera.lookAt(635,208,-198);
    camera.updateMatrixWorld();
    const sky = makeSky(scene);
    climate.wind = 1;
    updateSky(sky,.56,camera,scene,197);
    const building = { _id:141562714, _home:'5,-2', h:7.4, lv:1, t:'industrial', r:'flat',
      o:[[632.75,-222],[643,-222],[643,-172],[632.75,-172]] };
    const cell = { buildings:[building], roads:[], rails:[], green:[], water:[] };
    const city = { chunkIndex:new Map([[building._home,cell]]), tile:4800, manifestTiles:[{tx:0,tz:-1}] };
    const terrain = { ready:() => true, heightAt:() => 197 };
    const world = Object.assign(Object.create(CityWorld.prototype),{
      city,terrain,heightAt:terrain.heightAt,built:new Map(),
    });
    world._initHits();
    const sim = world.interiors = new Interiors(scene,city,world);
    world.mats = {hidden:sim.hidden,facades:true};
    sim._panic = () => {};
    sim.activate(building,true);
    const floor = new T.Mesh(new T.PlaneGeometry(230,230), new T.MeshStandardMaterial({color:0x958d80}));
    floor.rotation.x=-Math.PI/2;
    floor.position.set(633,197,-198);
    scene.add(floor);
    const host = {scene,world,camera,climate,player:{y:199}};
    const c = world.incidents = createIncidents(host,{
      './smoke.js': () => import('/js/incidents/smoke.js'),
      './flames.js': () => import('/js/incidents/flames.js'),
    });
    await c.ready;
    const weapons = new Weapons(scene,world,{dust:sim.dust});
    weapons.launch(new T.Vector3(616,199,-198),new T.Vector3(1,0,0));
    const frame = {
      ...host,sky,renderer:{domElement:{width:1024,height:640},info:{render:{frame:0}},toneMappingExposure:sky.exposure},
      grade:{lift:new T.Vector3(),gain:new T.Vector3(1,1,1),vignette:0,sat:1,bloom:.12},
      settings:{preset:'medium',shadows:false,rays:false},blur:0,vertical:0,flare:0,
    };
    window.tick = steps => {
      for (let i=0; i<steps; i++) {
        weapons.update(1/60,{});
        sim.advanceDamage(1/60);
        c.update(1/60);
      }
    };
    window.render = async () => {
      gpu.render(frame);
      await gpu.device.queue.onSubmittedWorkDone();
      if (errors.length) throw Error(errors.join(', '));
      const count = name => gpu.draws.blended.find(d=>d.material===scene.getObjectByName(name)?.material)?.count ?? 0;
      const panel = scene.getObjectByName('Fire smoke and steam')?.geometry;
      const colour = panel?.attributes.iCol;
      let steam = 0;
      for (let i=0; i<panel?.instanceCount; i++) if (colour.getZ(i)>colour.getX(i)) steam++;
      return {hits:world.hitLog.length, fires:c.active.length, phase:c.active[0]?.phase,
        smoke:count('Fire smoke and steam'), sparks:count('Fire embers'),steam,
        dust:sim.dust.slots.filter(p=>p.live).length, flash:weapons.balls.filter(p=>p.s.visible).length};
    };
    window.c = c;
    window.au = await import('/js/audio.js');
    window.addEventListener('pointerdown',au.initAudio,{once:true});
  });
  async function shot(name,steps) {
    const state = await page.evaluate(n=>{tick(n); return render();},steps);
    console.log(name,state);
    if (dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:90});
    return state;
  }
  const hit = await shot('hit',16);
  assert.ok(hit.hits===1 && hit.fires===1 && hit.flash>0 && hit.dust>0 && !hit.smoke && !hit.sparks);
  const glow = await shot('embers',58);
  assert.ok(glow.sparks>0 && !glow.flash);
  const burn = await shot('burn',410);
  assert.ok(burn.phase==='burn' && burn.smoke>30 && burn.steam===0);
  // Unlock after the one-shot effects so only the fire feeds the analysers.
  await page.mouse.click(100,100);
  await page.waitForFunction(()=>!!au.audioGraph());
  const sound = await page.evaluate(async () => {
    const {ctx,master} = au.audioGraph();
    const settings = (await import('/js/settings.js')).getSettings();
    let active = 0, peak = 0;
    const create = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => {
      const source = create();
      peak = Math.max(peak,++active);
      source.addEventListener('ended',()=>active--);
      return source;
    };
    const splitter = ctx.createChannelSplitter(2);
    const channels = [ctx.createAnalyser(),ctx.createAnalyser()];
    master.connect(splitter);
    channels.forEach((v,i)=>splitter.connect(v,i));
    const data = new Float32Array(2048), fire = c.active[0];
    const wait = ms=>new Promise(r=>setTimeout(r,ms));
    async function read(steps) {
      const sums = [0,0];
      for (let i=0; i<steps; i++) {
        tick(2);
        await wait(33);
        if (i<steps/2) continue;
        channels.forEach((node,j)=>{
          node.getFloatTimeDomainData(data);
          for (const x of data) sums[j] += x*x;
        });
      }
      return sums.map(x=>Math.sqrt(2*x/(data.length*steps)));
    }
    au.setListener(fire.x-6,fire.z,0,-1);
    const near = await read(18);
    au.setListener(fire.x+46,fire.z,0,-1);
    const far = await read(18);
    au.setListener(fire.x+125,fire.z,0,-1);
    const silent = await read(30);
    au.setListener(fire.x+6,fire.z,0,-1);
    au.setVolume(settings.volume=0);
    const muted = await read(18);
    au.setVolume(settings.volume=1);
    const resumed = await read(12);
    c.update(0);
    await wait(125);
    channels[0].getFloatTimeDomainData(data);
    const zeroStep = Math.max(...data.map(Math.abs));
    await read(12);
    await wait(550);
    channels[0].getFloatTimeDomainData(data);
    const paused = Math.max(...data.map(Math.abs));
    return {near,far,silent,muted,resumed,zeroStep,paused,active,peak};
  });
  console.log(sound);
  assert.ok(sound.near[1]>.005 && sound.near[1]>sound.near[0]*2);
  assert.ok(sound.far[0]>.0001 && sound.far[0]<sound.near[1]*.45 && sound.far[0]>sound.far[1]*2);
  assert.ok(Math.max(...sound.muted,...sound.silent,sound.paused,sound.zeroStep)<.0001);
  assert.ok(sound.resumed[0]>.005 && !sound.active && sound.peak<=3);
  await page.evaluate(()=>c.active[0].suppress(1));
  const wet = await shot('steam',127);
  assert.ok(wet.steam>6 && !wet.sparks && wet.phase==='smoulder');
  const out = await shot('out',850);
  assert.ok(!out.fires && !out.smoke && !out.sparks);
  assert.deepEqual(errors,[]);
} finally {
  await page?.evaluate(async ()=>{
    window.c?.dispose();
    window.gpu?.dispose();
    await window.au?.audioGraph()?.ctx.close();
  }).catch(()=>{});
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
