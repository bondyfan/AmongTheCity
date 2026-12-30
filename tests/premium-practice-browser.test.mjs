// Opt in via ATC_PRACTICE_BROWSER=1 under atc-heavy. One WebGPU page,
// local fixture profile and empty garage, no connection to an account.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('phone, garage bench and real instruments on WebGPU', {
  skip: process.env.ATC_PRACTICE_BROWSER !== '1',
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer } = await import('vite');
  const cacheDir = await mkdtemp(join(tmpdir(), 'atc-practice-'));
  let server, browser, page, premium = false;
  const errors = [];
  t.after(async () => {
    await page?.evaluate(() => window.cleanup?.()).catch(() => {});
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server?.close();
    await rm(cacheDir, { recursive: true, force: true });
  });
  server = await createServer({ cacheDir, configFile: false, resolve: { alias: { three: join(process.cwd(), 'libs/three.module.js') } },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    logLevel: 'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio'] });
  page = await browser.newPage({ viewport: { width: 1100, height: 640 }, serviceWorkers: 'block', hasTouch: true });
  page.setDefaultTimeout(9000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/WebGPU:|GPUValidation|\[practice\]/.test(m.text())) errors.push(m.text());
  });
  await page.route('**/*', route => {
    const request = route.request();
    if (!request.url().startsWith(url)) return route.abort();
    if (request.url() === url + 'practice-test') return route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/style.css">' +
        '<link rel="stylesheet" href="/css/touch.css"><body><canvas width="800" height="450" hidden></canvas>' });
    if (request.url() === url + 'account/premium/status') return route.fulfill({ json: {
      uid: 'fixture', mode: 'test', active: premium, plan: 'monthly', serverTime: Date.now(), expiresAt: Date.now() + 600000,
    } });
    if (request.method() !== 'GET') {
      errors.push('Unexpected request ' + request.method());
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(url + 'practice-test');
  const api = await page.evaluate(async () => {
    const { GraphicsApi } = await import('/js/graphics-api.js');
    const graphics = new GraphicsApi({ setApi() {} }, console.error);
    graphics.onStatus = () => {};
    graphics.onFailure = error => { console.error('WebGPU:', error); return true; };
    await graphics.select('webgpu');
    graphics.world(true);
    const gpu = graphics.backend;
    if (!(gpu?.device instanceof GPUDevice) || gpu.context !== gpu.canvas.getContext('webgpu') ||
        gpu.context.getConfiguration().device !== gpu.device || gpu.device.adapterInfo.isFallbackAdapter)
      throw Error('Hardware WebGPU is required');
    await import('/js/premium/pricing/keys.js');
    const access = await import('/js/premium/access.js');
    const { createWalk } = await import('/js/premium/garages/walk.js');
    const { garageStyle } = await import('/js/premium/garages/hud.js');
    const clearStyle = garageStyle();
    const { makeSky, updateSky } = await import('/js/sky.js');
    const { climate } = await import('/js/climate.js');
    const { gradeFor } = await import('/js/postfx.js');
    const { input } = await import('/js/input.js');
    const controller = new AbortController();
    const ctx = {
      game: {}, player: { pos: { x: 0, z: 0 }, y: 0 }, input, signal: controller.signal,
      get graphicsApi() { return graphics.active; },
      profileKey: () => 'fixture', isBusy: () => false, inInterior: () => false, hint: console.warn,
      theftActivity: Object.freeze({ busy: false }),
      get wallet() { throw Error('practice touched wallet'); },
      get world() { throw Error('practice touched inventory'); },
      get vehicles() { throw Error('practice touched vehicles'); },
    };
    const visit = createWalk(ctx, { guest: false, home: { name: 'Test' }, rows: [],
      authorized: access.hasPremium, valid: () => true }, () => window.dispatchEvent(new Event('atc:garage-leave')));
    const { scene, camera } = visit;
    const renderer = { domElement: document.querySelector('canvas'), info: { render: { frame: 0 } },
      shadowMap: { needsUpdate: true } };
    const sky = makeSky(scene);
    camera.position.set(0, 1.61, -22);
    updateSky(sky, .5, camera, scene);
    renderer.toneMappingExposure = sky.exposure;
    if (!graphics.render({ renderer, scene, camera, sky, climate, grade: gradeFor(0, 0), blur: 0,
      vertical: 1, flare: 0, settings: { preset: 'medium', shadowRes: 1024, shadows: true, ao: false, rays: false } }))
      throw Error('Garage frame not submitted');
    await gpu.device.queue.onSubmittedWorkDone();
    if (graphics.active !== 'webgpu' || gpu.context.getConfiguration().device !== gpu.device)
      throw Error('Expected active WebGPU');
    Object.assign(window, { ctx, access, controller, visit, graphics });
    window.cleanup = () => { controller.abort(); ctx.phone?.close(); visit.dispose(); clearStyle(); graphics.release(); };
    return [graphics.active, gpu.label];
  });
  assert.equal(api[0], 'webgpu');
  t.diagnostic(api.join(' '));
  await page.evaluate(async () => {
    const { makePhone } = await import('/js/phone.js');
    const { makePhoneHome } = await import('/js/phone-home.js');
    const { install } = await import('/js/premium/practice/install.js');
    const { bindWorld } = await import('/js/premium/offers/session.js');
    ctx.phone = makePhone();
    ctx.phoneHome = makePhoneHome({ phone: ctx.phone, campaign: () => null, balance: () => 0 });
    await access.bindPremiumAccount('fixture', true);
    bindWorld(ctx);
    install(ctx);
    ctx.phone.show(ctx.phoneHome);
  });
  const bench = page.locator('.atc-practice');
  const action = bench.locator('.prc-start');
  const enter = () => page.locator('[data-app=practice]').click();
  const esc = () => page.keyboard.press('Escape');
  await enter();
  await action.click();
  await page.locator('dialog.atc-offer[open]').waitFor();
  assert.equal(await page.locator('.atc-lock,.atc-start').count(), 0);
  await esc();
  await page.locator('dialog.atc-offer').waitFor({ state: 'detached' });
  assert.ok(await bench.isVisible());
  premium = true;
  await page.evaluate(() => access.refreshPremium());
  await bench.locator('button[value=start]').click();
  await action.press('Enter');
  const ready = '.atc-start[data-phase=ready]';
  for (let i = 0; i < 3; i++) {
    const side = await page.locator(ready + ' .ats-aim').getAttribute('data-pad');
    const key = side === '0' ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(key);
    await page.waitForFunction(() => document.querySelector('.atc-start[data-zone=true]'));
    await page.keyboard.up(key);
  }
  await bench.getByText('Splněno').waitFor();
  assert.match(await bench.locator('.prc-report').innerText(), /bez chyb/);
  await bench.getByText('Zopakovat').click();
  await page.locator(ready).waitFor();
  premium = false;
  await page.evaluate(() => access.refreshPremium());
  await page.locator(ready).waitFor();
  await esc();
  await bench.getByText('Přerušeno').waitFor();
  assert.equal(await action.innerText(), 'Trénink s Premium');
  await bench.getByText('Vynulovat vše').click();
  assert.match(await bench.locator('.prc-report').innerText(), /smazané/);
  const box = await bench.locator('.prc-lesson').boundingBox();
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(2, 2);
  await page.mouse.up();
  assert.ok(await bench.isVisible());
  await page.mouse.click(2, 2);
  await bench.waitFor({ state: 'detached' });
  premium = true;
  await page.setViewportSize({ width: 844, height: 390 });
  await page.evaluate(async () => {
    await access.refreshPremium();
    document.documentElement.classList.add('mobile');
    ctx.inInterior = () => true;
    visit.space.pos.z = -22;
    visit.start();
    visit.step(.016, innerWidth / innerHeight);
  });
  const garageButton = page.locator('.atc-garage-base button', { hasText: 'Trénink zámků' });
  await garageButton.tap();
  await bench.locator('button[value="5"]').tap();
  assert.ok(await bench.locator('.atc-pn-body').evaluate(b => b.scrollWidth <= b.clientWidth + 1));
  await action.tap();
  await page.locator('.atc-lock .alk-action').tap();
  await esc();
  await bench.getByText('Přerušeno').waitFor();
  assert.match(await bench.locator('.prc-report').innerText(), /1 chyba/);
  await esc();
  await bench.waitFor({ state: 'detached' });
  assert.ok(await page.evaluate(() => visit.step(.016, innerWidth / innerHeight)), 'Esc left garage');
  await garageButton.tap();
  await bench.getByText('Zopakovat').tap();
  await page.locator('.atc-lock').waitFor();
  await page.evaluate(() => { visit.dispose(); controller.abort(); });
  assert.equal(await page.locator('.atc-practice,.atc-lock,.atc-start,[data-app=practice]').count(), 0);
  assert.equal(await page.evaluate(() => graphics.active), 'webgpu');
  assert.deepEqual(errors, []);
});
