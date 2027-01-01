// One temporary Chrome page per run via atc-heavy. The iPhone case exercises
// missing browser APIs in Chromium, not an actual Safari installation.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createServer } from 'vite';

const { ATC_HEAVY_SLOT, PLAYWRIGHT_MODULE, CAPTURE_DIR, CASE = 'guide' } = process.env;
if (!ATC_HEAVY_SLOT || !['desktop', 'guide', 'play', 'denied'].includes(CASE)) throw Error('Run via atc-heavy with a valid CASE');
const { chromium } = await import(PLAYWRIGHT_MODULE || 'playwright-core');
const mobile = CASE !== 'desktop';
const tall = { width:440, height:956 }, wide = { width:956, height:440 };
let server, browser, page;
const errors = [];
const snap = async name => {
  if (CAPTURE_DIR) await page.screenshot({path:join(CAPTURE_DIR, name+'.jpg'), quality:85});
};
const rotate = async size => {
  await page.setViewportSize(size);
  await page.waitForFunction(show => document.querySelector('#atc-rotate').open === show, size.width <= size.height);
};
const checked = async selector => {
  await page.waitForFunction(selector => {
    const canvas = document.querySelector(selector);
    return canvas && (canvas.dataset.api || window.__atc?.graphicsApi) === 'webgpu' && canvas.width && canvas.height;
  }, selector, {timeout:150000});
  const result = await page.evaluate(selector => {
    const canvas = document.querySelector(selector);
    const device = canvas.getContext('webgpu')?.getConfiguration()?.device;
    return { api:canvas.dataset.api || window.__atc?.graphicsApi, device:device instanceof GPUDevice,
      fallback:device?.adapterInfo?.isFallbackAdapter, vendor:device?.adapterInfo?.vendor,
      visible:!!canvas.getClientRects().length };
  }, selector);
  console.log(selector, result);
  assert.ok(result.api === 'webgpu' && result.device && result.visible && result.fallback === false &&
    result.vendor && !/swiftshader|llvmpipe|software/i.test(result.vendor));
};
const fullscreen = () => page.locator('#atc-menu .atc-fullscreen');
async function nativeToggle() {
  await fullscreen().click();
  await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
  assert.equal(await fullscreen().getAttribute('aria-pressed'), 'true');
  await fullscreen().click();
  await page.waitForFunction(() => !document.fullscreenElement);
  assert.equal(await fullscreen().getAttribute('aria-pressed'), 'false');
}
async function guide() {
  assert.equal(await fullscreen().innerText(), 'Jak skrýt lišty');
  await fullscreen().tap();
  const help = page.locator('.atc-pn-back.atc-open');
  assert.match(await help.innerText(), /Skrýt panel nástrojů/);
  assert.match(await help.innerText(), /Otevřít jako webovou aplikaci/);
  await snap('iphone-guide');
  await rotate(tall);
  await page.keyboard.press('Escape');
  await page.touchscreen.tap(20,20);
  assert.ok(await help.isVisible());
  await rotate(wide);
  await page.keyboard.press('Escape');
  await help.waitFor({state:'detached'});
  await fullscreen().tap();
  await page.mouse.move(400,165);
  await page.mouse.down();
  await page.mouse.move(5,5);
  await page.mouse.up();
  assert.ok(await help.isVisible());
  await page.touchscreen.tap(5,5);
  await help.waitFor({state:'detached'});
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  assert.ok(await fullscreen().isVisible());
  await page.evaluate(() => {
    Object.defineProperty(navigator,'standalone',{value:true});
    window.dispatchEvent(new Event('pageshow'));
  });
  assert.equal(await page.locator('.atc-fullscreen:visible, .atc-install:visible').count(),0);
  await rotate(tall);
  await rotate(wide);
  assert.ok(await page.locator('.atc-welcome').isVisible());
}
async function layout() {
  const cdp = await page.context().newCDPSession(page);
  for (const [width,height,left,right] of [[956,440,62,0],[956,370,0,62],[667,315,44,44],[568,292,0,0]]) {
    await rotate({width,height});
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets:{left,right,bottom:21,top:0}});
    const boxes = await page.evaluate(() => ['.atc-welcome','.atc-multi','.atc-app-actions','#atc-gear','.atc-menu-title'].map(sel=>{
      const {x,y,right,bottom} = document.querySelector(sel).getBoundingClientRect();
      return {sel,x,y,right,bottom};
    }));
    console.log(width,height,left,right,boxes.map(b=>[b.sel,...[b.x,b.y,b.right,b.bottom].map(Math.round)]));
    await snap('menu-'+width+'-'+height);
    for (const b of boxes) assert.ok(b.x >= left && b.right <= width-right && b.y>=0 && b.bottom <= height-21, JSON.stringify(b));
    const [play, , actions, gear, title] = boxes;
    assert.ok(gear.x >= actions.right && play.y > actions.bottom && (title.right <= actions.x || title.y > actions.bottom));
    await page.locator('#atc-gear').tap();
    const panel = await page.locator('#atc-set.atc-open').boundingBox();
    assert.ok(panel && panel.x>=left && panel.x+panel.width<=width-right && panel.y+panel.height<=height-21);
    await page.keyboard.press('Escape');
  }
  await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets:{}});
  await rotate(wide);
}
// Both instruments have their own animation clock independent of city ticks.
async function puzzles() {
  const peak = await page.evaluate(async () => {
    const {openLockGame} = await import('/js/theft/lock/index.js');
    const {Lock} = await import('/js/theft/lock/mechanism.js');
    const spec = {tier:5,seed:42,tool:'decoder'};
    openLockGame(spec);
    return new Lock(spec).steps[0].peak;
  });
  const rail = await page.locator('.alk-rail').boundingBox();
  await page.touchscreen.tap(rail.x + rail.width*(peak+72)/144, rail.y + rail.height/2);
  async function checkClock(selector, attribute) {
    const cursor = page.locator(selector);
    const moving = value => page.waitForFunction(([selector,attribute,value]) =>
      document.querySelector(selector)?.getAttribute(attribute) !== value, [selector,attribute,value]);
    await moving(await cursor.getAttribute(attribute));
    await rotate(tall);
    const frozen = await cursor.getAttribute(attribute);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    assert.equal(await cursor.getAttribute(attribute),frozen);
    await rotate(wide);
    await moving(frozen);
    await page.keyboard.press('Escape');
    await cursor.waitFor({state:'detached'});
    console.log('Clock paused and resumed',selector);
  }
  await checkClock('.alk-mark','style');
  await page.evaluate(async () => {
    const {openStartGame} = await import('/js/theft/start/index.js');
    openStartGame({tier:3,seed:42,tool:'starter'});
  });
  await checkClock('.ats-cursor','transform');
}
async function play() {
  await page.locator('.atc-welcome').tap();
  await checked('.fp-stage canvas');
  assert.equal(await page.evaluate(()=>!!document.fullscreenElement), CASE==='play');
  assert.deepEqual(await page.evaluate(()=>window.attempts),['hide']);
  if (CASE === 'play') await page.evaluate(()=>document.exitFullscreen());
  await rotate(tall);
  await page.keyboard.press('Escape');
  await rotate(wide);
  assert.ok(await page.locator('.fp').isVisible());
  if (CASE === 'denied') {
    await page.keyboard.press('Escape');
    await fullscreen().tap();
    const help = page.locator('.atc-pn-back.atc-open');
    await help.waitFor();
    assert.match(await help.innerText(), /Skrýt panel nástrojů/);
    assert.match(await help.innerText(), /Otevřít jako webovou aplikaci/);
    assert.equal(await fullscreen().getAttribute('aria-pressed'), 'false');
    return;
  }
  const settings = () => page.evaluate(async () => {
    const {getSettings,quality} = await import('/js/settings.js');
    const {resScale,viewChunks,preset,graphicsApi} = getSettings();
    return {resScale,viewChunks,preset,graphicsApi,choice:quality.choice};
  });
  const original = await settings();
  assert.equal(original.choice,'auto');
  await page.getByRole('button',{name:'Začít v Pardubicích',exact:true}).tap();
  await page.locator('#enter-overlay .loading-footer').waitFor();
  await rotate(tall);
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await rotate(wide);
  await checked('#atc-webgpu');
  await page.waitForFunction(()=>document.querySelector('.welcome-film[data-shot]') && !document.querySelector('#enter-overlay'),null,{timeout:60000});
  const shot = () => page.locator('.welcome-film').getAttribute('data-shot');
  await rotate(tall);
  const first = await shot();
  const picture = () => page.evaluate(() => {
    const video = document.querySelector('.wf-montage video');
    return video && {paused:video.paused,time:video.currentTime};
  });
  const frame = await picture();
  if (frame) assert.ok(frame.paused);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  assert.equal(await shot(), first);
  assert.deepEqual(await picture(),frame);
  await rotate(wide);
  await page.waitForFunction(s=>document.querySelector('.welcome-film')?.dataset.shot !== s, first, {timeout:45000});
  console.log('Film',first,'->',await shot());
  await page.getByRole('button',{name:'Přeskočit film'}).tap();
  await page.locator('.touch-pad').waitFor({timeout:45000});
  await checked('#atc-webgpu');
  await snap('game');
  const pad = await page.locator('.touch-pad').boundingBox();
  await page.mouse.move(pad.x+pad.width/2,pad.y+7);
  await page.mouse.down();
  await page.keyboard.down('w');
  await page.waitForFunction(()=>__atc.input.touch.active && __atc.input.keys.has('KeyW'));
  await rotate(tall);
  const state = () => page.evaluate(()=>{
    const {input,player} = __atc;
    return {x:player.pos.x,z:player.pos.z,keys:[...input.keys],touch:input.touch.active,attack:input.attackHeld};
  });
  const stopped = await state();
  await page.keyboard.press('e');
  await page.waitForTimeout(600);
  assert.ok(!stopped.keys.length && !stopped.touch && !stopped.attack);
  assert.deepEqual(await state(),stopped);
  await rotate(wide);
  await page.mouse.up();
  await page.keyboard.up('w');
  await checked('#atc-webgpu');
  await page.keyboard.down('w');
  await page.waitForFunction(p=>Math.hypot(__atc.player.pos.x-p.x,__atc.player.pos.z-p.z)>.1, stopped);
  await page.keyboard.up('w');
  await puzzles();
  // The distance walked while the browser processes keyup varies under
  // load. Start the driving check by the same car's door every time.
  await page.evaluate(() => {
    const {parked,player,world,bikes} = __atc;
    const car = parked.find(c => c.parkOrigin === 'loan' && Math.hypot(c.x-player.pos.x,c.z-player.pos.z)<50);
    if (!car) throw Error('Missing starter car');
    car.unlocked = true;
    for (const side of [-1,1]) {
      const x = car.x+side*1.6*Math.cos(car.heading), z = car.z-side*1.6*Math.sin(car.heading);
      Object.assign(player.pos,{x,z});
      player.y = world.walkY(x,z);
      if (!bikes?.nearest()) return;
    }
    throw Error('Both doors obstructed');
  });
  await page.waitForFunction(()=>__atc.player.grounded);
  await page.locator('.touch-controls [data-control=KeyE]').tap();
  await page.locator('.touch-controls[data-mode=car]').waitFor({timeout:15000});
  await checked('#atc-webgpu');
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:62,right:62,bottom:21}});
  await rotate({width:956,height:362});
  await snap('car');
  const stick=await page.locator('.touch-pad').boundingBox();
  assert.ok(stick.x >= 62 && stick.y+stick.height <= 341);
  const point={x:stick.x+stick.width/2,y:stick.y+8};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await page.waitForFunction(()=>__atc.input.touch.active && __atc.input.moveZ<0);
  await rotate(tall);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.ok(await page.evaluate(()=>__atc.game.car && !__atc.input.touch.active && !__atc.input.moveZ));
  await rotate(wide);
  await checked('#atc-webgpu');
  assert.ok(await page.evaluate(()=>__atc.game.car && !__atc.input.touch.active && !__atc.input.moveZ));
  assert.deepEqual(await settings(),original);
  assert.deepEqual(await page.evaluate(()=>window.attempts),['hide']);
  console.log('Play resumed with released controls',original);
}
try {
  server = await createServer({configFile:false,resolve:{alias:{three:join(process.cwd(),'libs/three.module.js')}},
    server:{host:'127.0.0.1',port:5453,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({viewport:tall,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',
    ...(['guide','denied'].includes(CASE) && {userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'})});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u===url+'account/profile') return r.fulfill({json:{}});
    if (u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
  page.on('console',m=>{if (/WebGPU:|\[welcome film\]/.test(m.text())) console.log(m.text().slice(0,180));});
  await page.addInitScript(scenario=>{
    if (scenario==='guide') {
      Object.defineProperty(document,'fullscreenEnabled',{value:false});
      Object.defineProperty(document,'webkitFullscreenEnabled',{value:false});
    } else if (['play','denied'].includes(scenario)) {
      localStorage.setItem('atc-save-free', JSON.stringify({v:3,freeCharacter:{name:'Test',initial:true},
        money:2500,played:0,savedAt:10,look:'1-m01-m01'}));
      window.attempts=[];
      const request=Element.prototype.requestFullscreen;
      Element.prototype.requestFullscreen=function(options) {
        window.attempts.push(options?.navigationUI);
        if (scenario==='denied') return Promise.reject(new TypeError('Denied for test'));
        return request.call(this,options);
      };
    }
  },CASE);
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.locator('#uvod button').first().waitFor();
  assert.equal(await page.locator('#atc-rotate, #atc-menu').count(),0);
  if (mobile) {
    await page.locator('#uvod button').nth(1).tap();
    await page.locator('#uvod img.shot[src$="miru.webp"]').waitFor();
    await page.locator('header .play').tap();
  } else await page.locator('header .play').click();
  await page.waitForURL(url+'hra');
  if (mobile) {
    await page.locator('#atc-rotate[open]').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#atc-menu').count(),0);
    if (CASE==='guide') await snap('rotate');
    await rotate(wide);
  }
  await page.locator('#atc-menu:not([inert]) .atc-welcome:enabled').waitFor({timeout:50000});
  await page.locator('#enter-overlay').waitFor({state:'hidden'});
  if (!mobile) {
    assert.equal(await page.locator('#atc-rotate').isVisible(),false);
    await page.setViewportSize({width:1280,height:720});
    await nativeToggle();
  } else if (CASE==='guide') {
    await layout();
    await guide();
  } else await play();
  assert.deepEqual(errors,[]);
  console.log('PASS', CASE);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
