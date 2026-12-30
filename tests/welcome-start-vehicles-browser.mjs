// One local Chrome page. Use atc-heavy, optionally with PLAYWRIGHT_MODULE and CAPTURE_DIR.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { START_PLACES } from '../js/config.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
const errors = [];
let server, browser, page;

async function play() {
  await page.waitForFunction(() => window.__atc?.graphicsApi === 'webgpu' &&
    document.querySelector('#atc-webgpu')?.width && __atc.game.mode === 'play' &&
    !document.getElementById('enter-overlay'), null, { timeout: 150000 });
  await page.waitForFunction(() => {
    checkGPU();
    const { parked, player } = __atc;
    window.loan = parked.find(c => c.parkOrigin === 'loan' && c.kind === 'golf4' && c.color === 0x2061aa &&
      Math.hypot(c.x-player.pos.x, c.z-player.pos.z) < 48);
    return !!window.loan;
  });
}

async function check(label, place, withLoan = true) {
  const info = await page.evaluate(() => {
    checkGPU();
    const { player, bikes, parked, game, settings, graphicsApi, career } = __atc;
    const { x, z } = player.pos;
    return { graphicsApi, preset: settings.preset, phase: career.welcome()?.phase, x, z,
      ids: bikes.shown.map(b => b.id), motorcycles: bikes.motos.count, hint: bikes.hint(),
      riding: !!(player.bike || game.car), loan: parked.includes(loan) && Math.hypot(x-loan.x,z-loan.z) };
  });
  console.log(label, info);
  assert.equal(info.preset, 'high');
  assert.ok(Math.hypot(info.x-place.x,info.z-place.z) < 2);
  assert.ok(info.ids.every(id => id.startsWith('rack:')));
  assert.equal(info.motorcycles, 0);
  assert.equal(info.hint, '');
  assert.equal(info.riding, false);
  if (withLoan) assert.ok(info.loan && info.loan < 48);
  if (dir) await page.screenshot({path:join(dir,label+'.jpg'), quality:86});
}

try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({ server: { host:'127.0.0.1', port:5498, hmr:false, watch:null }, logLevel:'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.on('pageerror', err => { errors.push(err.message); console.error(err.message); });
  await page.route('**/*', route => {
    const req = route.request(), u = req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    return u.startsWith(url) && req.method() === 'GET' && !u.startsWith(url+'api/')
      ? route.continue() : route.abort();
  });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.addInitScript(() => {
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'high',
      mouseLook:false,season:'summer',weather:'clear',volume:0,v:2}));
    localStorage.setItem('atc-look','1-m06-m06');
    window.checkGPU = () => {
      const surface = document.querySelector('#atc-webgpu');
      if (__atc.graphicsApi !== 'webgpu' || !surface?.width || !surface.height || !surface.clientWidth)
        throw Error('Missing active WebGPU surface');
    };
  });
  const [station, prague] = START_PLACES;
  const menu = async () => {
    await page.goto(url+'?devmode',{waitUntil:'domcontentloaded',timeout:85000});
    await page.locator('.atc-welcome:enabled').waitFor({timeout:60000});
    await page.evaluate(async () => {
      const clock = await import('/js/worldclock.js');
      clock.overrideTod(.43);
      clock.overrideSky(.43);
    });
  };
  if (!process.env.FREE_ONLY) {
    await menu();
    await page.locator('.atc-welcome').click();
    await play();
    await page.waitForFunction(() => {
      checkGPU();
      const { camera, player } = __atc;
      return document.querySelector('.welcome-film')?.dataset.shot === 'terminal' &&
        Math.hypot(camera.position.x-player.pos.x,camera.position.z-player.pos.z) < 5.5;
    }, null, {timeout:90000});
    await check('terminal',station);
    await page.waitForFunction(() => {
      checkGPU();
      return __atc.career.welcome()?.phase === 'explore' && __atc.career.welcome().elapsed > 1;
    });
    await check('pardubice',station);
    await page.keyboard.press('e');
    await page.waitForFunction(() => {
      checkGPU();
      return __atc.game.car === loan && !__atc.player.boarding && !__atc.player.bike;
    });
    console.log('E entered the starter Golf IV');
  }

  await menu();
  await page.locator('.atc-mode.free').click();
  await page.getByRole('button',{name:prague.name,exact:true}).click();
  await play();
  await check('praha',prague);
  await page.locator('#atc-gear').click();
  await page.locator('button[data-tab=dev]').click();
  await page.locator('#atc-dev-grid button').filter({hasText:'Pardubice hl. nádraží'}).click();
  await page.keyboard.press('Escape');
  // The initial nine cells can still have placeholder geometry. Wait for
  // full station detail and the first scan with an actual mapped bicycle.
  await page.waitForFunction(({ x, z }) => {
    checkGPU();
    const { player, world, bikes } = __atc;
    return !document.body.dataset.panelOpen && Math.hypot(player.pos.x-x,player.pos.z-z) < 2 &&
      world.terrain.ready(x,z) && world.ready(player.pos) && player.grounded &&
      ['0,-2','0,-1','-1,-2','-1,-1'].every(key => world._detail.get(key) === 'full' &&
        !world._stale.has(key) && world.built.get(key)?.children.length) &&
      bikes.shown.some(b => b.id.startsWith('rack:') && Math.hypot(b.x-x,b.z-z) < 85);
  },station,{timeout:120000,polling:300});
  await page.waitForTimeout(3500);
  await check('teleport',station,false);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
