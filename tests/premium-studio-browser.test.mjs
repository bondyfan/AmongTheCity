// ATC_STUDIO_BROWSER=1 through atc-heavy. One offline WebGPU scene, game
// renderer, HG actor, phone, album and encoder. No live account or checkout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('Studio captures WebGPU frames, exports local media, and returns controls', {
  skip: process.env.ATC_STUDIO_BROWSER !== '1',
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer } = await import('vite');
  const cacheDir = await mkdtemp(join(tmpdir(), 'atc-studio-'));
  let page, browser, server, paid = false;
  const errors = [];
  t.after(async () => {
    await page?.evaluate(() => window.cleanup?.()).catch(() => {});
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server?.close();
    await rm(cacheDir, { recursive: true, force: true });
  });
  server = await createServer({ cacheDir, configFile: false, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
    resolve: { alias: { three: resolve('libs/three.module.js') } },
    optimizeDeps: { noDiscovery: true, include: [] } });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio'] });
  page = await browser.newPage({ viewport: { width: 1100, height: 680 }, hasTouch: true, serviceWorkers: 'block' });
  page.setDefaultTimeout(9000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/WebGPU:|GPUValidation|shader error/.test(m.text())) errors.push(m.text()); });
  await page.route('**/*', route => {
    const req = route.request();
    if (!req.url().startsWith(url)) return route.abort();
    if (req.url() === url + 'studio-test') return route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/style.css">' +
        '<link rel="stylesheet" href="/css/touch.css"><body><div id="game"><canvas width="800" height="450" tabindex="-1"></canvas></div>' });
    if (req.url() === url + 'account/premium/status') return route.fulfill({ json: {
      uid: 'studio-test', mode: 'test', active: paid, plan: 'monthly', serverTime: Date.now(), expiresAt: Date.now()+600000,
    } });
    if (req.method() !== 'GET') return route.abort();
    return route.continue();
  });
  await page.goto(url + 'studio-test');
  const api = await page.evaluate(async () => {
    const { GraphicsApi } = await import('/js/graphics-api.js');
    const graphics = new GraphicsApi({ setApi() {} }, console.error);
    graphics.onStatus = () => {};
    graphics.onFailure = error => console.error('WebGPU:', error.message);
    await graphics.select('webgpu');
    graphics.world(true);
    const gpu = graphics.backend;
    if (!gpu || !(gpu.device instanceof GPUDevice) || gpu.context !== gpu.canvas.getContext('webgpu'))
      throw Error('Missing WebGPU device or context');
    const T = await import('/libs/three.module.js');
    const { makeSky, updateSky } = await import('/js/sky.js');
    const { climate } = await import('/js/climate.js');
    const { gradeFor } = await import('/js/postfx.js');
    const { makeHuman } = await import('/js/characters/human.js');
    const { loadHG } = await import('/js/characters/hg.js');
    const { addClipSource, setRoles } = await import('/js/characters/avatars.js');
    const { readClipFile } = await import('/js/characters/rawclips.js');
    const base = '/assets/people/';
    const manifest = await (await fetch(base+'manifest.json')).json();
    addClipSource(readClipFile(await (await fetch(base+manifest.clipFile)).arrayBuffer()));
    setRoles(manifest.roles, manifest.clips);
    const hg = await (await fetch(base+'hg/manifest.json')).json();
    const meta = hg.avatars.find(a => a.id === 'hg_owen');
    const tile = await new T.TextureLoader().loadAsync(base+meta.atlas);
    tile.flipY = false;
    tile.colorSpace = T.SRGBColorSpace;
    const av = await loadHG(base, meta, tile, true);
    const person = makeHuman(av, { archetype: 'm30', seed: 7107 }, { near: true, seed: .3, sharp: false });
    const scene = new T.Scene(), sky = makeSky(scene), camera = new T.PerspectiveCamera(42, 16/9, .08, 1100);
    const road = new T.Mesh(new T.PlaneGeometry(185, 185), new T.MeshStandardMaterial({ color:0x999999 }));
    road.rotation.x = -Math.PI*.5;
    road.receiveShadow = true;
    scene.add(road, person.group);
    const player = { _cit: person, mesh: person.group, pos: { x: 0, z: 0 }, grounded: true, speed: 0, y: 0, heading: 0 };
    const renderer = { domElement: document.querySelector('canvas'), info: { render: { frame: 0 } }, shadowMap: {} };
    const settings = { shadows: false, shadowRes: 1024, preset: 'medium', bloom: false, ao: false, rays: false };
    const lightPools = { pools: { visible: false }, beams: { visible: false } };
    camera.position.set(1, 2, 4);
    camera.lookAt(0, .8, 0);
    updateSky(sky, .682, camera, scene, 0);
    renderer.toneMappingExposure = sky.exposure = .89;
    lightPools._on = sky.nightK;
    const frame = { renderer, scene, sky, settings, camera, player, climate, lightPools,
      grade: gradeFor(sky.warm, sky.nightK), blur: 0, vertical: 1, flare: 0 };
    let runtime;
    window.draw = () => {
      person.walk(0, 0, 0, 0);
      runtime?.step(.04);
      if (!graphics.render(frame) || graphics.active !== 'webgpu' ||
          gpu.context.getConfiguration().device !== gpu.device) throw Error('WebGPU not active');
      return { key: person.clipKey, restored: !person.state.act && camera.position.equals(new T.Vector3(1, 2, 4)) };
    };
    window.draw();
    window.attach = async () => {
      const { input } = await import('/js/input.js');
      const { makePhone } = await import('/js/phone.js');
      const { makePhoneHome } = await import('/js/phone-home.js');
      const { createPremiumRuntime } = await import('/js/premium/runtime.js');
      const access = window.access = await import('/js/premium/access.js');
      window.album = await import('/js/premium/studio/album.js');
      const phone = makePhone();
      const phoneHome = makePhoneHome({ phone, campaign: () => null, balance: () => 0 });
      await access.bindPremiumAccount('studio-test', true);
      let activity;
      const ctx = window.ctx = { renderer, camera, scene, world: {}, player, input, game: { mode: 'play' },
        phoneHome, phone, get graphicsApi() { return graphics.active; }, get gpuCanvas() { return gpu.canvas; },
        get net() { return window.net; },
        profileKey: () => 'solo:test', isBusy: ({ except } = {}) => !!window.busy || except !== 'studio' && !!activity?.(),
        registerActivity(id, fn) { activity = fn; return () => { activity = null; }; },
        hint(msg) { window.hint = msg; } };
      runtime = createPremiumRuntime(ctx, { './studio/install.js': () => import('/js/premium/studio/install.js') });
      await runtime.ready;
      window.dispose = () => runtime.dispose();
      window.cleanup = () => { runtime.dispose(); phone.close(); person.dispose(); graphics.release(); };
    };
    return [graphics.active, gpu.device.adapterInfo?.vendor, gpu.label];
  });
  assert.equal(api[0], 'webgpu');
  t.diagnostic('Active ' + api.join(' '));
  await page.evaluate(() => window.attach());
  const button = name => page.getByRole('button', { name, exact: true });
  const click = name => button(name).click();
  const studio = page.locator('.atc-studio');
  const open = async () => {
    await page.evaluate(() => ctx.phone.show(ctx.phoneHome));
    await page.locator('[data-app=studio]').click();
    await studio.waitFor();
  };
  const frame = () => page.evaluate(() => window.draw());
  const shoot = async () => { await click('Otevřít kameru'); await frame(); };
  const saved = () => page.getByText('Uloženo do alba.', { exact: false }).waitFor();
  const snapshot = async name => {
    const folder = process.env.ATC_STUDIO_SHOTS;
    if (folder?.startsWith('/Volumes/FRANK APFS/')) {
      await mkdir(folder, { recursive: true });
      await page.screenshot({ path: join(folder, name + '.jpg'), quality: 84 });
    }
  };
  await open();
  assert.ok(await button('Kamera · Premium').isVisible());
  assert.equal(await page.locator('dialog[open]').count(), 0);
  paid = true;
  await page.evaluate(() => access.refreshPremium());
  await shoot();
  await click('Vzhled');
  await page.getByLabel('Póza', { exact: true }).selectOption('wave');
  await page.getByLabel('Filtr').selectOption('mono');
  await page.getByLabel('Formát').selectOption('square');
  const posed = await frame();
  assert.ok(posed.restored && posed.key.startsWith('act:'), JSON.stringify(posed));
  await page.locator('.st-preview canvas').click();
  await page.keyboard.down('w');
  assert.equal(await page.evaluate(() => ctx.input.keys.has('KeyW')), false);
  await page.keyboard.up('w');
  await click('Vyfotit');
  await frame();
  await saved();
  await snapshot('studio');
  await click('Album');
  await page.locator('.st-tile').click();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Stáhnout JPG' }).click();
  const file = await download;
  assert.equal(await file.failure(), null);
  assert.match(file.suggestedFilename(), /\.jpg$/);
  const photo = await page.evaluate(async () => {
    const [item] = await album.listPhotos(ctx);
    const jpg = await album.original(ctx, { ...item, kind: 'photo' });
    const thumb = await album.getPhoto(ctx, item.id);
    const other = { profileKey: () => 'solo:other' };
    const img = await createImageBitmap(jpg), small = await createImageBitmap(thumb);
    const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
    c.drawImage(img, 0, 0);
    const { data } = c.getImageData(0, 0, img.width, img.height);
    let min = 255, max = 0, chroma = 0;
    for (let i=0; i<data.length; i+=4) {
      min = Math.min(min, data[i]);
      max = Math.max(max, data[i]);
      chroma = Math.max(chroma, Math.abs(data[i]-data[i+1]), Math.abs(data[i+1]-data[i+2]));
    }
    const result = { width: img.width, height: img.height, poster: small.width, range: max-min, chroma,
      isolated: !(await album.getPhoto(other, item.id)) && !(await album.listPhotos(other)).length };
    img.close();
    small.close();
    return result;
  });
  assert.ok(photo.width === photo.height && photo.poster <= 512 && photo.range > 60 && photo.chroma < 8 && photo.isolated,
    JSON.stringify(photo));
  t.diagnostic('Photo ' + JSON.stringify(photo));
  // Use 02's real stand and material loader. The frame must receive the
  // owner's JPEG, while the guest renderer must leave the stock print alone.
  await page.evaluate(async () => {
    const { mountDecor } = await import('/js/premium/decor/render.js');
    const [item] = await album.listPhotos(ctx);
    const fr = { cx: 0, cz: 0, ux: 1, uz: 0, vx: 0, vz: -1, yaw: 0 };
    const plan = { fr, ring: [[-3,-3],[3,-3],[3,3],[-3,3]] };
    const space = { plan, floor: { y: 0 }, walls: [], slabs: [], model: { group: ctx.scene } };
    const layout = { floor: 0, wall: 0, light: 1, items: [{ type: 'portrait', u: 1, v: 0, r: 0, photo: item.id }] };
    const signal = new AbortController().signal;
    window.stand = mountDecor({ ...ctx, signal }, space, layout);
    window.hasPrint = () => ctx.scene.getObjectByName('domov')?.children.some(o =>
      o.material?.map?.image instanceof HTMLImageElement && o.material.map.image.width === item.width);
    window.guestStand = () => mountDecor({ ...ctx, signal }, space, layout, true);
  });
  await page.waitForFunction(() => window.hasPrint());
  await frame();
  await page.evaluate(() => { stand.dispose(); window.stand = guestStand(); });
  await frame();
  assert.equal(await page.evaluate(() => { const found = hasPrint(); stand.dispose(); return found; }), false);
  await click('Zpět do alba');
  await shoot();
  await click('Režie');
  await page.getByLabel('Pohyb').selectOption('orbit');
  await page.getByLabel('Délka videa').press('Home');
  for (const [width, height] of [[844,390],[390,844]]) {
    await page.setViewportSize({ width, height });
    const ok = await studio.evaluate(root => [...root.querySelectorAll('.st-camera, .st-actions, .st-sidebar, .st-preview')]
      .every(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().bottom <= innerHeight && el.clientHeight > 30));
    assert.ok(ok, 'Layout ' + width);
    await snapshot('studio-' + width);
  }
  await button('Nahrát').tap();
  await frame();
  await button('Ukončit').waitFor();
  const start = Date.now();
  while (Date.now() - start < 2150) {
    await page.waitForTimeout(100);
    assert.ok((await frame()).restored);
  }
  await saved();
  const video = await page.evaluate(async () => {
    const [item] = (await album.listShots(ctx)).filter(i => i.kind === 'video');
    const file = await album.original(ctx, item);
    const element = document.createElement('video');
    const uri = URL.createObjectURL(file);
    try {
      element.muted = true;
      element.src = uri;
      await element.play();
      return { w: element.videoWidth, h: element.videoHeight, bytes: file.size, type: file.type,
        audio: element.captureStream().getAudioTracks().length, photos: (await album.listPhotos(ctx)).length };
    } finally { element.pause(); URL.revokeObjectURL(uri); }
  });
  assert.ok(video.w && video.h && video.bytes > 1000 && !video.audio && video.photos === 1, JSON.stringify(video));
  t.diagnostic('Video ' + JSON.stringify(video));
  const exit = async () => {
    await studio.waitFor({ state: 'detached' });
    assert.ok((await frame()).restored);
    assert.equal(await page.evaluate(() => !!document.body.dataset.panelOpen || ctx.isBusy() || ctx.input.keys.size > 0), false);
  };
  await page.keyboard.press('Escape');
  await exit();
  await page.setViewportSize({ width: 1100, height: 680 });
  await open();
  await page.mouse.move(540, 340);
  await page.mouse.down();
  await page.mouse.move(3, 3);
  await page.mouse.up();
  assert.ok(await studio.isVisible());
  await studio.evaluate(root => {
    const options = { pointerId: 7, bubbles: true, clientX: 3, clientY: 3 };
    for (const type of ['pointerdown','pointercancel','pointerup','click'])
      root.dispatchEvent(new PointerEvent(type, options));
  });
  assert.ok(await studio.isVisible());
  await page.mouse.click(3, 3);
  await exit();
  await open();
  await shoot();
  await page.evaluate(() => { window.net = { online: true }; });
  await frame();
  await exit();
  await open();
  assert.equal(await button('Otevřít kameru').isEnabled(), false);
  paid = false;
  await page.evaluate(async () => { window.net = null; await access.refreshPremium(); });
  await page.locator('.st-tile').first().click();
  await page.getByRole('link', { name: /Stáhnout/ }).waitFor();
  await click('Smazat');
  await click('Ponechat');
  await click('Smazat');
  await click('Trvale smazat');
  await page.locator('.st-tile').first().waitFor();
  assert.equal(await page.locator('.st-tile').count(), 1);
  paid = true;
  await page.evaluate(() => access.refreshPremium());
  await shoot();
  await click('Nahrát');
  await frame();
  await page.waitForTimeout(300);
  await frame();
  paid = false;
  await page.evaluate(() => access.refreshPremium());
  await frame();
  assert.ok(await button('Ukončit').isEnabled());
  await page.keyboard.press('Escape');
  await exit();
  await page.waitForFunction(async () => (await album.listShots(ctx)).length === 2);
  const capacity = await page.evaluate(async () => {
    const [item] = await album.listPhotos(ctx);
    const poster = await album.getPhoto(ctx, item.id);
    const shot = { kind: 'photo', width: item.width, height: item.height, poster, file: poster };
    let profile = 'solo:limit';
    const local = { profileKey: () => profile };
    const pending = album.saveShot(local, profile, shot);
    profile = 'solo:other';
    const rejected = await pending.then(() => false, () => true);
    profile = 'solo:limit';
    const put = () => album.saveShot(local, profile, shot);
    const first = await put();
    for (let i=1; i<album.LIMIT-1; i++) await put();
    const last = await Promise.allSettled([put(), put()]);
    return { rejected, full: last.filter(r => r.reason?.message === 'full').length,
      count: (await album.listPhotos(local)).length, retained: !!(await album.getPhoto(local, first)) };
  });
  assert.deepEqual(capacity, { rejected: true, full: 1, count: 36, retained: true });
  await open();
  await page.evaluate(() => window.dispose());
  await exit();
  assert.deepEqual(errors, []);
});
