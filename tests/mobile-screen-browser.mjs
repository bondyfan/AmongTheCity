// One temporary Chrome page per run via atc-heavy. The iPhone case exercises
// missing browser APIs in Chromium, not an actual Safari installation.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createServer } from 'vite';

const { ATC_HEAVY_SLOT, PLAYWRIGHT_MODULE, CAPTURE_DIR, CASE = 'guide' } = process.env;
if (!ATC_HEAVY_SLOT || !['desktop', 'desktop-intro', 'guide', 'play', 'denied', 'resume', 'saved', 'intro'].includes(CASE)) throw Error('Run via atc-heavy with a valid CASE');
const { chromium } = await import(PLAYWRIGHT_MODULE || 'playwright-core');
const mobile = !CASE.startsWith('desktop');
const tall = { width:440, height:956 }, wide = { width:956, height:440 };
const bars = { width:956, height:376 };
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
  await page.locator('#atc-menu .atc-fullscreen[aria-pressed=true]').waitFor();
  assert.equal(await fullscreen().getAttribute('aria-pressed'), 'true');
  await fullscreen().click();
  await page.waitForFunction(() => !document.fullscreenElement);
  await page.locator('#atc-menu .atc-fullscreen[aria-pressed=false]').waitFor();
  assert.equal(await fullscreen().getAttribute('aria-pressed'), 'false');
}
async function swipe() {
  const prompt = page.locator('#atc-safari-swipe');
  const pan = () => page.evaluate(() => [document.documentElement, document.body,
    document.getElementById('atc-safari-swipe'), document.getElementById('game'),
    document.getElementById('atc-menu')].map(e => getComputedStyle(e).touchAction));
  await rotate(wide);
  await prompt.waitFor({state:'hidden'});
  await fullscreen().waitFor({state:'hidden'});
  const normalPan = await pan();
  await rotate(bars);
  await prompt.waitFor({state:'visible'});
  assert.deepEqual(await pan(), ['pan-y','pan-y','pan-y','none','pan-y']);
  const fixed = () => page.locator('.atc-welcome').boundingBox();
  const before = await fixed();
  const box = await prompt.locator('.swipe-grip').boundingBox();
  assert.ok(box.x > before.x + before.width);
  assert.ok(await fullscreen().isVisible());
  const animations = () => prompt.evaluate(e => e.getAnimations({subtree:true}).map(a => a.animationName));
  assert.ok((await animations()).includes('safari-finger'));
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.deepEqual(await animations(),[]);
  assert.ok(await prompt.locator('svg').isVisible());
  assert.match(await prompt.innerText(),/Táhni nahoru/);
  await snap('swipe-static');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await snap('swipe');
  const cdp = await page.context().newCDPSession(page);
  const drag = (type,dy) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints:dy == null ? [] :
    [{x:box.x + box.width/2,y:box.y + box.height/2 - dy}]});
  await drag('touchStart',0);
  const menuOverflow = () => page.locator('#atc-menu').evaluate(e => getComputedStyle(e).overflowY);
  assert.equal(await menuOverflow(), 'hidden');
  await drag('touchCancel');
  assert.equal(await menuOverflow(), 'auto');
  await drag('touchStart',0);
  for (const dy of [10,20,36,55,72,90]) {
    await drag('touchMove',dy);
    await page.waitForTimeout(35);
  }
  await drag('touchEnd');
  await page.waitForFunction(()=>scrollY>0);
  assert.equal(await menuOverflow(), 'auto');
  assert.deepEqual(await fixed(),before);
  console.log('Native page scroll',await page.evaluate(()=>scrollY));
  // Only the toolbar's effect on the viewport is simulated here.
  await rotate(wide);
  // Keep the document moving after the first resize, as Safari does on iOS.
  await page.evaluate(async () => {
    const until = performance.now() + 300;
    while (performance.now() < until) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      window.scrollBy(0, 1);
    }
    if (!document.documentElement.classList.contains('safari-pan')) throw Error('Locked during swipe');
    window.scrollBy(0, 360);
  });
  await prompt.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>scrollY),360);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY),'hidden');
  assert.deepEqual(await pan(), normalPan);
  assert.equal(await fullscreen().isVisible(),false);
  assert.equal(await fullscreen().getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator('#hud > .atc-fullscreen').getAttribute('hidden'), '');
  await snap('swipe-expanded');
  // Tap at the fixed button's visible coordinates, without scrolling it
  // into view. The document is still at the end of its scroll range.
  const play = await fixed();
  await page.touchscreen.tap(play.x+play.width/2,play.y+play.height/2);
  await checked('.fp-stage canvas');
  assert.deepEqual(await page.evaluate(()=>[scrollY,!!document.fullscreenElement]),[360,false]);
  await page.keyboard.press('Escape');
  await page.locator('.fp').waitFor({state:'hidden'});
  await rotate(bars);
  await prompt.waitFor({state:'visible'});
  assert.ok(await fullscreen().isVisible());
  await page.evaluate(()=>{
    const field = document.body.appendChild(document.createElement('input'));
    field.id='keyboard-probe';
    field.focus({preventScroll:true});
  });
  await prompt.waitFor({state:'hidden'});
  await rotate(wide);
  assert.ok(await fullscreen().isVisible());
  await page.evaluate(()=>document.getElementById('keyboard-probe').remove());
  await fullscreen().waitFor({state:'hidden'});
  await rotate(bars);
  await prompt.waitFor({state:'visible'});
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true, configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await prompt.waitFor({state:'hidden'});
  await page.evaluate(()=>{
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pageshow'));
  });
  await prompt.waitFor({state:'visible'});
}
async function guide() {
  await swipe();
  assert.equal(await fullscreen().innerText(), 'Jak skrýt lišty');
  await fullscreen().tap();
  const help = page.locator('.atc-pn-back.atc-open');
  assert.match(await help.innerText(), /Skrýt panel nástrojů/);
  assert.match(await help.innerText(), /Zkusit přejetí/);
  assert.doesNotMatch(await help.innerText(), /Přidat na plochu/);
  await snap('iphone-guide');
  await rotate(tall);
  await page.keyboard.press('Escape');
  await page.touchscreen.tap(20,20);
  assert.ok(await help.isVisible());
  await rotate(bars);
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
  await fullscreen().tap();
  await help.getByText('Zkusit přejetí').tap();
  await page.locator('#atc-safari-swipe').waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  assert.ok(await fullscreen().isVisible());
  await page.evaluate(() => {
    Object.defineProperty(navigator,'standalone',{value:true});
    window.dispatchEvent(new Event('pageshow'));
  });
  assert.equal(await page.locator('.atc-fullscreen:visible, .atc-install:visible').count(),0);
  await page.locator('#atc-safari-swipe').waitFor({state:'hidden'});
  await rotate(tall);
  await rotate(wide);
  assert.ok(await page.locator('.atc-welcome').isVisible());
}
async function layout() {
  const cdp = await page.context().newCDPSession(page);
  const sizes = [[956,440,62,0,440],[956,376,62,0,440],[956,370,0,62,440],
    [736,350,0,0,414],[667,315,44,44,375],[568,292,0,0,320]];
  for (const [width,height,left,right,short] of sizes) {
    await page.evaluate(([width, height]) => Object.defineProperties(screen,{
      width:{value:height,configurable:true},height:{value:width,configurable:true},
    }),[width,short]);
    await rotate({width,height});
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets:{left,right,bottom:21,top:0}});
    const prompt = page.locator('#atc-safari-swipe');
    await prompt.waitFor({state:height===short?'hidden':'visible'});
    const boxes = await page.evaluate(() => ['.atc-welcome','.atc-multi','.atc-app-actions','#atc-gear','.atc-menu-title'].map(sel=>{
      const {x,y,right,bottom} = document.querySelector(sel).getBoundingClientRect();
      return {sel,x,y,right,bottom};
    }));
    console.log(width,height,left,right,boxes.map(b=>[b.sel,...[b.x,b.y,b.right,b.bottom].map(Math.round)]));
    await snap('menu-'+width+'-'+height);
    for (const b of boxes) assert.ok(b.x >= left && b.right <= width-right && b.y>=0 && b.bottom <= height-21, JSON.stringify(b));
    const [play, , actions, gear, title] = boxes;
    assert.ok(gear.x >= actions.right && play.y > actions.bottom && (title.right <= actions.x || title.y > actions.bottom));
    if (height < short) {
      const {x,y,width:w,height:h} = await prompt.boundingBox();
      assert.ok(x>=left && x+w<=width-right && y>=0 && y+h<=height-21);
      for (const sel of ['.atc-menu-card','.atc-menu-title','.atc-app-actions','#atc-gear','.atc-film-place','.atc-menu-foot']) {
        const b = await page.locator(sel).boundingBox();
        assert.ok(x>=b.x+b.width || x+w<=b.x || y>=b.y+b.height || y+h<=b.y,sel);
      }
      if (width === 568) {
        await page.locator('#atc-menu').evaluate(e => e.scrollTop = e.scrollHeight);
        await prompt.waitFor({state:'hidden'});
        await page.locator('#atc-menu').evaluate(e => e.scrollTop = 0);
        await prompt.waitFor();
      }
    }
    await page.locator('#atc-gear').tap();
    await prompt.waitFor({state:'hidden'});
    const panel = await page.locator('#atc-set.atc-open').boundingBox();
    assert.ok(panel && panel.x>=left && panel.x+panel.width<=width-right && panel.y+panel.height<=height-21);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => Object.defineProperties(screen,{width:{value:440},height:{value:956}}));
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
const settings = () => page.evaluate(async () => {
  const {getSettings,quality} = await import('/js/settings.js');
  const {resScale,viewChunks,preset,graphicsApi} = getSettings();
  return {resScale,viewChunks,preset,graphicsApi,choice:quality.choice};
});

