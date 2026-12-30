// One hardware WebGPU page. No city streaming, real accounts, audio or sockets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Kluby on the actual phone, WebGPU placard, touch, keyboard and Free participation', {
  skip: process.env.ATC_CLUBS_BROWSER !== '1',
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT, 'Run under atc-heavy');
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer } = await import('vite');
  const cacheDir = await mkdtemp(join(tmpdir(), 'atc-clubs-'));
  let browser, server, page, active = true;
  t.after(async () => {
    await page?.evaluate(() => window.cleanup?.()).catch(() => {});
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server?.close();
    await rm(cacheDir, { recursive: true, force: true });
  });
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 5732, watch: null, hmr: false }, logLevel: 'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0], errors = [];
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio'] });
  page = await browser.newPage({ viewport: { width: 360, height: 720 }, hasTouch: true, serviceWorkers: 'block' });
  page.setDefaultTimeout(11000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/WebGPU:|GPUValidation|uncaptured error/.test(m.text())) errors.push(m.text());
  });
  await page.route('**/*', route => {
    const target = route.request().url();
    if (target === url + 'clubs-test') return route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<link rel="stylesheet" href="/css/style.css"><body><canvas width="640" height="360" hidden></canvas>' });
    if (target === url + 'account/premium/status') return route.fulfill({ json: {
      uid: 'fixture', mode: 'test', active, serverTime: Date.now(), expiresAt: Date.now() + 120000, plan: 'monthly',
    } });
    if (!target.startsWith(url) || route.request().method() !== 'GET') return route.abort();
    return route.continue();
  });
  await page.goto(url + 'clubs-test');
  const gpu = await page.evaluate(async () => {
    const { GraphicsApi } = await import('/js/graphics-api.js');
    const graphics = new GraphicsApi({ setApi() {} }, console.warn);
    graphics.onStatus = () => {};
    graphics.onFailure = error => { console.error('WebGPU:', error); return true; };
    await graphics.select('webgpu');
    graphics.world(true);
    const backend = graphics.backend;
    if (!backend?.device || backend.device.adapterInfo.isFallbackAdapter ||
        backend.context.getConfiguration().device !== backend.device) throw Error('Hardware WebGPU is required');
    const { Scene, PerspectiveCamera, Group } = await import('/libs/three.module.js');
    const { makeSky, updateSky } = await import('/js/sky.js');
    const { gradeFor } = await import('/js/postfx.js');
    const { climate } = await import('/js/climate.js');
    const scene = new Scene(), camera = new PerspectiveCamera(65, 16 / 9, .05, 1200), root = new Group();
    scene.add(root);
    const sky = makeSky(scene);
    camera.position.set(3.5, 1.65, 19.3);
    camera.lookAt(7.28, 2.13, 19.3);
    updateSky(sky, .5, camera, scene);
    const renderer = { domElement: document.querySelector('canvas'), info: { render: { frame: 0 } },
      shadowMap: { needsUpdate: true }, toneMappingExposure: sky.exposure };
    async function render() {
      renderer.info.render.frame++;
      if (!graphics.render({ renderer, scene, camera, sky, climate, grade: gradeFor(0,0), blur: 0, vertical: 1, flare: 0,
        settings: { preset: 'medium', shadowRes: 1024, shadows: true, ao: false, rays: false } }))
        throw Error('Frame rejected');
      await backend.device.queue.onSubmittedWorkDone();
      if (graphics.active !== 'webgpu' || backend.context !== backend.canvas.getContext('webgpu') ||
          backend.context.getConfiguration().device !== backend.device) throw Error('Inactive WebGPU');
    }
    await render();
    window.stage = { graphics, scene, root, render };
    return [graphics.active, backend.label];
  });
  assert.equal(gpu[0], 'webgpu');
  t.diagnostic(gpu.join(' '));
  await page.evaluate(async () => {
    const { makePhone } = await import('/js/phone.js');
    const { makePhoneHome } = await import('/js/phone-home.js');
    const { BAR } = await import('/js/clubs/plan.js');
    const { bodyDims } = await import('/js/bodyshape.js');
    const { buildJoints } = await import('/js/bodyjoints.js');
    const { Group } = await import('/libs/three.module.js');
    const access = await import('/js/premium/access.js');
    const { install } = await import('/js/premium/clubs/install.js');
    const { rooms } = await import('/js/premium/rooms/bus.js');
    const { nowMs } = await import('/js/worldclock.js');
    await access.bindPremiumAccount('fixture', true);
    const controller = new AbortController();
    const phone = makePhone({ clock: () => '22:10' });
    const phoneHome = makePhoneHome({ phone, campaign: () => null, balance: () => 0 });
    phone.setHome(phoneHome);
    const { J: parts } = buildJoints(bodyDims('m30', 1.8), new Group(), new Group());
    const player = { _cit: { parts }, grounded: true, speed: 0, pos: BAR.at(3.8, 18), y: 200 };
    const near = { p: BAR, room: stage.root, base: 200, inside: () => true };
    const out = [];
    const link = rooms.bind({ send(packet) { out.push(packet); return true; }, peer: () => null });
    const ctx = { game: {}, scene: stage.scene, player, phone, phoneHome, hint: () => {}, world: { clubs: { near } },
      profileKey: () => 'cz:test', regionId: () => 'cz', isBusy: () => false, signal: controller.signal,
      get graphicsApi() { return stage.graphics.active; } };
    const plugin = install(ctx);
    window.testClub = { ctx, access, plugin, link, out, nowMs };
    window.cleanup = () => {
      controller.abort();
      plugin.dispose();
      link.dispose();
      phone.close();
      stage.graphics.release();
    };
    phone.show(phoneHome);
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const enter = async () => {
    await page.evaluate(() => testClub.ctx.phone.show(testClub.ctx.phoneHome));
    await page.locator('[data-app=clubs]').tap();
  };
  const fit = async () => assert.equal(await page.locator('.atc-phone .atc-pn-body')
    .evaluate(node => node.scrollWidth - node.clientWidth), 0);
  await enter();
  await button('Založit klub').tap();
  await page.getByLabel('Název klubu').fill('Noční linka');
  await button('Měsíc').tap();
  await button('Indigo a šeřík').tap();
  await page.getByLabel('První tanec').selectOption({ label: 'Twist' });
  await fit();
  await page.setViewportSize({ width: 320, height: 550 });
  await fit();
  await button('Uložit klub').focus();
  await page.keyboard.press('Enter');
  await button('Rezervovat salonek').tap();
  await button('Zamluvit na 30 minut').first().tap();
  await button('Spustit program').waitFor();
  await page.waitForFunction(() => {
    testClub.plugin.step();
    return !!stage.root.getObjectByName('Rezervace salonku');
  });
  assert.equal(await page.evaluate(async () => {
    await stage.render();
    return stage.root.getObjectByName('Rezervace salonku')?.material.map.isCanvasTexture;
  }), true);
  await button('Spustit program').tap();
  await page.waitForFunction(() => {
    testClub.plugin.step();
    return testClub.ctx.player._cit.parts.armR.rotation.x > .25;
  });
  await enter();
  await button('Přestat tančit').click();
  await button('Ukončit rezervaci').tap();
  await button('Gesta a tanečky').tap();
  await button('Zamávat').tap();
  await page.waitForFunction(() => {
    testClub.plugin.step();
    return testClub.ctx.player._cit.parts.armR.rotation.x > 1;
  });
  active = false;
  await page.evaluate(async () => {
    const { ctx, plugin, access } = testClub;
    ctx.player.speed = 2;
    plugin.step();
    ctx.player.speed = 0;
    await access.refreshPremium();
  });
  await enter();
  await button('Upravit klub a program · Premium').waitFor();
  assert.equal(await page.locator('.cl-crest strong').textContent(), 'Noční linka');
  assert.equal(await button('Rezervovat salonek').count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => testClub.ctx.phone.isOpen), false);
  await page.evaluate(() => {
    const { link, nowMs } = testClub;
    link.publish({ id: 'one', region: 'cz', selfId: 'free', hostId: 'host', isHost: false,
      members: [{ id: 'free', name: 'Host' }, { id: 'host', name: 'Ella' }] });
    testClub.receive = (type, data) => link.receive({ roomId: 'one', fromId: 'host', isHost: true, channel: 'clubs',
      payload: { v: 1, id: 'booking-test', type, ...data } });
    testClub.receive('invite', { venue: 'bar', until: Math.floor(nowMs()) + 60000,
      club: { name: 'Klub hostitele', colors: 1, mark: 0, gesture: 'wave', dance: 1, finale: 4 } });
  });
  await enter();
  await button('Přijmout pozvání').tap();
  assert.equal(await page.evaluate(() => testClub.out[0].payload.type), 'join');
  await page.evaluate(() => testClub.receive('admitted'));
  await button('Chci tančit s ostatními').tap();
  assert.equal(await page.evaluate(() => {
    testClub.receive('start', { time: Math.floor(testClub.nowMs()) - 3000, ids: ['free'] });
    testClub.plugin.step();
    return testClub.ctx.player._cit.parts.kneeL.rotation.x < 0;
  }), true);
  await enter();
  await button('Odejít z programu').tap();
  await fit();
  await page.setViewportSize({ width: 1050, height: 720 });
  const card = await page.locator('.atc-phone').boundingBox();
  await page.mouse.move(card.x + 45, card.y + 32);
  await page.mouse.down();
  await page.mouse.move(5, 5);
  await page.mouse.up();
  assert.equal(await page.evaluate(() => testClub.ctx.phone.isOpen), true);
  await page.mouse.click(5, 5);
  assert.equal(await page.evaluate(() => testClub.ctx.phone.isOpen), false);
  assert.deepEqual(errors, []);
});
