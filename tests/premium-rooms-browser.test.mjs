// One hardware WebGPU page + one socket-only guest on the local room relay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { localRooms } from './premium-rooms-fixture.mjs';

test('phone creates and closes a private world on WebGPU, with a Free socket guest', {
  skip: process.env.ATC_ROOMS_BROWSER !== '1', timeout: 150000,
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT);
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer } = await import('vite');
  const cacheDir = await mkdtemp(join(tmpdir(), 'atc-rooms-'));
  let browser, page, server;
  t.after(async () => {
    await page?.evaluate(() => window.cleanup?.()).catch(() => {});
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server?.close();
    await rm(cacheDir, { recursive: true, force: true });
  });
  server = await createServer({ cacheDir, configFile: false, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
    resolve: { alias: { three: join(process.cwd(), 'libs/three.module.js') } },
    optimizeDeps: { noDiscovery: true },
    plugins: [{ name: 'local-game', configureServer(vite) {
      // Serve the top-level document from the same real loopback server
      // as the socket, so Chrome can identify its local network origin.
      vite.middlewares.use('/rooms-fixture', (_, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/style.css">' +
          '<link rel="stylesheet" href="/css/touch.css"><body><canvas width="380" height="640" hidden></canvas>');
      });
    }, load(id) {
      if (id.endsWith('/server-config.js')) return "export const SERVER_URL = 'http://127.0.0.1:8787'";
    } }],
  });
  await server.listen();
  const { client, guest, host, origin } = await localRooms(t, server);
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio'] });
  page = await browser.newPage({ viewport: { width: 390, height: 780 }, hasTouch: true, serviceWorkers: 'block' });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/GPUValidation|WebGPU:/.test(m.text())) errors.push(m.text());
    if (m.type() === 'error' || m.text().includes('Svět se nepodařilo'))
      t.diagnostic(m.text().replace(/\?[^\s']+/g, '').slice(0, 250));
  });
  page.on('websocket', socket => t.diagnostic('Socket path ' + new URL(socket.url()).pathname));
  await page.context().addCookies([{ name: '__Secure-atc', value: host.secret, secure: true,
    httpOnly: true, sameSite: 'Strict', domain: '127.0.0.1', path: '/account' }]);
  await page.route(url => url.origin !== origin || url.pathname.startsWith('/account/'), route => {
    const url = route.request().url();
    if (url === origin + '/account/premium/status') return route.fulfill({ json: {
      uid: host.uid, mode: 'test', active: true, plan: 'monthly', serverTime: Date.now(), expiresAt: Date.now() + 600000,
    } });
    return route.abort();
  });
  await page.goto(origin + '/rooms-fixture');
  const active = await page.evaluate(async () => {
    const { GraphicsApi } = await import('/js/graphics-api.js');
    const graphics = new GraphicsApi({ setApi() {} }, console.error);
    window.cleanup = () => graphics.release();
    graphics.onStatus = () => {};
    graphics.onFailure = () => true;
    await graphics.select('webgpu');
    graphics.world(true);
    const gpu = graphics.backend;
    if (!gpu?.device || gpu.device.adapterInfo.isFallbackAdapter ||
        gpu.context !== gpu.canvas.getContext('webgpu') || gpu.context.getConfiguration().device !== gpu.device)
      throw Error('Hardware WebGPU is required');
    const { Scene, PerspectiveCamera, Fog } = await import('/libs/three.module.js');
    const scene = new Scene(), camera = new PerspectiveCamera(55, 390/780, .1, 1500);
    scene.fog = new Fog(0xa8b8c8, 180, 900);
    camera.position.set(0, 1.7, 8);
    const { makeSky, updateSky } = await import('/js/sky.js');
    const { climate } = await import('/js/climate.js');
    const { gradeFor } = await import('/js/postfx.js');
    const sky = makeSky(scene);
    updateSky(sky, .5, camera, scene);
    const renderer = { domElement: document.querySelector('canvas'), info: { render: { frame: 0 } },
      shadowMap: { needsUpdate: true }, toneMappingExposure: sky.exposure };
    const render = async () => {
      if (!graphics.render({ renderer, scene, camera, sky, climate, grade: gradeFor(0, 0), blur: 0,
        vertical: 1, flare: 0, settings: { preset: 'medium', shadowRes: 1024, shadows: true, ao: false, rays: false } }))
        throw Error('Frame submission failed');
      await gpu.device.queue.onSubmittedWorkDone();
      if (graphics.active !== 'webgpu' || gpu.context.getConfiguration().device !== gpu.device) throw Error('Inactive WebGPU');
    };
    await render();
    Object.assign(window, { graphics, scene, camera, render });
    return graphics.active;
  });
  assert.equal(active, 'webgpu');
  t.diagnostic('Confirmed WebGPU after hardware frame submission');
  await page.evaluate(async uid => {
    const { makePhone } = await import('/js/phone.js');
    const { makePhoneHome } = await import('/js/phone-home.js');
    const { install } = await import('/js/premium/rooms/install.js');
    const { bindPremiumAccount } = await import('/js/premium/access.js');
    if (!(await bindPremiumAccount(uid, true)).active) throw Error('Fixture account unavailable');
    const api = await import('/js/premium/rooms/api.js');
    const phone = makePhone();
    const phoneHome = makePhoneHome({ phone, campaign: () => null, balance: () => 0 });
    const ctrl = new AbortController();
    const ctx = { scene, camera, phone, phoneHome, get graphicsApi() { return graphics.active; },
      game: {}, player: { pos: { x: 0, z: 0 }, y: 0, walkT: 0 }, world: { heightAt: () => 0 },
      worldMap: { setWaypoint(x, z) { this.waypoint = x === null ? null : { x, z }; } },
      signal: ctrl.signal, isBusy: () => false, profileKey: () => 'profile', regionId: () => 'cz',
      account: () => ({ uid }), career: { isFreePlay: () => true, multiplayerKey: () => null },
      traffic: { patrolP: .7 }, hint: console.info, showPhone: target => phone.show(target) };
    const instance = install(ctx);
    window.cleanup = () => { ctrl.abort(); instance.dispose(); phone.close(); graphics.release(); };
    Object.assign(window, { api, ctx, instance });
    phone.show(phoneHome);
  }, host.uid);
  const btn = name => page.getByRole('button', { name, exact: true });
  await page.locator('[data-app=rooms]').tap();
  await btn('O hodinu později').press('Enter', { timeout: 45000 }).catch(async error => {
    t.diagnostic(await page.locator('.atc-phone').first().innerText());
    t.diagnostic(JSON.stringify(errors));
    throw error;
  });
  await btn('Policie').tap();
  await btn('Provoz').tap();
  await btn('Změnit počasí, nyní Jasno').tap();
  await btn('Založit svět').tap();
  const remote = client(guest);
  await remote.take(m => m.type === 'view');
  await btn('Pozvat Janek').tap();
  const { inbox } = await remote.take(m => m.inbox?.length);
  remote.send({ type: 'join', region: 'cz', key: inbox[0].key });
  const { room } = await remote.take(m => m.room);
  assert.deepEqual(room.settings, { hour: 17, police: false, traffic: false, weather: 'rain' });
  assert.equal(room.isHost, false);
  await btn('Odebrat').waitFor();
  assert.ok(await page.locator('.atc-open .atc-pn-body').evaluate(b => b.scrollWidth <= b.clientWidth + 1));
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => ctx.phone.isOpen), false);
  remote.send({ type: 'motion', roomId: room.id, state: { x: 0, y: 0, z: 1, h: 0, wt: 0 } });
  await page.waitForFunction(id => api.roomPeer(id)?.state?.z === 1, room.selfId);
  const frame = await page.evaluate(async id => {
    instance.step(.02);
    await render();
    const { tod } = await import('/js/worldclock.js');
    const { climateSettings } = await import('/js/settings.js');
    const wanted = await import('/js/wanted.js');
    return [!!api.roomPeer(id)?.cit, tod(), ctx.traffic.patrolP, climateSettings().weather,
      wanted.add(50, 'test'), api.sendRoomMessage('clubs', { v: 1 }, id)];
  }, room.selfId);
  assert.deepEqual(frame, [true, 17/24, 0, 'rain', 0, true]);
  assert.equal((await remote.take(m => m.type === 'message')).isHost, true);
  assert.equal((await remote.take(m => m.type === 'motion')).state.x, 0);
  await page.evaluate(() => api.openRooms());
  await btn('Najít na mapě · Janek').tap();
  assert.deepEqual(await page.evaluate(() => ctx.worldMap.waypoint), { x: 0, z: 1 });
  await btn('O hodinu dříve').tap();
  await btn('Policie').tap();
  await btn('Uložit pravidla').tap();
  const changed = await remote.take(m => m.room?.settings.hour === 16);
  assert.deepEqual(changed.room.settings, { hour: 16, police: true, traffic: false, weather: 'rain' });
  await page.waitForFunction(() => api.currentRoom()?.settings.hour === 16 && ctx.traffic.patrolP === .7);
  await btn('Ukončit svět').tap();
  await btn('Potvrdit').tap();
  await remote.take(m => m.reason === 'ended');
  await page.waitForFunction(() => api.currentRoom() === null);
  assert.equal(await page.evaluate(() => ctx.traffic.patrolP), .7);
  assert.equal(await page.evaluate(() => ctx.worldMap.waypoint), null);
  assert.deepEqual(errors, []);
});
