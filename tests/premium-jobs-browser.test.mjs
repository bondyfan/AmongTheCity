// One local phone, a real WebGPU frame and the Stavařov plan from the CZ tile.
// The profile response, ground level and movement between pins are fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { REWARD, STOPS } from '../js/premium/jobs/contract.js';

test('WebGPU phone: plan at home, walk both pins, solve by touch and keyboard, restart', {
  skip: process.env.ATC_JOBS_BROWSER !== '1', timeout:120000,
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer } = await import('vite');
  const server = await createServer({ configFile:false, logLevel:'error', optimizeDeps:{noDiscovery:true},
    resolve:{ alias:{ three:join(process.cwd(),'libs/three.module.js') } },
    server:{ host:'127.0.0.1', port:0, watch:null, hmr:false } });
  let browser, page;
  const errors = [];
  t.after(async () => {
    await page?.evaluate(() => window.cleanup?.()).catch(() => {});
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server.close();
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio'] });
  page = await browser.newPage({ viewport:{width:390,height:735}, hasTouch:true, serviceWorkers:'block' });
  page.setDefaultTimeout(11000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/WebGPU:|GPUValidation|\[jobs\]/.test(m.text())) errors.push(m.text()); });
  await page.route('**/*', route => {
    const req = route.request();
    if (!req.url().startsWith(url)) return route.abort();
    if (req.url() === url + 'test-jobs') return route.fulfill({ contentType:'text/html',
      body:'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/style.css"><body><canvas width="390" height="735" hidden></canvas>' });
    if (req.url() === url + 'account/premium/status') return route.fulfill({ json:{
      mode:'test', uid:'fixture', active:true, plan:'monthly', serverTime:Date.now(), expiresAt:Date.now()+600000,
    } });
    return req.method() === 'GET' ? route.continue() : route.abort();
  });
  await page.goto(url + 'test-jobs');
  const api = await page.evaluate(async () => {
    const { GraphicsApi } = await import('/js/graphics-api.js');
    const { Scene, PerspectiveCamera } = await import('/libs/three.module.js');
    const { makeSky, updateSky } = await import('/js/sky.js');
    const { climate } = await import('/js/climate.js');
    const { gradeFor } = await import('/js/postfx.js');
    const graphics = window.graphics = new GraphicsApi({setApi(){}},console.error);
    graphics.onStatus = () => {};
    graphics.onFailure = () => true;
    window.cleanup = () => graphics.release();
    await graphics.select('webgpu');
    graphics.world(true);
    const gpu = graphics.backend;
    if (!gpu?.device || gpu.context !== gpu.canvas.getContext('webgpu') ||
        gpu.device.adapterInfo.isFallbackAdapter) throw Error('Hardware WebGPU is required');
    const scene = new Scene(), camera = new PerspectiveCamera(60,390/735,.05,1100);
    const sky = makeSky(scene);
    updateSky(sky,.68,camera,scene,0);
    const renderer = { domElement:document.querySelector('canvas'), info:{render:{frame:0}},
      shadowMap:{}, toneMappingExposure:.89 };
    const settings = { shadows:false, shadowRes:1024, preset:'medium', bloom:false, ao:false, rays:false };
    if (!graphics.render({ renderer,scene,camera,sky,climate,settings,grade:gradeFor(sky.warm,sky.nightK),
      blur:0,vertical:1,flare:0 })) throw Error('No WebGPU frame');
    await gpu.device.queue.onSubmittedWorkDone();
    window.checkApi = () => graphics.active === 'webgpu' && gpu.canvas.isConnected &&
      gpu.context.getConfiguration().device === gpu.device;
    if (!checkApi()) throw Error('Inactive graphics API');
    return [graphics.active, gpu.label];
  });
  assert.equal(api[0],'webgpu');
  t.diagnostic(api.join(' '));
  const balance = await page.evaluate(async () => {
    const { loadCity, chunkKey, pointInPolygon } = await import('/js/geo.js');
    const { buildingPlan, planToWorld } = await import('/js/interiors.js');
    const { makePhone } = await import('/js/phone.js');
    const { makePhoneHome } = await import('/js/phone-home.js');
    const { activityRegistry } = await import('/js/premium/runtime.js');
    const { bindPremiumAccount } = await import('/js/premium/access.js');
    const { catalog } = await import('/js/premium/homes/catalog.js');
    const { bindHomes, insideHome } = await import('/js/premium/homes/model.js');
    const { install } = await import('/js/premium/jobs/install.js');
    const wallet = await import('/js/wallet.js');
    const city = await loadCity('data/regions/cz/manifest.json');
    const hold = city.holdTiles(2300,-2200,1);
    await hold.ready;
    const home = catalog[0];
    const f = city.buildings.find(b => b._id === home.buildingId);
    const cell = city.chunkIndex.get(chunkKey(...f.o[0]));
    const plan = buildingPlan(f,cell.roads,cell.buildings,222);
    const floor = plan.floors[home.floor];
    const door = floor.units.find(u => u.door.id === home.flat).door;
    const player = { pos:planToWorld(plan.fr,door.u,door.v + door.side*1.2,{}), y:floor.y, grounded:true };
    const model = { plan, interiorBuilt:true };
    const interiors = { models:new Map([[plan.id,model]]), visit:{rooms:{model}},
      modelAt:(x,z) => pointInPolygon(x,z,plan.ring) ? model : null };
    await bindPremiumAccount('fixture',true);
    const phone = makePhone({});
    const phoneHome = makePhoneHome({phone,campaign:()=>null,balance:wallet.money});
    const registry = activityRegistry(), signal = new AbortController();
    const ctx = window.ctx = { game:{mode:'play'}, signal:signal.signal, phone, phoneHome, player, wallet,
      showPhone: s => phone.show(s), world:{interiors,terrain:{heightAt:()=>222}}, hint:()=>{},
      worldMap:{setWaypoint(x,z) { this.waypoint = x === null ? null : {x,z}; }},
      account:()=>({uid:'fixture'}), career:{homeState:()=>undefined}, profileKey:()=>'cz:jobs:fixture',
      registerActivity:registry.register, isBusy:({except})=>registry.busy(except),
      regionId:()=>'cz', get graphicsApi() { return graphics.active; } };
    const homes = bindHomes(ctx);
    if (insideHome() !== home) throw Error('Not inside studio');
    const jobs = install(ctx);
    window.cleanup = () => {
      signal.abort(); jobs.dispose(); phone.close(); homes.dispose(); hold.release(); graphics.release();
    };
    window.arrive = () => {
      if (!checkApi() || !registry.mission()) throw Error('No WebGPU job');
      player.pos = {...ctx.worldMap.waypoint};
      player.y = 222;
      homes.check();
      jobs.step(.5);
      phone.show(phoneHome);
      return player.pos;
    };
    phone.show(phoneHome);
    return wallet.money();
  });
  const button = name => page.getByRole('button',{name,exact:true});
  const app = page.locator('[data-app=jobs]');
  const checkWidth = () => page.locator('.atc-job').evaluate(el => el.scrollWidth <= el.clientWidth + 1);
  await app.tap();
  await button('Připravit doma').tap();
  await page.locator('[data-action=role-1]').tap();
  assert.ok(await checkWidth());
  await button('Vyrazit sólo').tap();
  for (const [i,stop] of STOPS.entries()) {
    await button('Navigovat k cíli').tap();
    const pos = await page.evaluate(() => arrive());
    assert.deepEqual(pos,{x:stop.x,z:stop.z});
    await app.tap();
    await page.locator('.job-pad').waitFor();
    assert.ok(await checkWidth());
    const arrows = await page.locator('.job-arrows span').allTextContents();
    let at = Number(await page.locator('.job-pad [aria-current]').textContent());
    for (const arrow of arrows) {
      at += {'↑':-3,'←':1,'↓':3,'→':-1}[arrow];
      if (i) await page.keyboard.press(String(at));
      else await page.locator('[data-action=tap-' + at + ']').tap();
    }
  }
  await button('Hrát znovu').click();
  assert.equal(await page.evaluate(() => ctx.wallet.money()), balance + REWARD);
  await button('Navigovat domů').waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(() => checkApi() && !ctx.phone.isOpen));
  assert.deepEqual(errors,[]);
});
