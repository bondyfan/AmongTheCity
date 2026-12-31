import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createServer } from 'vite';

// A single isolated shop, with real panels, vehicles, WebGPU device and
// wallet. Only the account status, player and map around the door are fixtures.
test('WebGPU showroom, street, consent and mobile Free selection', {
  skip: !process.env.PLAYWRIGHT_MODULE && 'Set PLAYWRIGHT_MODULE to playwright-core/index.mjs for the local browser check',
}, async () => {
  assert.ok(process.env.ATC_HEAVY_SLOT);
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const server = await createServer({
    configFile:false, publicDir:false, logLevel:'error', optimizeDeps:{noDiscovery:true},
    resolve:{alias:{three:resolve('libs/three.module.js')}},
    server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
  });
  let browser,page,paid = false;
  const errors = [];
  try {
    await server.listen();
    browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
    page = await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:800}});
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',e=>{ if (/GPUValidationError|TypeError|ReferenceError/.test(e.text())) errors.push(e.text()); });
    await page.route('**/fleet-test', route => route.fulfill({ contentType:'text/html', body:
      '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/showroom.css"><body></body>' }));
    await page.route('**/account/premium/status', route => route.fulfill({ json:{
      mode:'test',uid:'fixture',active:paid,plan:'monthly',serverTime:Date.now(),expiresAt:Date.now()+3600000,
    }}));
    await page.goto(server.resolvedUrls.local[0]+'fleet-test');
    await page.evaluate(async () => {
      await import('/js/premium/pricing/keys.js');
      const { Scene } = await import('/libs/three.module.js');
      const { Vehicles } = await import('/js/vehicles.js');
      const { Garage } = await import('/js/garage.js');
      const { ShowSales } = await import('/js/stores/showsales.js');
      const { DisplayCars } = await import('/js/stores/showroom.js');
      const { SHOW_CARS } = await import('/js/stores/showlayout.js');
      // Tuning requires a real active WebGPU context. The sales controls no
      // longer create a second renderer or a preview canvas.
      const adapter = await navigator.gpu.requestAdapter();
      const device = await adapter.requestDevice();
      const context = document.createElement('canvas').getContext('webgpu');
      context.configure({device,format:navigator.gpu.getPreferredCanvasFormat()});
      if (!(context.getConfiguration()?.device instanceof GPUDevice)) throw Error('WebGPU inactive');
      const { CarPanel } = await import('/js/shoppanel.js');
      const wallet = await import('/js/wallet.js');
      const access = await import('/js/premium/access.js');
      const offers = await import('/js/premium/offers/install.js');
      const fleet = await import('/js/premium/fleet/install.js');
      await access.bindPremiumAccount('fixture',true);
      wallet.setMoney(20000000);
      const vehicles = new Vehicles(new Scene());
      const world = {city:{chunkIndex:new Map([['0,0',{}]])},terrain:{ready:()=>true,heightAt:()=>0},
        stores:{list:[],peers:new Map(),at:()=>null,d:{hour:()=>12}},surfaceY:()=>({y:0}),walkY:()=>0};
      const h = {world,vehicles,game:{mode:'play'},player:{pos:{x:20,z:20},y:0},parked:[],parkedFleet:[],
        isBusy:()=>false,profileKey:()=>'sample',signal:new AbortController().signal,
        get graphicsApi() { return context.getConfiguration()?.device===device ? 'webgpu' : null; }};
      const g = new Garage(h);
      h.career = {debug:{garage:g},ownedVehicle:()=>g.car};
      const store = new ShowSales(h,g,wallet,()=>true,()=>{});
      const place={x:20,z:20};
      store.near = [place];
      const stands=['fabia','tesla','golf4'].map((kind,slot)=>({
        ...SHOW_CARS[kind],kind,slot,id:'sample:'+slot,x:20+slot*8,z:32,heading:0,
      }));
      const row=new DisplayCars(stands,{cars:{parked:h.parked,add:(...args)=>vehicles.add(...args),
        remove:c=>vehicles.remove(c),driving:()=>null,riding:()=>null}},[]);
      store.lots.set(place,{shop:row,dispose:()=>row.dispose()});
      function approach(kind) {
        const {car}=row.cars.find(e=>e.car.kind===kind);
        Object.assign(h.player.pos,{x:car.x+1.6,z:car.z});
        if (!store.open()) throw Error('No car at display');
      }
      if (store.open()) throw Error('An empty marker opened a sale');
      const b = new CarPanel({garage:g,money:wallet.money,onBuy:(c,q)=>g.buy(c,q)});
      const modules = [fleet.install(h),offers.install(h)];
      window.shop = {g,h,b,store,access,wallet,approach,dispose() {
        store.dispose(); b.close(); context.unconfigure(); device.destroy();
        for (const m of modules) m.dispose();
      }};
      approach('fabia');
    });
    const check = async () => {
      assert.equal(await page.evaluate(()=>shop.h.graphicsApi),'webgpu');
      assert.equal(await page.locator('.show-list,.show-studio,.show-detail canvas').count(),0);
      assert.equal(await page.evaluate(()=>shop.store.target()?.entry?.car.kind),
        await page.locator('.show-detail').getAttribute('data-kind'));
    };
    const btn = name => page.getByRole('button',{name});
    const state = () => page.evaluate(()=>[shop.g.car.kind,shop.g.count,shop.h.parked.filter(c=>!c._show).length,shop.wallet.money()]);
    await check();
    await btn(/^Koupit za/).click();
    const first = await state();
    assert.deepEqual(first.slice(0,3),['fabia',1,1]);
    await page.evaluate(()=>shop.approach('tesla'));
    await check();
    await btn('Zelená').click();
    assert.equal(await page.locator('dialog[open]').count(),0);
    await btn(/Nechat si obě auta/).click();
    await page.locator('dialog.atc-offer[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('dialog.atc-offer').waitFor({state:'detached'});
    assert.equal(await btn('Zelená').getAttribute('aria-pressed'),'true');
    await btn(/^Protiúčet/).click();
    await btn('Zpět').click();
    assert.deepEqual(await state(),first);
    paid = true;
    await page.evaluate(()=>shop.access.refreshPremium());
    const saved = await page.evaluate(async () => {
      const { editCar } = await import('/js/premium/tuning/model.js');
      const fleet = await import('/js/premium/fleet/model.js');
      const { h, access } = shop;
      return editCar(h,fleet,access,fleet.activeCarId()).save({plate:'ABC12345',paint:'#deadbe'});
    });
    assert.ok(saved.id);
    await btn(/^Přikoupit/).click();
    assert.deepEqual(await state(),['tesla',2,1,first[3]-1500000]);
    assert.equal(await page.evaluate(()=>shop.g.car.color),0x367062);
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>shop.approach('golf4'));
    await check();
    assert.equal(await page.evaluate(()=>{const b=document.querySelector('.show-detail');return b.scrollWidth<=b.clientWidth+1;}),true);
    paid = false;
    await page.evaluate(()=>shop.access.refreshPremium());
    const row = page.locator('.show-trade .pr-title').filter({hasText:'ABC12345'});
    assert.equal(await row.locator('span').evaluate(s=>s.style.backgroundColor),'rgb(222, 173, 190)');
    await btn('Ponechat').last().click();
    await btn('Potvrdit výběr').click();
    assert.deepEqual((await state()).slice(0,3),['fabia',2,1]);
    await page.keyboard.press('Escape');
    await page.evaluate(()=>{
      Object.assign(shop.h.player.pos,{x:20,z:20});
      const c = shop.h.vehicles.add('octavia',20,21,0,0xfefefe,0);
      shop.h.parked.push(c);
      shop.b.show(shop.g.view(c));
    });
    await btn(/^Protiúčet/).click();
    assert.match(await page.locator('.atc-pn-back.atc-open').innerText(),/Odevzdáš .*ABC12345/);
    assert.deepEqual((await state()).slice(0,2),['fabia',2]);
    await btn(/^Potvrdit výměnu/).click();
    assert.deepEqual((await state()).slice(0,3),['octavia',2,1]);
    assert.equal(await page.locator('.atc-pn-back.atc-open').count(),0);
    await page.setViewportSize({width:1280,height:800});
    await page.evaluate(()=>shop.b.showFleet());
    const card = page.locator('.atc-pn-back.atc-open .atc-pn');
    const title = await card.locator('h2').boundingBox();
    await page.mouse.move(title.x+8,title.y+6);
    await page.mouse.down();
    await page.mouse.move(7,7,{steps:4});
    await page.mouse.up();
    assert.equal(await card.count(),1);
    await page.mouse.click(7,7);
    assert.equal(await card.count(),0);
    assert.deepEqual(errors,[]);
  } catch (e) {
    if (page && !page.isClosed()) console.error(errors, (await page.locator('body').innerText()).slice(-400));
    throw e;
  } finally {
    await page?.evaluate(()=>window.shop?.dispose()).catch(()=>{});
    await page?.close().catch(()=>{});
    await browser?.close().catch(()=>{});
    await server.close();
  }
});