async function play() {
  if (CASE === 'denied') await page.locator('#atc-safari-swipe').waitFor();
  await page.locator('.atc-welcome').tap();
  await checked('.fp-stage canvas');
  assert.equal(await page.evaluate(()=>!!document.fullscreenElement), CASE==='play');
  assert.deepEqual(await page.evaluate(()=>window.attempts),['hide']);
  if (CASE === 'play') await page.evaluate(()=>document.exitFullscreen());
  await rotate(tall);
  await page.keyboard.press('Escape');
  await rotate(CASE==='denied'?bars:wide);
  assert.ok(await page.locator('.fp').isVisible());
  if (CASE === 'denied') {
    await page.keyboard.press('Escape');
    await fullscreen().tap();
    const help = page.locator('.atc-pn-back.atc-open');
    await help.waitFor();
    assert.match(await help.innerText(), /Skrýt panel nástrojů/);
    assert.match(await help.innerText(), /Zkusit přejetí/);
    assert.equal(await fullscreen().getAttribute('aria-pressed'), 'false');
    await help.getByText('Zkusit přejetí').tap();
    await page.locator('#atc-safari-swipe').waitFor();
    await page.evaluate(()=>{ window.acceptRequest = true; });
    await page.locator('.atc-welcome').tap();
    await page.waitForFunction(()=>document.fullscreenElement === document.documentElement);
    await checked('.fp-stage canvas');
    assert.deepEqual(await page.evaluate(()=>window.attempts),['hide','hide','hide']);
    await page.evaluate(()=>document.exitFullscreen());
    await page.keyboard.press('Escape');
    await rotate(tall);
    await rotate(bars);
    await page.locator('.atc-welcome').tap();
    await checked('.fp-stage canvas');
    assert.deepEqual(await page.evaluate(()=>window.attempts),['hide','hide','hide']);
    await page.keyboard.press('Escape');
    await fullscreen().tap();
    await page.waitForFunction(()=>document.fullscreenElement === document.documentElement);
    await fullscreen().waitFor({state:'hidden'});
    await page.locator('#atc-safari-swipe').waitFor({state:'hidden'});
    assert.equal(await page.locator('#atc-set .atc-fullscreen').getAttribute('aria-pressed'),'true');
    assert.ok(await page.locator('.atc-app-actions .atc-account').isVisible());
    await snap('native-fullscreen');
    // Simulate a system exit while the tab is in the background. Coming
    // back should re-arm the next play gesture without making a request.
    await page.evaluate(async () => {
      Object.defineProperty(document,'hidden',{value:true, configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
      await document.exitFullscreen();
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await page.evaluate(()=>window.attempts.length),4);
    await fullscreen().waitFor();
    await page.locator('#atc-safari-swipe').waitFor();
    await page.locator('.atc-welcome').tap();
    await page.waitForFunction(()=>document.fullscreenElement === document.documentElement);
    await checked('.fp-stage canvas');
    assert.deepEqual(await page.evaluate(()=>window.attempts),Array(5).fill('hide'));
    return;
  }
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

async function savedCharacter() {
  const film = [];
  page.on('request',req=>{
    if (new URL(req.url()).pathname.startsWith('/film/')) film.push(req.url());
  });
  await page.locator('.atc-welcome').tap();
  await checked('.fp-stage canvas');
  const original = await settings();
  assert.equal(original.choice,'auto');
  await page.getByRole('button',{name:'Pokračovat, kde jsem skončil',exact:true}).tap();
  await page.waitForFunction(()=>document.querySelector('#enter-label')?.textContent==='Připravuji okolí postavy',null,{timeout:420000});
  await rotate(tall);
  assert.ok(await page.locator('#enter-overlay').isVisible());
  await rotate(bars);
  await checked('#atc-webgpu');
  await page.waitForFunction(()=>window.__atc?.game?.mode==='play' && !document.querySelector('#enter-overlay'),null,{timeout:150000});
  const [x,z] = await page.evaluate(()=>[__atc.player.pos.x,__atc.player.pos.z]);
  assert.ok(Math.hypot(x-1331,z+599)<6, 'Saved street in Pardubice');
  assert.equal(await page.locator('.welcome-film').count(),0);
  assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('atc-mobile-entering'))?.phase),
    'První chvíle ve městě');
  await walk();
  await page.waitForFunction(()=>!sessionStorage.getItem('atc-mobile-entering'),null,{timeout:75000});
  await checked('#atc-webgpu');
  await walk();
  assert.equal(await page.locator('.mobile-start-help, .welcome-film').count(),0);
  assert.deepEqual(film,[]);
  assert.deepEqual(await settings(),original);
}

async function newCharacter() {
  const press = locator => mobile ? locator.tap() : locator.click();
  const scenes = new Set();
  page.on('request',req=>{
    const scene = new URL(req.url()).pathname.match(/welcome[/]film[/](\w+)[/]index.js$/);
    if (scene) scenes.add(scene[1]);
  });
  await press(page.locator('.atc-welcome'));
  await checked('.fp-stage canvas');
  if (mobile) await page.waitForFunction(()=>!!document.fullscreenElement);
  await press(page.locator('.fp-new.fp-go'));
  await page.locator('.fp-name input').fill('Test');
  // Safari can report its system exit after the field has already blurred.
  if (mobile) await page.evaluate(()=>{ document.activeElement.blur(); return document.exitFullscreen(); });
  await press(page.getByText('Vybrat vzhled',{exact:true}));
  for (let i=0;i<2;i++) await press(page.getByRole('button',{name:'Další',exact:true}));
  if (mobile) assert.deepEqual(await page.evaluate(()=>window.attempts),['hide']);
  await press(page.getByRole('button',{name:'Začít v Pardubicích',exact:true}));
  if (mobile) {
    await page.waitForFunction(()=>!!document.fullscreenElement);
    assert.deepEqual(await page.evaluate(()=>window.attempts),['hide','hide']);
  }
  await page.waitForFunction(()=>document.querySelector('.wf-reel-labels')?.dataset.shot==='montage-0',null,{timeout:35000});
  const resolution=await page.evaluate(()=>{
    const film=document.querySelector('.wf-reel-labels');
    window.shots=[film.dataset.shot];
    const video=document.querySelector('.wf-reel video');
    window.openingFrames=[];
    video.requestVideoFrameCallback(function sample(now,frame) {
      if (!video.isConnected) return;
      window.openingFrames.push(frame.mediaTime);
      video.requestVideoFrameCallback(sample);
    });
    const observe = new MutationObserver(records=>{
      for (const {target} of records) {
        const name = target.dataset.shot;
        if (target.matches('.welcome-film') && name && name!==window.shots.at(-1)) {
          window.shots.push(name);
          console.log('Film shot',name);
        }
      }
    });
    observe.observe(document.body,{attributes:true,subtree:true,attributeFilter:['data-shot']});
    return [video.videoWidth,video.videoHeight];
  });
  assert.deepEqual(resolution,[2560,1440]);
  if (mobile) {
    await rotate(tall);
    const paused = () => page.evaluate(()=> {
      const v=document.querySelector('.wf-reel video');
      return [v.paused,v.currentTime];
    });
    const before = await paused();
    assert.ok(before[0]);
    await page.waitForTimeout(800);
    assert.deepEqual(await paused(),before);
    await rotate(wide);
  }
  await checked('#atc-webgpu');
  await page.waitForFunction(()=>window.shots.includes('terminal') && !document.querySelector('.welcome-film'),null,{timeout:145000});
  await checked('#atc-webgpu');
  const shots=await page.evaluate(()=>window.shots);
  const frames=await page.evaluate(()=>window.openingFrames);
  console.log('Reel',shots,frames.length,frames[0],frames.at(-1),'live scenes',[...scenes]);
  assert.ok(frames.length>400 && frames.at(-1)>58 && frames[0]<2);
  assert.deepEqual([...scenes].sort(),['street','terminal']);
  assert.deepEqual(shots,['montage-0','arrival','island','pernerka','mason','hockey','kitchen',
    'window','montage-1','palac','cigarette','miru','pursuit','montage-2','street','station','terminal']);
  assert.equal(await page.locator('.mobile-start-help').count(),0);
  if (!mobile) {
    const start=await page.evaluate(()=>[__atc.player.pos.x,__atc.player.pos.z]);
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(([x,z])=>Math.hypot(__atc.player.pos.x-x,__atc.player.pos.z-z)>.5,start,{timeout:8000});
    } finally { await page.keyboard.up('w'); }
    return;
  }
  await walk();
}

