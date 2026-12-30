// Run through atc-heavy. One DOM/SVG instrument, no running city or renderer.
import { createServer } from 'vite';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { Lock, LIMIT } from '../js/theft/lock/mechanism.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
const errors = [];
let server, browser, page;
const cacheDir = await mkdtemp(join(tmpdir(), 'atc-lock-'));
const time = () => performance.now();
const state = () => page.evaluate(() => window.log);
// Sample brief cues every animation frame, without selector polling backoff.
const wait = selector => page.waitForFunction(sel => !!document.querySelector(sel), selector, { timeout: 6000 });
const zone = () => wait('.atc-lock[data-zone="true"]');
const ready = () => wait('.atc-lock[data-tone="good"]');
const next = () => wait('.atc-lock[data-tone=""]');
const start = (tier = 1, fail = false) => page.evaluate(([t, f]) => start(t, f), [tier, fail]);
async function position(index, tier = 1) {
  const { peak } = new Lock({tier, seed:42}).steps[index];
  const r = await page.locator('.alk-rail').boundingBox();
  return {x: r.x + r.width * (1 + peak / LIMIT) / 2, y: r.y + r.height / 2};
}
async function middle(selector) {
  const r = await page.locator(selector).boundingBox();
  return {x:r.x + r.width / 2, y:r.y + r.height / 2};
}
async function check(result, mistakes = 0) {
  await page.waitForFunction(() => window.log.results.length, undefined, {timeout:3000});
  await page.evaluate(() => { game.close(); game.close(); });
  const log = await state();
  assert.ok(log.clean);
  assert.deepEqual(log.results, [result]);
  assert.equal(log.mistakes.length, mistakes);
  assert.ok(log.mistakes.every(n => n > 0 && n <= 1));
}
async function shot(name) {
  // This fixture must stay independent of the WebGPU integration test.
  const metrics = await page.evaluate(() => {
    const rect = sel => document.querySelector(sel).getBoundingClientRect();
    const card = rect('.atc-lock .atc-pn');
    const body = document.querySelector('.atc-lock .atc-pn-body');
    return [card.width,card.height,rect('.alk-drag').width,rect('.alk-action').height,
      body.scrollHeight-body.clientHeight,body.scrollWidth-body.clientWidth,
      card.top,innerHeight-card.bottom,document.querySelectorAll('canvas').length];
  });
  console.log(name, metrics.map(Math.round).join(' '));
  if (dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:92});
  const [,,width,height,overflowY,overflowX,above,below,canvases] = metrics;
  assert.ok(width >= 110 && height >= 44 && overflowY <= 1 && overflowX <= 1 && above >= 0 && below >= 0);
  assert.equal(canvases,0);
}
async function open(touch, width, height) {
  page = await browser.newPage({ viewport:{width,height}, hasTouch:touch, isMobile:touch, serviceWorkers:'block' });
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  await page.route('**/*', route => route.request().url().startsWith(server.resolvedUrls.local[0])
    ? route.continue() : route.abort());
  await page.goto(server.resolvedUrls.local[0]+'tests/theft-lock.html');
  await page.waitForFunction(() => !!window.start, undefined, {timeout:4000});
}
async function desktop() {
  await open(false, 1280, 720);
  await page.locator('nav button').first().click();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('role')), 'slider');
  await shot('desktop');
  const button = await middle('.alk-action');
  const p = await position(0);
  const mid = await middle('.alk-rail');
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(p.x, p.y, {steps: 12});
  await page.mouse.up();
  await ready();
  await page.mouse.move(button.x,button.y);
  await page.mouse.down();
  await zone();
  await page.mouse.up();
  await next();
  const key = (await position(1)).x < p.x ? 'ArrowLeft' : 'ArrowRight';
  await page.keyboard.down(key);
  await ready();
  await page.keyboard.up(key);
  await page.keyboard.down('Space');
  await zone();
  await page.keyboard.up('Space');
  await check('success');
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BUTTON');
  console.log('mouse + keyboard success');

  await start(1, true);
  await page.keyboard.down('Space');
  await check('fail', 1);
  await page.keyboard.up('Space');
  await start(2);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'alk-action');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await check('cancel');
  await start(3);
  await page.keyboard.press('Escape');
  await check('cancel');
  await start();
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(2,2);
  await page.mouse.up();
  await page.mouse.down();
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.up();
  assert.deepEqual((await state()).results, []);
  await page.mouse.click(2,2);
  await check('cancel');
  await start();
  await page.keyboard.down('Space');
  await wait('.atc-lock[data-active=true]');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await wait('.atc-lock[data-active=false]');
  await page.keyboard.up('Space');
  await page.evaluate(() => game.close());
  await check('cancel');
  await page.emulateMedia({reducedMotion:'reduce'});
  await start();
  await page.mouse.click(p.x, p.y);
  await ready();
  const slowStart = time();
  await page.evaluate(() => document.querySelector('.alk-action').click());
  await zone();
  const normal = new Lock({tier:1,seed:42});
  assert.ok(time() - slowStart > 1400 * (normal.step.centre - normal.width / 2) * normal.stroke);
  await page.evaluate(() => document.querySelector('.alk-action').click());
  await next();
  assert.equal(await page.locator('.alk-cells i.fixed').count(),1);
  await page.keyboard.press('Escape');
  await check('cancel');
  console.log('callback veto, focus, Escape, inside/outside, blur, reduced motion + accessible clicks');
  await page.close();
}

