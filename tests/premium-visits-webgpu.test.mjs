// One game page. A private room fixture stands in for the other computer.
// The Free phone, visitor session, garage, actors and GPU backend are real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';

test('Free guest accepts on phone, enters WebGPU garage and leaves on disconnect', {
  timeout:90000, skip:process.env.ATC_VISITS_WEBGPU !== '1',
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio'] });
  let page;
  t.after(async () => {
    await page?.evaluate(() => window.cleanup?.()).catch(() => {});
    await page?.close().catch(() => {});
    await browser.close();
  });
  const errors = [];
  page = await browser.newPage({ viewport:{ width:960,height:540 }, hasTouch:true, serviceWorkers:'block' });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/GPUValidation|WebGPU:|shader error|\[visits\]/i.test(m.text())) errors.push(m.text().slice(0,200));
  });
  page.setDefaultTimeout(12000);
  const origin = 'http://127.0.0.1:54803/';
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url === origin) return route.fulfill({ contentType:'text/html', body:
      '<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"/libs/three.module.js"}}</script>'+
      '<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/phone-home.css"><body></body>' });
    if (!url.startsWith(origin)) return route.abort();
    const path = new URL(url).pathname;
    if (/^\/(js|libs|css)\/[\w/.-]+\.(js|css)$/.test(path)) return route.fulfill({ path:join(process.cwd(), path) });
    return route.abort();
  });
  await page.goto(origin);
  const api = await page.evaluate(async () => {
    const T = await import('three');
    const { GraphicsApi } = await import('/js/graphics-api.js');
    const { makeSky, updateSky } = await import('/js/sky.js');
    const { climate } = await import('/js/climate.js');
    const { gradeFor } = await import('/js/postfx.js');
    const graphics = window.graphics = new GraphicsApi({ setApi() {} }, console.error);
    window.cleanup = () => graphics.release();
    graphics.onStatus = () => {};
    await graphics.select('webgpu');
    graphics.world(true);
    const gpu = graphics.backend;
    if (!gpu?.device || gpu.context !== gpu.canvas.getContext('webgpu')) throw Error('Missing GPU');
    const city = new T.Scene(), sky = makeSky(city);
    const camera = new T.PerspectiveCamera(65,16/9,.05,1100);
    const domElement = document.createElement('canvas');
    domElement.width = 960;
    domElement.height = 540;
    document.body.append(domElement);
    const renderer = { domElement, info:{render:{frame:0}}, shadowMap:{}, toneMappingExposure:.89 };
    const settings = { shadows:false, shadowRes:1024, preset:'medium', bloom:true, ao:true, rays:false };
    const lightPools = { pools:{visible:false}, beams:{visible:false} };
    window.render = async view => {
      updateSky(sky,.68,view.camera,city,0);
      if (!graphics.render({ renderer,scene:view.scene,camera:view.camera,sky,climate,settings,lightPools,
        grade:gradeFor(sky.warm,sky.nightK),blur:0,vertical:1,flare:0 })) throw Error('Frame failed');
      await gpu.device.queue.onSubmittedWorkDone();
      if (graphics.active !== 'webgpu' || graphics.backend !== gpu || !gpu.canvas.isConnected ||
          gpu.context.getConfiguration().device !== gpu.device) throw Error('WebGPU inactive');
      return graphics.active;
    };
    return render({ scene:city, camera });
  });
  assert.equal(api, 'webgpu');
  await page.evaluate(async () => {
    const { install } = await import('/js/premium/visits/install.js');
    const garage = await import('/js/premium/garages/install.js');
    const { makePhone } = await import('/js/phone.js');
    const { input } = await import('/js/input.js');
    const { catalog } = await import('/js/premium/homes/catalog.js');
    const { rooms } = await import('/js/premium/rooms/bus.js');
    const { DEFAULTS, readRoom } = await import('/js/premium/rooms/protocol.js');
    window.visits = await import('/js/premium/visits/api.js');
    const phone = makePhone();
    const home = catalog[0];
    const hostId = 'ada', selfId = 'ema', roomId = 'friends', token = crypto.randomUUID();
    const ctl = new AbortController();
    const player = { pos:{x:home.x+12,z:home.z}, grounded:true, speed:0, y:0 };
    const ctx = {
      signal:ctl.signal, get graphicsApi() { return graphics.active; },
      phone, phoneHome:{ registerApp(a) { window.app = a; return () => { window.app = null; }; } },
      showPhone:s => phone.show(s), world:{ surfaceY:() => ({y:0}), interiors:{ models:new Map() } },
      isBusy:() => false, inInterior:() => !!window.room, input, player,
      game:{mode:'play'}, profileKey:() => 'free', regionId:() => 'cz', hint() {},
      openInterior(view) { window.room = view; return true; },
    };
    const receive = (type,extra = {}) => link.receive({
      roomId, fromId:hostId, isHost:true, channel:'visits', payload:{type,token,...extra},
    });
    const link = rooms.bind({ send({ payload, toId }) {
      if (toId !== hostId || payload.token !== token) throw Error('Wrong recipient');
      queueMicrotask(() => {
        if (payload.type === 'accept') receive('route', {homeId:home.id});
        if (payload.type === 'knock') receive('open', {data:{v:1,cars:[]}});
        if (payload.type === 'inside') receive('pulse', {people:[{id:hostId,pose:[0,-4,3]}]});
      });
      return true;
    } });
    window.cleanup = () => { ctl.abort(); link.dispose(); graphics.release(); };
    garage.install(ctx);
    install(ctx);
    link.publish(readRoom({
      id:roomId,selfId,hostId,region:'cz',settings:DEFAULTS,isHost:false,
      members:[{id:hostId,name:'Ada'},{id:selfId,name:'Ema'}],
    }));
    window.disconnect = () => link.publish(null);
    window.walkToGarage = () => { player.pos.x = home.x; phone.refresh(); };
    receive('invite', {place:'garage'});
    if (window.room || visits.currentVisit() || !app.badge()) throw Error('Missing consent');
    app.open();
  });
  const accept = page.getByRole('button', {name:'Přijmout pozvání'});
  await accept.waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => !!visits.currentVisit() || !app.badge()), false);
  await page.evaluate(() => app.open());
  await accept.tap();
  const enter = page.getByRole('button', {name:'Vstoupit do garáže'});
  await enter.waitFor({state:'visible'});
  assert.equal(await enter.isDisabled(), true);
  await page.evaluate(() => walkToGarage());
  await enter.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.room && visits.currentVisit()?.place === 'garage');
  await page.waitForFunction(() => {
    if (!room.step(.05,16/9)) throw Error('Garage closed');
    return room.scene.children.some(c => c.position.z === -4);
  });
  assert.equal(await page.evaluate(() => render(room)), 'webgpu');
  assert.equal(await page.getByRole('button', { name:/Vybrat auto|Návštěvy/ }).count(), 0);
  assert.equal(await page.evaluate(() => {
    disconnect();
    return visits.currentVisit() === null && !room.step(.05,16/9) &&
      !document.querySelector('.atc-garage-top');
  }), true);
  assert.deepEqual(errors, []);
});
