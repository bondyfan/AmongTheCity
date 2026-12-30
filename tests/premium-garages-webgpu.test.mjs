// One isolated game page with local modules. No account, payment or server.
// Opt in with ATC_GARAGES_WEBGPU=1 under atc-heavy, --test-concurrency=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';

test('WebGPU street arrival, walk, fleet switch, visit, revoked access and cleanup', {
  skip: process.env.ATC_GARAGES_WEBGPU !== '1', timeout:120000,
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport:{ width:960,height:540 }, serviceWorkers:'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'warning' || /WebGPU:|GPUValidation|shader error/.test(m.text())) errors.push(m.text().slice(0,320));
  });
  const url = 'http://127.0.0.1:54963/';
  await page.route('**/*', route => {
    const req = route.request().url();
    if (req === url) return route.fulfill({ contentType:'text/html',
      body:'<script type="importmap">{"imports":{"three":"/libs/three.module.js"}}</script><link rel="stylesheet" href="/css/style.css"><body></body>' });
    if (!req.startsWith(url)) return route.abort();
    const path = new URL(req).pathname;
    if (path === '/account/premium/status') return route.fulfill({ json:{
      mode:'test', uid:'fixture', active:true, plan:'monthly', serverTime:Date.now(), expiresAt:Date.now()+600000,
    } });
    if (/^\/(js|libs|css)\/[\w/.-]+\.(js|css)$/.test(path)) return route.fulfill({ path:join(process.cwd(), path) });
    return route.abort();
  });
  await page.goto(url);
  const api = await page.evaluate(async () => {
    const T = await import('three');
    const { GraphicsApi } = await import('/js/graphics-api.js');
    const { makeSky, updateSky } = await import('/js/sky.js');
    const { climate } = await import('/js/climate.js');
    const { gradeFor } = await import('/js/postfx.js');
    const graphics = window.graphics = new GraphicsApi({setApi(){}},console.error);
    graphics.onStatus = () => {};
    await graphics.select('webgpu');
    graphics.world(true);
    const gpu = graphics.backend;
    if (!gpu?.device || gpu.context !== gpu.canvas.getContext('webgpu')) throw Error('Missing GPU');
    const scene = window.cityScene = new T.Scene();
    const camera = window.streetCamera = new T.PerspectiveCamera(60,16/9,.05,1100);
    const sky = makeSky(scene);
    const domElement = document.createElement('canvas');
    domElement.width=960; domElement.height=540;
    document.body.append(domElement);
    const renderer = { domElement, info:{render:{frame:0}}, shadowMap:{}, toneMappingExposure:.89 };
    const settings = { shadows:false, shadowRes:1024, preset:'medium', bloom:true, ao:true, rays:false };
    const lightPools = { pools:{visible:false}, beams:{visible:false} };
    window.renderView = async ({scene,camera}) => {
      updateSky(sky,.68,camera,cityScene,0);
      const frame = { renderer,scene,camera,sky,climate,settings,lightPools,grade:gradeFor(sky.warm,sky.nightK),
        blur:0,vertical:1,flare:0 };
      if (!graphics.render(frame) || graphics.active!=='webgpu' || graphics.backend!==gpu || !gpu.canvas.isConnected)
        throw Error('WebGPU not active');
      await gpu.device.queue.onSubmittedWorkDone();
    };
    await renderView({ scene,camera });
    return { api:graphics.active,adapter:gpu.label };
  });
  assert.equal(api.api,'webgpu');
  t.diagnostic(JSON.stringify(api));
  await page.evaluate(async () => {
    const access = window.access = await import('/js/premium/access.js');
    const homes = await import('/js/premium/homes/model.js');
    const fleet = window.fleet = await import('/js/premium/fleet/model.js');
    const { catalog } = await import('/js/premium/homes/catalog.js');
    const { Garage } = await import('/js/garage.js');
    const { Vehicles } = await import('/js/vehicles.js');
    const { carInstanceStats } = await import('/js/carinstances.js');
    const { input } = await import('/js/input.js');
    const { editCar } = await import('/js/premium/tuning/model.js');
    const { install } = await import('/js/premium/garages/install.js');
    const { registerGarageAction } = await import('/js/premium/garages/api.js');
    window.visits = await import('/js/premium/garages/visits.js');
    const home = window.home = catalog[0];
    const player = { pos:{x:home.x+80,z:home.z}, grounded:true, speed:0, y:0 };
    const controller = new AbortController();
    const ctx = window.ctx = {
      signal:controller.signal, scene:cityScene, camera:streetCamera, input, player, game:{mode:'play'},
      account:()=>({uid:'fixture'}), profileKey:()=>'garage-test', regionId:()=>home.region, isBusy:()=>false,
      world:{ surfaceY:()=>({y:0}), interiors:{ models:new Map() } },
      get graphicsApi(){return graphics.active;}, parked:[], vehicles:new Vehicles(cityScene),
      inInterior:()=>!!window.room, openInterior(visit){ window.room=visit; return true; }, hint:console.info,
    };
    await access.bindPremiumAccount('fixture',true);
    if (!access.hasPremium()) throw Error('Missing fixture');
    const garage = new Garage(ctx);
    ctx.career = { homeState:()=>undefined, debug:{garage} };
    const models = ['ranger','fabia','golf4','octavia','rx7','tesla','mercedes','silvia','bmw','picasso'];
    const cars = models.map((kind,i)=>({kind,id:'car'+i,look:i*2,color:[0x1e344b,0x972728,0xaab3bd][i%3],
      x:home.x+9,z:home.z,h:0,y:0,damage:0,fuel:20,parkIdx:null,retail:true,seed:10+i}));
    garage.restore(cars[0],true,{v:1,stored:cars.slice(1)});
    const offFleet = fleet.bindFleet(ctx);
    const link = homes.bindHomes(ctx);
    const saved = editCar(ctx,fleet,access,'car1').save({ plate:'PRA12345',paint:'#0364bc',rims:'star',wrap:'ice' });
    if (!saved.id) throw Error(saved.error);
    window.members = () => carInstanceStats(cityScene).members;
    window.initialMembers = members();
    const offBench = registerGarageAction({id:'work',title:'Dílna',open:({canUse})=>{window.used=canUse();}});
    window.mod = install(ctx);
    window.finish = () => { controller.abort(); offFleet(); offBench(); link.dispose(); graphics.release(); };
    window.tick = (n=1) => {
      for (let i=0;i<n;i++) if (!room.step(.05,16/9)) {
        room.dispose();
        window.room=null;
        return false;
      }
      return true;
    };
    mod.step(.5);
    if (document.querySelector('.atc-garage-entry')) throw Error('Streamed too early');
    ctx.game.car=garage.car;
    mod.step(.5);
  });
  const entry = page.locator('.atc-garage-entry');
  await entry.waitFor({state:'visible'});
  assert.equal(await entry.locator('button').isVisible(),false);
  await page.evaluate(()=>{ctx.game.car=null; ctx.player.pos.x=home.x; mod.step(.5);});
  await entry.locator('button').click();
  await page.waitForFunction(()=>window.room && visits.garageSpace());
  const snap = await page.evaluate(async()=>{
    tick(12);
    await renderView(room);
    const stands = room.scene.children.filter(c=>c.name.startsWith('Stání'));
    if (stands.length!==10 || ctx.parked.length!==1 || ctx.vehicles.cars.size!==1) throw Error('Wrong count');
    const custom = stands[1].children[0].userData.carState.body.carFinish;
    if (!custom?.decal || custom.paint.getHex()!==0x0364bc) throw Error('Missing finish');
    return window.snap = visits.hostSnapshot(home);
  });
  assert.equal(snap.cars[1].appearance.plate,'PRA12345');
  assert.ok(!snap.cars.some(car=>car.id || car.x || car.active));
  const output = process.env.ATC_GARAGE_SHOTS;
  if (output) { await mkdir(output,{recursive:true}); await page.screenshot({path:join(output,'entry.png')}); }
  async function press(code, steps) {
    await page.keyboard.down(code);
    const inside = await page.evaluate(n=>tick(n),steps);
    await page.keyboard.up(code);
    return inside;
  }
  await press('w',19);
  await press('d',14);
  await press('ArrowRight',15);
  await page.evaluate(async()=>{tick(2);await renderView(room);});
  if (output) await page.screenshot({path:join(output,'fabia.png')});
  assert.match(await page.locator('.atc-garage-base').textContent(),/PRA12345/);
  await press('e',2);
  assert.deepEqual(await page.evaluate(()=>[fleet.activeCarId(),ctx.parked.length,ctx.vehicles.cars.size,
    ctx.parked[0].x-home.x,ctx.player.pos.x-home.x]),['car1',1,1,9,0]);
  await page.evaluate(()=>{
    ctx.input.dragX = visits.garageSpace().yaw/.003;
    tick(1);
  });
  await press('a',14);
  await press('w',140);
  await press('e',1);
  assert.equal(await page.evaluate(()=>window.used),true);
  await page.evaluate(async()=>{await access.bindPremiumAccount(null,false);tick(3);});
  assert.equal(await page.locator('.atc-garage-base button').count(),0);
  assert.equal(await page.evaluate(()=>visits.hostSnapshot(home)),null);
  assert.equal(await press('Escape',1),false);
  assert.equal(await page.evaluate(()=>members()===initialMembers && !visits.garageSpace()),true);
  const guest = await page.evaluate(async()=>{
    ctx.player.pos.x+=8;
    const signal = (window.invitation = new AbortController()).signal;
    if (await visits.enterGuest(snap,{home,signal})) throw Error('Allowed remote entry');
    ctx.player.pos.x=home.x;
    const ok = await visits.enterGuest(snap,{home,signal});
    if (ok) { tick(12); await renderView(room); }
    return ok;
  });
  assert.ok(guest);
  await press('w',19);
  await press('d',14);
  await press('e',2);
  assert.match(await page.locator('.atc-garage-base').textContent(),/Jen prohlížení/);
  assert.equal(await page.locator('.atc-garage-base button').count(),0);
  assert.equal(await page.evaluate(()=>{invitation.abort();return tick();}),false);
  assert.deepEqual(await page.evaluate(()=>{
    const state=[fleet.activeCarId(),ctx.vehicles.cars.size,ctx.player.pos.x===home.x,members()===initialMembers];
    finish();
    return [...state,document.querySelectorAll('.atc-garage-bar').length];
  }),['car1',1,true,true,0]);
  await page.close();
  assert.deepEqual(errors,[]);
});
