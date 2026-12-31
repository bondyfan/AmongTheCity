// One local guest page. Run via atc-heavy. TOUCH=1 uses the game's touch controls.
import { createServer } from 'vite';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const touch = process.env.TOUCH === '1', dir = process.env.CAPTURE_DIR;
let server, browser, page;
const errors = [], overlaps = [];
const wait = (fn, timeout = 45000) => page.waitForFunction(fn, null, {timeout});
const interact = () => touch ? page.locator('[data-control="KeyE"]').tap() : page.keyboard.press('e');

async function enter() {
  await page.evaluate(() => {
    checkGPU();
    const {player,world} = __atc;
    const x = target.x - 1.55 * Math.cos(target.heading);
    const z = target.z + 1.55 * Math.sin(target.heading);
    Object.assign(player.pos, {x,z});
    player.y = world.walkY(x,z);
  });
  await interact();
  await wait(() => __atc.game.car === target && !__atc.player.boarding && !__atc.player.doorAnim);
}

async function snapshot(name, width, height) {
  await page.setViewportSize({width,height});
  await page.waitForTimeout(360);
  const result = await page.evaluate(() => {
    checkGPU();
    const el = document.getElementById('car-damage');
    const r = el.getBoundingClientRect(), collisions = [];
    if (!r.width || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
      throw Error('Clipped or missing HUD');
    for (const other of document.querySelectorAll(
      '#hud > :not(.touch-controls,#car-damage), .touch-controls > *, #atc-gear, #atc-net, .atc-toast, .kb-trip')) {
      const b = other.getBoundingClientRect(), style = getComputedStyle(other);
      if (!b.width || !b.height || +style.opacity === 0 || style.visibility === 'hidden') continue;
      if (b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top)
        collisions.push(other.id || other.className);
    }
    const cluster = [];
    for (const node of document.querySelectorAll(
      '#minimap, #hud-help, #controls-hint, #radio, #nav-hud, #place-hud, #car-model, #fuel, ' +
      '#car-name, #speedo, #action-hint, .cd-details, .touch-actions, .touch-pad, #status-hud, #atc-net, .car-camera-hint, ' +
      'html:not(.mobile) :is(#fps-meter, #atc-gear, #hud > .atc-fullscreen)')) {
      const box = node.getBoundingClientRect(), style = getComputedStyle(node);
      if (!box.width || !box.height || +style.opacity === 0 || style.visibility === 'hidden') continue;
      const id = node.id || node.className;
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight)
        collisions.push(id + ' clipped');
      for (const [other,b] of cluster) {
        if (b.left < box.right && b.right > box.left && b.top < box.bottom && b.bottom > box.top)
          collisions.push(id + ' / ' + other);
      }
      cluster.push([id, box]);
    }
    const radar = document.getElementById('minimap').getBoundingClientRect();
    return {box:[r.left,r.top,r.width,r.height], radar:radar.width, collisions, label:el.getAttribute('aria-label'),
      text:el.innerText, parts:Object.fromEntries([...el.querySelectorAll('[data-part][data-level]')]
        .filter(p=>p.dataset.level).map(p=>[p.dataset.part,p.dataset.level]))};
  });
  console.log(name, width, height, JSON.stringify(result));
  if (result.collisions.length) overlaps.push([name,width,height,result.collisions]);
  if (dir) await page.screenshot({path:join(dir,(touch?'touch-':'')+name+'-'+width+'.jpg'),quality:92});
  if (dir && !touch && width === 1366 && name === 'heavy') {
    await page.screenshot({path:join(dir,'hud.jpg'),quality:96,clip:{x:0,y:height-402,width,height:402}});
  }
  return result;
}

