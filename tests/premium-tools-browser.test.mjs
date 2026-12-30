// Run individually through atc-heavy with ATC_TOOLS_BROWSER=1, --test-concurrency=1.
// One isolated WebGPU scene. Only the local account status endpoint is mocked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';

test('Roman, workshop, door puzzle and diagnostic history in one WebGPU page',
  { skip:process.env.ATC_TOOLS_BROWSER !== '1' },async () => {
    assert.ok(process.env.ATC_HEAVY_SLOT,'Run via atc-heavy');
    const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
    const { createServer } = await import('vite');
    const cacheDir = await mkdtemp(join(tmpdir(),'atc-tools-'));
    let server, browser, page, active = false;
    const errors = [];
    const button = name => page.getByRole('button',{name,exact:true});
    const tap = name => button(name).tap();
    const check = async name => {
      const layout = await page.locator('.atc-open .atc-pn-body').evaluate(node => ({
        client:node.clientWidth, width:node.scrollWidth, height:node.clientHeight,
      }));
      assert.ok(layout.height > 100 && layout.width <= layout.client+1,name + ' ' + JSON.stringify(layout));
      if (process.env.CAPTURE_DIR) await page.screenshot({path:join(process.env.CAPTURE_DIR,name+'.png')});
    };
    try {
      server = await createServer({ cacheDir, configFile:false, server:{ host:'127.0.0.1', port:0, hmr:false, watch:null },
        resolve:{ alias:{ three:resolve('libs/three.module.js') } }, optimizeDeps:{noDiscovery:true}, logLevel:'error' });
      await server.listen();
      const url = server.resolvedUrls.local[0];
      browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio'] });
      page = await browser.newPage({ viewport:{width:375,height:720},hasTouch:true,isMobile:true,serviceWorkers:'block' });
      page.setDefaultTimeout(10000);
      page.on('pageerror',e => errors.push(e.message));
      page.on('console',m => { if (/Dílna:|\[premium\]|WebGPU:|GPUValidation/.test(m.text())) errors.push(m.text()); });
      await page.route('**/*',r => {
        const path = r.request().url();
        if (path === url+'tool-fixture') return r.fulfill({ contentType:'text/html',body:
          '<!doctype html><html class="mobile" lang="cs"><meta name="viewport" content="width=device-width, initial-scale=1">'+
          '<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/dealer.css">'+
          '<link rel="stylesheet" href="/css/touch.css"><body><canvas width="375" height="720" hidden></canvas></body></html>' });
        if (path === url+'account/premium/status') return r.fulfill({
          json:{mode:'test', uid:'test-tools', active, plan:'monthly', serverTime:Date.now(), expiresAt:Date.now()+3600000},
        });
        return path.startsWith(url) && r.request().method() === 'GET' ? r.continue() : r.abort();
      });
      await page.goto(url+'tool-fixture');
      const api = await page.evaluate(async () => {
        const { GraphicsApi } = await import('/js/graphics-api.js');
        const graphics = new GraphicsApi({setApi(){}},console.error);
        graphics.onStatus = () => {};
        graphics.onFailure = error => { console.error('WebGPU:',error); return true; };
        await graphics.select('webgpu');
        const gpu = graphics.backend;
        if (!(gpu?.device instanceof GPUDevice) || gpu.context !== gpu.canvas.getContext('webgpu') ||
            gpu.device.adapterInfo.isFallbackAdapter) throw Error('Hardware WebGPU unavailable');
        graphics.world(true);
        window.cleanup = () => graphics.release();
        await import('/js/premium/pricing/keys.js');
        const [{ Dealer },{ Armory },{ Bag },{ withTrunkFinds },{ Scene, PerspectiveCamera },{ createCarTheft },access,wallet,
          { createPremiumRuntime }] = await Promise.all([
          import('/js/dealer.js'),import('/js/armory.js'),import('/js/stores/cart.js'),import('/js/hunting/trunk-finds.js'),
          import('/libs/three.module.js'),import('/js/theft/index.js'),import('/js/premium/access.js'),
          import('/js/wallet.js'),import('/js/premium/runtime.js')]);
        const player = { pos:{x:0,z:0}, y:10, cancelBoarding(){ this.boarding = null; } };
        const bag = new Bag(withTrunkFinds(localStorage),'tools-test');
        const car = {kind:'fabia', parkIdx:1, x:1,z:0,y:10, speed:0, mesh:{parent:{}}, seats:[], _lockDraw:.99, _lockTried:true};
        const road = {d:1,n:'Palackého třída',t:'residential',p:[[190,28],[250,28]]};
        const world = { walkY:()=>10,collide:()=>false,stores:{bag},city:{chunkIndex:new Map([['1,0',{roads:[road]}]])} };
        const phone = { isOpen:false };
        const map = { waypoint:null, setWaypoint(x,z) {this.waypoint = x === null ? null : {x,z};} };
        const dealer = new Dealer({ scene:new Scene(),world,player,map,phone,foot:{arms:new Armory(null,false)},
          cars:()=>[],blocked:()=>false,walking:()=>true,input:{cancelCombat(){}} });
        dealer.arrange(player.pos);
        Object.assign(player.pos,dealer.place.door);
        player.y = dealer.place.y;
        const { makeSky, updateSky } = await import('/js/sky.js');
        const { climate } = await import('/js/climate.js');
        const { gradeFor } = await import('/js/postfx.js');
        const scene = dealer.scene, sky = makeSky(scene);
        const camera = new PerspectiveCamera(60,innerWidth/innerHeight,.05,1600);
        dealer.van.pose(1,1);
        dealer.van.frame(camera,.6);
        updateSky(sky,.5,camera,scene);
        const renderer = { domElement:document.querySelector('canvas'), info:{render:{frame:0}},
          shadowMap:{needsUpdate:true},toneMappingExposure:sky.exposure };
        if (!graphics.render({ renderer, scene, camera, sky, climate, grade:gradeFor(0,0), blur:0, vertical:1, flare:0,
          settings:{preset:'medium',shadowRes:1024,shadows:true,ao:false,rays:false} })) throw Error('Dealer render failed');
        await gpu.device.queue.onSubmittedWorkDone();
        if (graphics.active !== 'webgpu' || gpu.context.getConfiguration().device !== gpu.device)
          throw Error('WebGPU not active');
        const theftActivity = createCarTheft({ dealer,phone,map,bag,player,world,enabled:()=>true,driving:()=>null,
          parked:()=>[car],loan:()=>null,claimed:()=>false,vehicles:{cars:new Set([car])},driverless:{active:new Set()},
          ready:()=>!dealer.open,health:()=>100,orientation(){},resetInput(){},carName:()=>'Fabia',notify(){} });
        await access.bindPremiumAccount('test-tools',true);
        const ctx = { profileKey:() => 'cz:test-tools', theftActivity, isBusy:() => theftActivity.busy };
        const runtime = createPremiumRuntime(ctx,{
          './offers/install.js':()=>import('/js/premium/offers/install.js'),
          './tools/install.js':()=>import('/js/premium/tools/install.js'),
        });
        await runtime.ready;
        function open() {
          if (!dealer.use()) throw Error('Dealer unavailable');
          dealer.step(1.7,0);
        }
        window.fx = { runtime, player, car, open, dealer, access, wallet, theftActivity };
        open();
        return [graphics.active,gpu.label];
      });
      assert.equal(api[0],'webgpu');
      console.log('Active API after rendering Roman',api);
      await tap('Dílna');
      await tap('Laguna');
      await tap('Pruhy');
      assert.equal(await page.locator('dialog[open]').count(),0);
      await tap('Zobrazit nářadí');
      assert.equal(await page.locator('.tt-buy:enabled').count(),1);
      await page.locator('.tt-buy').first().tap();
      assert.equal(await page.evaluate(() => fx.wallet.money()),2150);
      await tap('Dílna');
      await tap('Laguna');
      await tap('Pruhy');
      await check('free');
      assert.match(await page.locator('.tw-footer').innerText(),/Vlastní vzhled nářadí uložíš s Premium\./);
      await tap('O Premium');
      await page.locator('.atc-offer[open]').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.atc-offer[open]').waitFor({state:'detached'});
      assert.equal(await button('Pruhy').getAttribute('aria-pressed'),'true');
      active = true;
      await page.evaluate(() => fx.access.refreshPremium());
      await tap('Uložit a nasadit');
      assert.equal(await page.evaluate(() => fx.wallet.money()),2150);
      await page.setViewportSize({width:667,height:375});
      await check('landscape');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.tt-workbench').count(),0);
      await page.evaluate(() => {
        fx.player.boarding = { veh:fx.car, door:{}, seat:0 };
        fx.theftActivity.handle(fx.car);
      });
      await page.locator('.atc-lock.atc-open').waitFor();
      assert.equal(await page.locator('.atc-lock .atc-pn-head').getAttribute('title'),'Laguna · Pruhy');
      assert.equal(await page.locator('#alk-grip stop').nth(2).getAttribute('stop-color'),'#19b9ac');
      await check('lock');
      active = false;
      await page.evaluate(() => fx.access.refreshPremium());
      assert.ok(await page.evaluate(() => fx.theftActivity.busy));
      await page.keyboard.down('Space');
      // The first warning while the key is held is still a free fumble.
      // Only a reported miss should debit durability and appear in history.
      await page.waitForFunction(() => {
        const dial = document.querySelector('.atc-lock')?.dataset;
        return dial?.tone === 'bad' && dial.active === 'false';
      });
      await page.keyboard.up('Space');
      await page.keyboard.press('Escape');
      assert.ok(await page.evaluate(() => !fx.theftActivity.busy && !fx.car.unlocked));
      await page.evaluate(() => fx.open());
      await tap('Dílna');
      await tap('Tovární');
      await tap('Nasadit');
      await page.getByLabel('Uložené vzhledy').selectOption('bay.race');
      await tap('Nasadit');
      await tap('Diagnostika');
      assert.equal(await page.locator('.tw-report').count(),0);
      assert.match(await page.locator('.tw-footer').innerText(),/Diagnostiku výbavy odemkneš s Premium\./);
      active = true;
      await page.evaluate(() => fx.access.refreshPremium());
      assert.equal(await page.locator('.tw-report tbody tr').count(),5);
      assert.match(await page.locator('.tw-log').innerText(),/Počet chyb 1 · Opotřebení [1-9]\d? %/);
      await page.setViewportSize({width:320,height:680});
      await check('diagnostics');
      await page.setViewportSize({width:1060,height:760});
      await button('Vzhled').click();
      await check('workshop');
      const backdrop = page.locator('.atc-trunk.atc-open');
      await backdrop.evaluate(node => {
        function dispatch(type,pointerId) {
          node.dispatchEvent(new PointerEvent(type,{ bubbles:true,pointerId,clientX:8,clientY:8 }));
        }
        dispatch('pointerdown',1);
        dispatch('pointerup',2);
        dispatch('click',2);
        dispatch('pointerdown',3);
        dispatch('pointercancel',3);
        dispatch('pointerup',3);
        dispatch('click',3);
      });
      assert.ok(await page.evaluate(() => fx.dealer.open));
      const box = await page.locator('.tt-workbench').boundingBox();
      await page.mouse.move(box.x+4,box.y+4);
      await page.mouse.down();
      await page.mouse.move(8,8);
      await page.mouse.up();
      assert.ok(await page.evaluate(() => fx.dealer.open));
      await page.mouse.click(8,8);
      assert.ok(await page.evaluate(() => !fx.dealer.open));
      await page.evaluate(() => { fx.open(); fx.runtime.dispose(); });
      assert.equal(await button('Dílna').count(),0);
      await tap('Nářadí');
      assert.equal(await page.locator('.tt-buy').count(),4);
      // Check the remaining surfaces separately, without granting them to
      // the beginner above or changing any live player's career.
      const skins = await page.evaluate(async () => {
        const { createTools, TOOLS } = await import('/js/theft/trade/tools.js');
        const { createWorkshop } = await import('/js/premium/tools/model.js');
        const { openLockGame } = await import('/js/theft/lock/index.js');
        const { openStartGame } = await import('/js/theft/start/index.js');
        const equipment = createTools({ dealer:fx.dealer,enabled:()=>true,notify(){} });
        const model = createWorkshop({ profileKey:() => 'cz:instruments',premium:fx.access.hasPremium,
          equipment:{ ...equipment, atShop:() => fx.dealer.ready && fx.dealer.valid() } });
        for (let i=0;i<5;i++) equipment.handedOver();
        fx.wallet.setMoney(40000);
        for (const t of TOOLS.slice(1)) {
          if (!equipment.buy(t) || model.apply(t,'copper.mesh') !== 'saved') throw Error(t.name);
        }
        fx.dealer.cancel();
        fx.theftActivity.dispose();
        return [['lock',4],['lock',5],['start',3],['start',5]].map(([phase,tier]) => {
          const tool = equipment.toolFor(tier,phase);
          const game = (phase === 'lock' ? openLockGame : openStartGame)({tier,tool,seed:7,skill:0});
          model.observe(game.card,{tier,phase,tool});
          const title = game.card.querySelector('.atc-pn-head').title;
          game.close();
          return title;
        });
      });
      assert.deepEqual(skins,Array(4).fill('Měď · Mřížka'));
      assert.deepEqual(errors,[]);
    } finally {
      await page?.evaluate(() => window.cleanup?.()).catch(() => {});
      await page?.close().catch(() => {});
      await browser?.close().catch(() => {});
      await server?.close();
      await rm(cacheDir,{recursive:true,force:true});
    }
  });
