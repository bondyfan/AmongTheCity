// Opt in under atc-heavy. One offline WebGPU page, deterministic positions,
// actual phone, map editor, room bus, race middleware and WebGPU renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { challengeRoutes } from '../js/premium/challenges/dev.js';

test('WebGPU: own route to share, room invitation and Free ghost reply', {
  skip: process.env.ATC_CHALLENGES_WEBGPU !== '1', timeout: 90000,
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT);
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer } = await import('vite');
  const cacheDir = await mkdtemp(join(tmpdir(), 'atc-challenge-'));
  const uid = 'p' + '1'.repeat(32);
  let browser, page, server, origin;
  const errors = [];
  t.after(async () => {
    await page?.evaluate(() => window.cleanup?.()).catch(() => {});
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server?.close();
    await rm(cacheDir, { recursive: true, force: true });
  });
  const fixtures = {
    name: 'challenge-test-accounts',
    configureServer(server) {
      // Test profile service and matching opaque session are both server
      // fixtures. No secure cookie is installed in the HTTP test browser.
      server.middlewares.use((req, res, next) => {
        if (req.url === '/account/challenges/create')
          req.headers.cookie = '__Secure-atc=' + '1'.repeat(64) + '.' + '2'.repeat(32);
        next();
      });
    },
    load(id, opts) {
      if (!opts?.ssr || !id.endsWith('/js/premium/billing/dev.js')) return;
      return `export const premiumDevEnv = () => ({
        GAME_ORIGIN: "${origin}",
        GAME_ACCOUNTS: { fetch: () => Response.json({ uid: "${uid}" }) },
        PREMIUM_ACCOUNTS: { getByName: uid => ({ status: async () => ({
          uid, active: true, mode: 'test', plan: 'monthly', expiresAt: Date.now() + 600000,
        }) }) },
      });`;
    },
  };
  server = await createServer({ configFile: false, cacheDir, plugins: [fixtures, challengeRoutes],
    optimizeDeps: { noDiscovery: true },
    resolve: { alias: { three: join(process.cwd(), 'libs/three.module.js') } },
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error' });
  await server.listen();
  origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio'] });
  page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1100, height: 720 }, hasTouch: true });
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => { errors.push(e.message); t.diagnostic(e.message); });
  page.on('console', m => {
    if (/GPUValidation|WebGPU:|\[routes\]/.test(m.text())) errors.push(m.text());
    if (m.type() === 'error' && !/WebSocket|\[vite\]/i.test(m.text())) t.diagnostic(m.text().slice(0, 300));
  });
  page.on('response', r => {
    if (r.url().includes('/account/challenges/')) t.diagnostic(new URL(r.url()).pathname + ' ' + r.status());
  });
  const posts = [];
  await page.route('**/*', r => {
    const req = r.request(), url = new URL(req.url());
    if (url.origin !== origin) return r.abort();
    if (url.pathname === '/check') return r.fulfill({ contentType: 'text/html', body:
      '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/style.css"><body><canvas width="640" height="360" hidden></canvas>' });
    if (url.pathname === '/account/premium/status') return r.fulfill({ json: {
      uid, active: true, mode: 'test', plan: 'monthly', expiresAt: Date.now() + 600000, serverTime: Date.now(),
    } });
    if (req.method() === 'POST') posts.push(url.pathname);
    if (req.method() === 'GET' || url.pathname.startsWith('/account/challenges/')) return r.continue();
    return r.abort();
  });
  await page.goto(origin + '/check');
  const device = await page.evaluate(async () => {
    const { GraphicsApi } = await import('/js/graphics-api.js');
    const g = new GraphicsApi({ setApi() {} }, console.error);
    g.onStatus = () => {};
    g.onFailure = error => { console.error('WebGPU:', error); return true; };
    await g.select('webgpu');
    g.world(true);
    const gpu = g.backend;
    if (!(gpu?.device instanceof GPUDevice) || gpu.context !== gpu.canvas.getContext('webgpu') ||
        gpu.context.getConfiguration().device !== gpu.device || gpu.device.adapterInfo.isFallbackAdapter)
      throw Error('Hardware WebGPU is required');
    const { Scene, PerspectiveCamera } = await import('/libs/three.module.js');
    const { makeSky, updateSky } = await import('/js/sky.js');
    const { climate } = await import('/js/climate.js');
    const { gradeFor } = await import('/js/postfx.js');
    const scene = new Scene(), camera = new PerspectiveCamera(65, 16 / 9, .1, 2000), sky = makeSky(scene);
    camera.position.set(1, 4, 9);
    camera.lookAt(12, 1, 0);
    const renderer = { domElement: document.querySelector('canvas'), info: { render: { frame: 0 } },
      shadowMap: { needsUpdate: true } };
    window.render = async () => {
      updateSky(sky, .5, camera, scene);
      renderer.toneMappingExposure = sky.exposure;
      if (!g.render({ renderer, scene, camera, sky, climate, grade: gradeFor(0,0), blur: 0, vertical: 1,
        flare: 0, settings: { preset: 'medium', shadowRes: 1024, shadows: true, ao: false, rays: false } }))
        throw Error('WebGPU frame rejected');
      await gpu.device.queue.onSubmittedWorkDone();
      if (g.active !== 'webgpu' || gpu.context.getConfiguration().device !== gpu.device)
        throw Error('WebGPU not active');
    };
    await window.render();
    Object.assign(window, { g, scene });
    window.cleanup = () => { window.unmount?.(); g.release(); };
    return [g.active, gpu.label];
  });
  assert.equal(device[0], 'webgpu');
  t.diagnostic('Active ' + device.join(' '));
  await page.evaluate(async uid => {
    const { makePhone } = await import('/js/phone.js');
    const { makePhoneHome } = await import('/js/phone-home.js');
    const { bindPremiumAccount, hasPremium } = await import('/js/premium/access.js');
    const { bindRoutes, DEFAULT_RULES, saveRoute } = await import('/js/premium/routes/model.js');
    const routes = await import('/js/premium/routes/install.js');
    const challenges = await import('/js/premium/challenges/install.js');
    const { rooms } = await import('/js/premium/rooms/bus.js');
    const phone = makePhone();
    const phoneHome = makePhoneHome({ phone, campaign: () => null, balance: () => 0 });
    const room = { id: 'check', hostId: 'owner', region: 'cz', members: [{ id: 'owner' }, { id: 'guest' }],
      settings: { hour: 10, weather: 'clear', police: true, traffic: true } };
    window.mount = async paid => {
      await bindPremiumAccount(paid ? uid : null, paid);
      if (hasPremium() !== paid) throw Error('Wrong account');
      const car = { kind: 'fabia', x: 0, y: 0, z: 0, speed: 0, heading: -Math.PI / 2 };
      const abort = new AbortController();
      const ctx = { game: { car }, player: { inCar: car, seat: 0 }, phone, phoneHome, scene: window.scene,
        showPhone: screen => phone.show(screen), hint: text => window.hint = text,
        signal: abort.signal, isBusy: () => false, regionId: () => 'cz', profileKey: () => paid ? 'owner' : 'guest',
        account: () => paid ? { uid } : null, get graphicsApi() { return window.g.active; },
        worldMap: { setWaypoint(x,z) { this.waypoint = x === null ? null : {x,z}; } },
        city: { roads: [] }, world: { surfaceY: () => ({ y: 0 }) } };
      if (paid) {
        const session = bindRoutes(ctx, () => false);
        if (!saveRoute(session, { v: 1, name: 'U řeky', id: 'race', rules: DEFAULT_RULES, region: 'cz',
          points: [0, 40, 80].map(x => ({ x, z: 0 })) })) throw Error('No route');
        session.dispose();
      }
      const bus = rooms.bind({ send(msg) { window.sent = msg; return true; } });
      bus.publish({ ...room, selfId: paid ? 'owner' : 'guest', isHost: paid });
      const editor = routes.install(ctx), app = challenges.install(ctx);
      window.unmount = () => { abort.abort(); app.dispose(); editor.dispose(); bus.dispose(); phone.close(); };
      window.receive = () => bus.receive({ ...window.sent, fromId: 'owner', isHost: true });
      window.launch = () => phone.show(phoneHome);
      window.drive = async () => {
        for (let i = 0; i < 60; i++) app.step(.05);
        if (ctx.worldMap.waypoint?.x !== 40) throw Error('Wrong checkpoint');
        const speed = paid ? 20 : 16;
        car.speed = speed;
        for (let i = 1; i <= 100; i++) {
          car.x = i * speed * .05;
          app.step(.05);
          if (i === 20) {
            if (!paid && !ctx.scene.getObjectByName('challenge-ghost')?.visible) throw Error('No ghost');
            await window.render();
          }
        }
        if (ctx.scene.getObjectByName('challenge-ghost') || ctx.worldMap.waypoint || document.querySelector('.ch-hud'))
          throw Error('Race not disposed');
        return window.hint;
      };
    };
    await window.mount(true);
    window.launch();
  }, uid);
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const open = async () => {
    await page.evaluate(() => window.launch());
    await click('Trasy');
    await click('Otevřít výzvy');
    await page.locator('.ch-screen').waitFor();
  };
  await click('Trasy');
  await page.locator('.rt-route').click();
  await click('Sdílet ve výzvách');
  await click('Jet na čas');
  await page.locator('.ch-hud').waitFor();
  assert.match(await page.evaluate(() => window.drive()), /0:03,600/);
  await open();
  await click('Sdílet můj nejlepší čas s duchem');
  await page.locator('.ch-screen input[readonly]').waitFor();
  const url = await page.locator('.ch-screen input[readonly]').inputValue();
  assert.ok(url.startsWith(origin + '/check#vyzva/'));
  await click('Pozvat hráče ve světě');
  assert.equal(await page.evaluate(() => window.sent?.channel), 'challenges');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async link => {
    window.unmount();
    history.replaceState(null, '', link);
    await window.mount(false);
    window.receive();
  }, url);
  await open();
  await page.getByRole('button', { name: 'Výzva od hostitele' }).waitFor();
  assert.deepEqual(posts, ['/account/challenges/create']);
  await click('Otevřít přijatý odkaz');
  await page.getByText('Duch soupeře · 0:03,600', { exact: true }).waitFor();
  assert.equal(await page.locator('.ch-screen').evaluate(e => e.scrollWidth > e.clientWidth + 1), false);
  await click('Závodit s duchem');
  await page.locator('.ch-hud').waitFor();
  assert.match(await page.evaluate(() => window.drive()), /0:04,500.*\+0,900/);
  await open();
  await click('Sdílet můj nejlepší čas s duchem');
  await page.locator('.ch-screen input[readonly]').waitFor();
  assert.notEqual(await page.locator('.ch-screen input[readonly]').inputValue(), url);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.ch-screen').isVisible(), false);
  assert.deepEqual(posts, ['/account/challenges/create', '/account/challenges/read', '/account/challenges/reply']);
  assert.deepEqual(errors, []);
});