try {
  const viewport = touch ? {width:844,height:390} : {width:1366,height:768};
  server = await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({viewport,serviceWorkers:'block',isMobile:touch,hasTouch:touch});
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,420)); });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || route.request().method() !== 'GET') return route.abort();
    return route.continue();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', {value:2});
    for (const k of ['atc-settings','atc-settings-mobile']) localStorage.setItem(k, JSON.stringify({
      preset:'low',graphicsApi:'webgpu',showFps:k==='atc-settings',mouseLook:false,weather:'clear',season:'summer',volume:0,v:2,
    }));
    localStorage.setItem('atc-save-free', JSON.stringify({
      v:3,money:3000,played:150,savedAt:10,look:'1-m06-m06',freeCharacter:{name:'Řidič'},pos:{x:25,z:-122,h:Math.PI},
    }));
    window.checkGPU = () => {
      const canvas = document.getElementById('atc-webgpu');
      const context = canvas?.getContext('webgpu');
      const device = context?.getConfiguration()?.device;
      if (__atc.graphicsApi !== 'webgpu' || !canvas?.clientWidth || !canvas.height ||
          !(context instanceof GPUCanvasContext) || !(device instanceof GPUDevice)) throw Error('WebGPU inactive');
      const {vendor, architecture, description} = device.adapterInfo;
      return {api:__atc.graphicsApi,device:device.constructor.name,vendor,architecture,description};
    };
  });
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:90000});
  await page.getByRole('button',{name:'Pokračovat, kde jsem skončil'}).click({timeout:60000});
  await wait(() => window.__atc?.graphicsApi === 'webgpu' && document.querySelector('#atc-webgpu')?.width &&
    __atc.game.mode === 'play' && !document.getElementById('enter-overlay'), 240000);
  console.log('Active GPU', await page.evaluate(() => checkGPU()));
  if (!touch) {
    await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
    await page.locator('#fps-meter').waitFor({state:'visible'});
  }
  await wait(() => {
    checkGPU();
    window.target = __atc.parked.find(c => c.parkOrigin === 'loan' && c.color === 0x2061aa &&
      Math.hypot(c.x-__atc.player.pos.x,c.z-__atc.player.pos.z) < 50);
    return !!window.target && __atc.career.welcomeReady();
  });
  await enter();
  const hud = page.locator('#car-damage');
  assert.equal(await hud.isVisible(), false);
  await page.evaluate(async () => {
    checkGPU();
    const { crushImpact } = await import('/js/crumple.js');
    const { damageCar } = await import('/js/shot-car.js');
    const { straighten } = await import('/js/garage.js');
    window.repair = () => straighten(target);
    window.shoot = index => damageCar({object:target,part:'tyre',index});
    window.hit = work => {
      const c = target, s = Math.sin(c.heading), f = Math.cos(c.heading);
      crushImpact(c,{work:0},1.5,work,c.x-2.1*s,c.z-2.1*f,s,f,false,.74);
    };
    hit(15);
  });
  await hud.waitFor({state:'visible'});
  const light = await snapshot('light',viewport.width,viewport.height);
  assert.equal(light.parts.hood,'minor');
  assert.equal(light.parts.engine,undefined);
  await page.evaluate(() => {
    checkGPU();
    hit(215);
    shoot(3);
    __atc.worldMap._setWaypoint(700,-680);
  });
  await wait(() => !!document.querySelector('#car-damage [data-part="engine"][data-level="major"]'));
  await page.locator('#nav-hud').waitFor({state:'visible'});
  if (!touch && await page.locator('#radio').getAttribute('data-state') === 'off') {
    await page.keyboard.press('r');
    await page.locator('#radio.tuning').waitFor({state:'hidden',timeout:6000});
  }
  const sizes = touch ? [[844,390],[568,320],[390,844],[320,568]] :
    [[1366,768],[1101,700],[1024,640],[768,540],[640,480],[536,293],[320,240],[320,180],[920,280],[390,844]];
  for (const [w,h] of sizes) {
    const heavy = await snapshot('heavy',w,h);
    assert.equal(heavy.parts.engine,'major');
    assert.equal(heavy.parts.rr,'major');
    assert.equal(await page.locator('#controls-hint').isVisible(), false);
    assert.equal(await page.locator('.cd-details').isVisible(), false);
    assert.equal(await page.locator('#car-name').isVisible(), false);
    if (!touch) {
      assert.equal(await page.locator('#car-model').isVisible(), true);
      assert.equal(await page.locator('#radio output').isVisible(), false);
      if (h <= 300) {
        assert.ok(heavy.radar > 0 && heavy.radar <= h / 3, 'Minimap fills too much of the window');
        const full = page.locator('#hud > .atc-fullscreen');
        assert.equal(await full.locator('span').isVisible(), false);
        await full.click({trial:true});
        await page.locator('#atc-gear').click({trial:true});
        await page.mouse.move(10,10);
      }
      await page.keyboard.down('F1');
      await snapshot('keys',w,h);
      assert.equal(await page.locator('#controls-hint').isVisible(), true);
      assert.equal(await page.locator('.cd-details').isVisible(), true);
      await page.keyboard.up('F1');
      assert.equal(await page.locator('#controls-hint').isVisible(), false);
    }
  }
  await page.setViewportSize(viewport);
  if (!touch) {
    await page.locator('#hud-help').hover();
    assert.equal(await page.locator('.cd-details').isVisible(), true);
    await page.mouse.move(10,10);
    if (await page.locator('#radio').getAttribute('data-state') === 'off') await page.keyboard.press('r');
    await page.keyboard.press('Period');
    await snapshot('tuning',viewport.width,viewport.height);
    assert.equal(await page.locator('#radio output').isVisible(), true);
    await page.locator('#radio output').waitFor({state:'hidden',timeout:6000});
    await page.locator('[data-radio="power"]').hover();
    const volume = page.locator('#radio output');
    const before = await volume.innerText();
    await page.locator('[data-radio="down"]').click();
    await page.waitForFunction(value => document.querySelector('#radio output').innerText !== value, before, {timeout:4000});
    assert.notEqual(await volume.innerText(), before);
    await page.mouse.move(10,10);
    assert.equal(await volume.isVisible(), false);
  }
  await page.evaluate(() => { checkGPU(); __atc.worldMap._setWaypoint(null); repair(); });
  await hud.waitFor({state:'hidden'});
  await page.evaluate(() => { checkGPU(); shoot(0); });
  await hud.waitFor({state:'visible'});
  const flat = await snapshot('flat',viewport.width,viewport.height);
  assert.equal(flat.radar,light.radar);
  assert.deepEqual(flat.parts,{fl:'major'});
  await interact();
  await wait(() => !__atc.game.car && !__atc.player.inCar && !__atc.player.exiting && !__atc.player.doorAnim);
  assert.equal(await hud.isVisible(), false);
  await page.evaluate(async () => {
    checkGPU();
    const { FreeCar } = await import('/js/freecar.js');
    const { world,vehicles,parked,player } = __atc;
    const loan = new FreeCar(world,vehicles,parked);
    loan.request(player.pos,player.heading);
    window.target = loan.update(.02);
    if (!target) throw Error('No parking spot for the second loan');
    shoot(1);
  });
  await enter();
  await hud.waitFor({state:'visible'});
  const switched = await snapshot('switched',viewport.width,viewport.height);
  assert.deepEqual(switched.parts,{fr:'major'});
  assert.deepEqual(errors,[]);
  assert.deepEqual(overlaps,[]);
  console.log('OK, repair, exit and switch');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