async function mobile() {
  await open(true, 320, 568);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type,...points) => cdp.send('Input.dispatchTouchEvent', {
    type:'touch'+type, touchPoints:points.map(({x,y},i) => ({x,y,id:i+1})),
  });
  await page.locator('nav button').first().tap();
  await shot('portrait');
  const a = await position(0);
  const b = await middle('.alk-action');
  await touch('Start', {x: 24,y: 30});
  await touch('Cancel');
  assert.deepEqual((await state()).results, []);
  await touch('Start', a);
  await ready();
  await touch('Move', {...a,x:a.x-1});
  await touch('Start', a, b);
  await zone();
  await touch('Cancel');
  await wait('.atc-lock[data-active=false]');
  assert.deepEqual((await state()).mistakes, []);
  assert.equal(await page.locator('.alk-cells i.fixed').count(),0);
  await touch('Start', a);
  await touch('Start', a, b);
  await zone();
  await touch('End');
  await next();
  assert.equal(await page.locator('.alk-cells i.fixed').count(),1);
  const second = await position(1);
  await page.touchscreen.tap(second.x, second.y);
  await ready();
  await touch('Start', b);
  await wait('.atc-lock[data-active=true]');
  await page.setViewportSize({width:568, height:320});
  await wait('.atc-lock[data-active=false]');
  await touch('Cancel');
  await shot('landscape');
  assert.equal(await page.locator('.alk-cells i.fixed').count(),1);
  await touch('Start', await middle('.alk-action'));
  await zone();
  await touch('End');
  await check('success');
  console.log('two fingers, pointercancel, rotation, one finger success');

  for (const [width, height] of [[568,240], [667, 375], [844, 390], [390, 844], [320, 480], [375, 360], [480, 270]]) {
    await page.setViewportSize({width, height});
    await start(4);
    await shot('pro-'+width+'x'+height);
    await page.locator('.atc-pn-close').tap();
    await check('cancel');
  }
  await page.setViewportSize({width:320,height:568});
  await start(5);
  await shot('decoder');
  const t = time();
  const capture = await middle('.alk-action');
  for (let i=0; i<6; i++) {
    const pos = await position(i,5);
    await page.touchscreen.tap(pos.x,pos.y);
    await zone();
    await touch('Start', capture);
    await touch('End');
    if (i<5) {
      await next();
      assert.equal(await page.locator('.alk-cells i.fixed').count(),i+1);
    }
  }
  await check('success');
  console.log('decoder touch success in', ((time()-t)/1000).toFixed(2), 's with known peaks');
}
try {
  if (dir) await mkdir(dir, {recursive:true});
  server = await createServer({ cacheDir, server:{host:'127.0.0.1', port:5198, watch:null, hmr:false},
    logLevel:'error', configFile:false, optimizeDeps:{noDiscovery:true} });
  await server.listen();
  browser = await chromium.launch({channel:'chrome',headless:true});
  await desktop();
  await mobile();
  assert.deepEqual(errors,[]);
} catch (error) {
  if (page && !page.isClosed()) {
    console.error(await page.evaluate(() => [document.body.innerText,window.log]));
    if (dir) await page.screenshot({path:join(dir,'error.jpg')});
  }
  throw error;
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, {recursive:true,force:true});
}