async function walk() {
  await page.locator('.touch-pad').waitFor();
  const pad=await page.locator('.touch-pad').boundingBox();
  const cdp=await page.context().newCDPSession(page);
  const start=await page.evaluate(()=>[__atc.player.pos.x,__atc.player.pos.z]);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:pad.x+pad.width/2,y:pad.y+8}]});
  try {
    await page.waitForFunction(([x,z])=>__atc.input.touch.active &&
      Math.hypot(__atc.player.pos.x-x,__atc.player.pos.z-z)>.5,start,{timeout:5000});
  } finally {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  await page.waitForFunction(()=>!__atc.input.touch.active);
}
try {
  server = await createServer({configFile:false,resolve:{alias:{three:join(process.cwd(),'libs/three.module.js')}},
    server:{host:'127.0.0.1',port:5453,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({viewport:tall,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',
    ...(CASE==='saved' && {deviceScaleFactor:3}),
    ...(['guide','denied','resume','saved','intro'].includes(CASE) && {userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'})});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u===url+'account/profile') return r.fulfill({json:{}});
    if (u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
  page.on('console',m=>{if (/^Film shot|WebGPU:|\[welcome film\]/.test(m.text())) console.log(m.text().slice(0,180));});
  await page.addInitScript(scenario=>{
    if (['guide','denied','resume','saved','intro'].includes(scenario)) {
      Object.defineProperties(screen,{width:{value:440,configurable:true},height:{value:956,configurable:true}});
    }
    if (scenario==='saved') localStorage.setItem('atc-save-free-p-'+'1'.repeat(32),JSON.stringify({
      v:3,money:2500,played:130,savedAt:10,look:'1-m06-m06',freeCharacter:{name:'Marek',realistic:true},
      pos:{x:1331,z:-599,h:1.55}
    }));
    if (scenario==='resume') sessionStorage.setItem('atc-region-arrival',JSON.stringify({
      to:'cz',pose:{x:92800,z:62087,heading:0},t:Date.now(),
      carry:{live:{name:'Test',choice:{mode:'single',freeroam:true,realistic:true}}}
    }));
    if (scenario==='guide') {
      Object.defineProperty(document,'fullscreenEnabled',{value:false});
      Object.defineProperty(document,'webkitFullscreenEnabled',{value:false});
    } else if (['play','denied','resume','intro'].includes(scenario)) {
      if (scenario!=='intro') localStorage.setItem('atc-save-free', JSON.stringify({v:3,freeCharacter:{name:'Test',initial:true},
        money:2500,played:0,savedAt:10,look:'1-m01-m01'}));
      window.attempts=[];
      const request=Element.prototype.requestFullscreen;
      Element.prototype.requestFullscreen=function(options) {
        window.attempts.push(options?.navigationUI);
        if (scenario==='denied' && !window.acceptRequest) return Promise.reject(new TypeError('Denied for test'));
        return request.call(this,options);
      };
    }
  },CASE);
  if (['denied','resume','saved'].includes(CASE)) {
    await page.setViewportSize(bars);
    await page.goto(url+'hra',{waitUntil:'domcontentloaded'});
  } else {
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.locator('#uvod button').first().waitFor();
    assert.equal(await page.locator('#atc-rotate, #atc-menu').count(),0);
    if (mobile) {
      await page.locator('#uvod button').nth(1).tap();
      await page.locator('#uvod img.shot[src$="miru.webp"]').waitFor();
      await page.locator('header .play').tap();
    } else await page.locator('header .play').click();
  }
  await page.waitForURL(url+'hra');
  if (mobile && !['denied','resume','saved'].includes(CASE)) {
    await page.locator('#atc-rotate[open]').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#atc-menu').count(),0);
    if (CASE==='guide') await snap('rotate');
    await rotate(CASE==='intro'?bars:wide);
  }
  if (CASE==='resume') {
    await page.locator('#enter-overlay .loading-footer').waitFor({timeout:50000});
    await page.touchscreen.tap(100,120);
    await page.waitForFunction(()=>document.fullscreenElement === document.documentElement);
    await checked('#atc-webgpu');
    assert.equal(await page.locator('#atc-menu').count(),0);
    assert.deepEqual(await page.evaluate(()=>window.attempts),['hide']);
  } else await page.locator('#atc-menu:not([inert]) .atc-welcome:enabled').waitFor({timeout:50000});
  await page.locator('#enter-overlay').waitFor({state:'hidden'});
  if (!mobile) {
    assert.equal(await page.locator('#atc-rotate').isVisible(),false);
    await page.setViewportSize({width:1280,height:720});
    if (CASE==='desktop-intro') await newCharacter();
    else await nativeToggle();
  } else if (CASE==='guide') {
    await layout();
    await guide();
  } else if (CASE==='intro') await newCharacter();
  else if (CASE==='saved') await savedCharacter();
  else if (CASE!=='resume') await play();
  assert.deepEqual(errors,[]);
  console.log('PASS', CASE);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
