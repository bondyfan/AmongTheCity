// One hardware WebGPU page per invocation. Run via atc-heavy with
// ATC_WORLD_SETTINGS=1, optionally TOUCH=1 and CAPTURE_DIR.
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const { ATC_WORLD_SETTINGS, PLAYWRIGHT_MODULE, CAPTURE_DIR, TOUCH } = process.env;
const mobile = TOUCH === '1';
const sizes = mobile ? [[844,390],[667,375],[568,320],[956,440]]
  : [[1280,800],[720,520],[390,844],[320,568]];

test('settings, delayed account, Premium, Dev, private and public rooms on WebGPU', {
  skip: ATC_WORLD_SETTINGS !== '1', timeout:120000,
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const { createServer } = await import('vite');
  const { chromium } = await import(PLAYWRIGHT_MODULE || 'playwright-core');
  let browser, page, server, profile = {};
  const errors = [];
  const admin = 'p' + 'a'.repeat(32);
  t.after(async () => {
    await page?.evaluate(() => window.cleanup?.()).catch(() => {});
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server?.close();
  });
  server = await createServer({ configFile:false, logLevel:'error', optimizeDeps:{noDiscovery:true},
    resolve:{alias:{three:resolve('libs/three.module.js')}},
    server:{host:'127.0.0.1', port:0, watch:null, hmr:false} });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({isMobile:mobile,hasTouch:mobile,locale:'cs-CZ',serviceWorkers:'block',
    viewport:{width:sizes[0][0],height:sizes[0][1]}});
  page.setDefaultTimeout(9000);
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => {
    if (/GPUValidation|WebGPU:|WGSL|^Error/.test(msg.text())) errors.push(msg.text().slice(0,200));
  });
  await page.route('**/*', route => {
    const req = route.request(), url = req.url();
    if (url === base+'settings-check') return route.fulfill({ contentType:'text/html', body:
      '<!doctype html><html lang="cs"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      ['style','touch','mobile-screen','webapp'].map(n => '<link rel="stylesheet" href="/css/'+n+'.css">').join('') +
      '<body><div id="game"><canvas width="840" height="420" hidden></canvas></div></body></html>' });
    if (url === base+'account/profile') return route.fulfill({json:profile});
    if (url === base+'account/premium/status') return route.fulfill({json:{
      uid:profile.uid, mode:'test', active:true, plan:'monthly', serverTime:Date.now(), expiresAt:Date.now()+3600000,
    }});
    if (url.startsWith(base) && req.method() === 'GET') return route.continue();
    errors.push('Unexpected request ' + req.method());
    return route.abort();
  });
  await page.goto(base+'settings-check');
  const gpu = await page.evaluate(async () => {
    const { GraphicsApi } = await import('/js/graphics-api.js');
    const graphics = new GraphicsApi({setApi(){}}, console.error);
    window.cleanup = () => graphics.release();
    graphics.onStatus = () => {};
    graphics.onFailure = () => true;
    await graphics.select('webgpu');
    graphics.world(true);
    const device = graphics.backend?.device;
    if (!device || device.adapterInfo.isFallbackAdapter) throw Error('Hardware WebGPU is required');
    const { Scene, PerspectiveCamera, Fog } = await import('/libs/three.module.js');
    const { makeSky, updateSky } = await import('/js/sky.js');
    const { climate } = await import('/js/climate.js');
    const { gradeFor } = await import('/js/postfx.js');
    const camera = new PerspectiveCamera(55, 2, .1, 1500);
    const scene = new Scene();
    scene.fog = new Fog(0xbfd3df, 180, 900);
    camera.position.set(0,1.7,8);
    const sky = makeSky(scene);
    updateSky(sky,.48,camera,scene);
    const renderer = { domElement:document.querySelector('canvas'),info:{render:{frame:0}},
      shadowMap:{needsUpdate:true},toneMappingExposure:sky.exposure };
    if (!graphics.render({renderer,scene,camera,sky,climate,grade:gradeFor(0,0),blur:0,vertical:1,flare:0,
      settings:{preset:'medium',shadowRes:1024,shadows:false,ao:false,rays:false}})) throw Error('No frame');
    await device.queue.onSubmittedWorkDone();
    window.active = () => {
      const ctx = graphics.backend?.canvas.getContext('webgpu');
      return graphics.active === 'webgpu' && ctx instanceof GPUCanvasContext &&
        ctx === graphics.backend.context && ctx.getConfiguration().device === device;
    };
    return [active(), graphics.active, graphics.backend.label];
  });
  assert.ok(gpu[0]);
  t.diagnostic('Active ' + gpu.slice(1).join(' '));
  assert.equal(await page.evaluate(async () => {
    const { MOBILE } = await import('/js/mobile.js');
    document.documentElement.classList.toggle('mobile', MOBILE);
    await import('/js/premium/pricing/keys.js');
    window.profileApi = await import('/js/account.js');
    window.access = await import('/js/premium/access.js');
    window.room = await import('/js/premium/rooms/environment.js');
    window.ui = await import('/js/settings.js');
    window.changes = [];
    window.votes = [];
    window.live = ui.initSettings((s,k) => {
      if (s !== live) throw Error('Settings reference changed');
      changes.push(k ?? 'all');
    }, (...args) => votes.push(args));
    window.worldValues = () => ['season','weather','traffic','policeOff','peds','police'].map(k => live[k]);
    return MOBILE;
  }),mobile);
  const state = () => page.evaluate(() => worldValues());
  const normal = ['auto','auto',120,false,60,.7];
  const click = selector => mobile ? page.locator(selector).tap() : page.locator(selector).click();
  const world = '.atc-set-page[data-tab=world]';
  const dev = '.atc-set-page[data-tab=dev]';
  const tab = name => click('.atc-set-tab[data-tab='+name+']');
  const select = (key, value, root=world) => click(root+' .sw-'+key+' button[value="'+value+'"]');
  async function shot(name) {
    assert.ok(await page.evaluate(() => active()));
    if (!CAPTURE_DIR) return;
    await mkdir(CAPTURE_DIR,{recursive:true});
    if (mobile) await page.waitForTimeout(300); // Let the platform tap highlight fade.
    else await page.mouse.move(2,2);
    await page.screenshot({path:resolve(CAPTURE_DIR,name+'.png')});
  }
  const login = async info => {
    profile = info;
    await page.evaluate(async () => { await profileApi.request('profile'); await access.refreshPremium(); });
  };
  const setAdmin = active => page.evaluate(enabled => access.setAdminPremium(profileApi.account().uid,enabled),active);
  const room = active => page.evaluate(on => window.room.applyRoomRules(on ?
    {hour:15,traffic:true,police:true,weather:'fog'} : null),active);
  await click('#atc-gear');
  await tab('world');
  assert.equal(await page.locator('#atc-set [name=season], #atc-set [name=weather], .sw-toggle').count(),0);
  assert.deepEqual(await state(),normal);
  await shot(mobile ? 'mobile-locked' : 'pc-locked');
  await click('.sw-locked');
  await page.getByRole('dialog',{name:/Premium/}).waitFor();
  assert.match(await page.locator('dialog.atc-premium').innerText(),/Svět pro jednoho/i);
  await page.keyboard.press('Escape');
  await page.locator('dialog.atc-premium').waitFor({state:'detached'});
  assert.ok(await page.locator('.sw-locked').isVisible());
  if (!mobile) assert.ok(await page.locator('.sw-locked').evaluate(node => document.activeElement === node));
  await login({uid:'paid',premiumBilling:'test'});
  assert.equal(await page.locator('#atc-set [data-tab=dev], #atc-set [data-tab=gfx] [name=weather]').count(),0);
  assert.equal(await page.evaluate(() => changes.at(-1)), 'all');
  await select('season','summer');
  if (!mobile) {
    await page.keyboard.press('ArrowLeft');
    assert.equal((await state())[0],'spring');
    await page.keyboard.press('ArrowRight');
    assert.equal((await state())[0],'summer');
  }
  await select('weather','snow');
  assert.deepEqual(await state(),['winter','snow',120,false,60,.7]);
  await select('season','autumn');
  assert.deepEqual(await state(),['autumn','auto',120,false,60,.7]);
  await select('weather','rain');
  await select('traffic','60');
  await click(world+' .sw-toggle');
  const mine = ['autumn','rain',60,true,60,.7];
  assert.deepEqual(await state(),mine);
  assert.deepEqual(await page.evaluate(() => changes.slice(-3)), ['weather','traffic','policeOff']);
  assert.ok(await page.evaluate(() => {
    window.stale = document.querySelector('.sw-toggle');
    return stale.getAttribute('aria-checked') === 'false';
  }));
  for (const [width,height] of sizes) {
    const size = width+'x'+height;
    await page.setViewportSize({width,height});
    await shot('world-'+size);
    const layout = await page.evaluate(() => {
      const panel = document.querySelector('#atc-set');
      const body = panel.querySelector('.atc-set-body');
      const rect = panel.getBoundingClientRect();
      const clipped = [...panel.querySelectorAll('.atc-set-page.on button, .atc-set-tab')].filter(el =>
        el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > rect.right).map(el => el.innerText);
      return {clipped, scroll:body.scrollHeight-body.clientHeight, overflow:body.scrollWidth-body.clientWidth,
        sizeOK:rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
        choices:panel.querySelectorAll('.sw-choice[aria-pressed=true]').length};
    });
    t.diagnostic(size+' '+JSON.stringify(layout));
    assert.deepEqual(layout.clipped,[]);
    assert.ok(layout.sizeOK && !layout.overflow && !layout.scroll && layout.choices === 3);
  }
  await page.setViewportSize({width:sizes[0][0],height:sizes[0][1]});
  if (!mobile) {
    const heading = await page.locator(world+' h3').first().boundingBox();
    await page.mouse.move(heading.x+5, heading.y+5);
    await page.mouse.down();
    await page.mouse.move(4,4);
    await page.mouse.up();
    assert.ok(await page.locator('#atc-set').isVisible());
    await page.mouse.down();
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1})));
    await page.mouse.up();
    assert.ok(await page.locator('#atc-set').isVisible());
  }
  await (mobile ? page.touchscreen.tap(4,4) : page.mouse.click(4,4));
  assert.ok(await page.locator('#atc-set').isHidden());
  const setRules = realistic => page.evaluate(async realistic => {
    const {setPlayRules} = await import('/js/playrules.js');
    setPlayRules({mode:'single',freeroam:true,realistic});
  }, realistic);
  await setRules(false);
  await click('#atc-gear');
  assert.ok(await page.locator(world+' .sw-toggle').isHidden());
  assert.ok(await page.locator(world+' .sw-rule').isVisible());
  await page.keyboard.press('Escape');
  await setRules(true);
  await click('#atc-gear');
  assert.ok(await page.locator(world+' .sw-toggle').isVisible());
  assert.deepEqual(await state(),mine);
  await room(true);
  assert.deepEqual(await state(),normal);
  assert.ok(await page.locator('button[data-tab=world]').isHidden());
  assert.equal(await page.evaluate(() => { stale.click(); return ui.climateSettings().weather; }), 'fog');
  assert.deepEqual(await state(),normal);
  await room(false);
  assert.deepEqual(await state(),mine);
  await tab('world');
  await page.evaluate(() => access.invalidatePremiumAccount());
  await page.evaluate(() => stale.click());
  assert.deepEqual(await state(),normal);
  assert.ok(await page.locator('.sw-locked').isVisible());
  await login({uid:'paid',premiumBilling:'test'});
  assert.deepEqual(await state(),mine);
  await login({uid:admin,devModeMs:3600000});
  assert.deepEqual(await state(),normal);
  await select('season','spring');
  await select('traffic',240);
  await click(world+' .sw-toggle');
  await tab('dev');
  await page.locator(dev+' select[name=season]').evaluate(el => {
    el.value = 'summer';
    el.dispatchEvent(new Event('change'));
  });
  assert.equal((await state())[0],'summer');
  await select('weather','snow',dev);
  await page.locator(dev+' select[name=peds]').selectOption('12');
  await page.locator(dev+' select[name=police]').selectOption('0');
  await click(dev+' .sw-toggle');
  assert.deepEqual(await state(),['winter','snow',240,false,12,0]);
  await page.locator('.atc-set-body').evaluate(el => {el.scrollTop=0;});
  await shot(mobile ? 'mobile-dev' : 'pc-dev');
  assert.ok(await setAdmin(false));
  assert.deepEqual(await state(),normal);
  await tab('world');
  assert.ok(await page.locator('.sw-locked').isVisible());
  await tab('dev');
  await select('weather','fog',dev);
  await click(dev+' .sw-toggle');
  assert.deepEqual(await state(),['auto','fog',120,true,60,.7]);
  await room(true);
  assert.deepEqual(await state(),normal);
  assert.ok(await page.locator('#atc-dev-day').isHidden());
  assert.ok(await page.locator(dev+' select[name=peds]').isDisabled());
  await room(false);
  assert.ok(await setAdmin(true));
  assert.deepEqual(await state(),['spring','auto',240,true,12,0]);
  await page.evaluate(() => { ui.shareWorld(); ui.setRoomSeason('summer'); });
  assert.deepEqual(await state(),normal);
  assert.equal(await page.evaluate(() => ui.climateSettings().season),'summer');
  assert.ok(await page.locator(dev+' .sw-toggle').isHidden());
  assert.ok(await page.locator(dev+' .sw-fields').isHidden());
  await page.getByRole('button',{name:'Navrhnout období'}).click();
  assert.deepEqual(await page.evaluate(() => votes),[['season','summer']]);
  assert.ok(await setAdmin(false));
  assert.ok(await setAdmin(true));
  assert.deepEqual(await state(),normal);
  await login({});
  assert.equal(await page.locator('button[data-tab=dev]').count(),0);
  assert.deepEqual(await state(),normal);
  assert.ok(await page.evaluate(() => active()));
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#atc-set').isHidden());
  assert.deepEqual(errors,[]);
});
