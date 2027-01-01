// One disposable offline free-play arrival. Run via atc-heavy with an output
// directory and PLAYWRIGHT_MODULE pointing to playwright-core/index.mjs.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';

const dir = process.argv[2];
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with a capture directory');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const report = { errors: [], shots: [] };
let server, browser, page;
mkdirSync(dir, {recursive: true});
try {
  server = await createServer({ server: { host: '127.0.0.1', port: 55723, hmr: false, watch: null }, logLevel: 'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio']});
  page = await browser.newPage({serviceWorkers: 'block', viewport: {width: 1600, height: 900}, deviceScaleFactor: 1});
  page.setDefaultTimeout(75000);
  page.on('pageerror', e => { report.errors.push(e.message); console.error(e.stack?.slice(0, 360)); });
  page.on('console', m => {
    if (/GPUValidation|WebGPU:|Invalid ShaderModule|GPUError|error while parsing/i.test(m.text()) && report.errors.length < 8) {
      report.errors.push(m.text().slice(0, 360));
      console.error(report.errors.at(-1));
    }
  });
  await page.routeWebSocket(u => u.host !== new URL(url).host, ws => ws.close());
  await page.route('**/*', r => {
    const req = r.request(), u = req.url();
    if (u.startsWith(url + 'account/')) return r.fulfill({ json: {} });
    if (u.includes('/dubina-v1/')) return r.fulfill({ json: { top: [], best: null } });
    return u.startsWith(url) && ['GET', 'HEAD'].includes(req.method()) ? r.continue() : r.abort();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', {value: 2});
    // A known quiet front. The solo clock starts at 06:00 and advances at
    // normal speed. Stand on the footway alongside the Kpt. Bartoše bridge.
    const real = Date.now, offset = Date.parse('2026-07-14T23:55:30Z') - real();
    Date.now = () => real() + offset;
    localStorage.setItem('atc-settings', JSON.stringify({preset: 'high', resScale: 1, v: 2, graphicsApi: 'webgpu',
      volume: 0, season: 'summer', weather: 'clear', mouseLook: false, chatter: false, chatVoice: false}));
    sessionStorage.setItem('atc-region-arrival', JSON.stringify({v: 1, t: Date.now(), to: 'cz', from: 'cz',
      pose: { x: -166.4, z: -865, heading: 1.57 }, carry: { live: { name: 'Host', choice: {
        mode: 'single', freeroam: true, realistic: true, start: null } } } }));
    window.activeGPU = () => {
      const canvas = document.getElementById('atc-webgpu');
      if (window.__atc?.graphicsApi !== 'webgpu' || !canvas?.getClientRects().length) return false;
      const ctx = canvas.getContext('webgpu'), device = ctx?.getConfiguration()?.device;
      return ctx instanceof GPUCanvasContext && device instanceof GPUDevice && device;
    };
  });
  await page.goto(url + 'hra', {waitUntil: 'domcontentloaded', timeout: 90000});
  await page.waitForFunction(() => window.__atc?.game.mode === 'play' && !!activeGPU(), null, {timeout: 260000});
  report.gpu = await page.evaluate(() => {
    const {vendor, architecture, description} = activeGPU().adapterInfo;
    return {api: __atc.graphicsApi, vendor, architecture, description, preset: __atc.settings.preset};
  });
  console.log('Active WebGPU', report.gpu);
  await page.evaluate(async () => {
    const { isDevMode } = await import('/js/devaccess.js');
    if (location.search || isDevMode()) throw Error('Unexpected development mode');
    const { WorldRenderer } = await import('/js/webgpu/renderer.js');
    const { Wetlands } = await import('/js/water/wetlands.js');
    const { camera, scene, world } = __atc;
    const state = window.probe = { frames: 0, clock: await import('/js/worldclock.js') };
    const render = WorldRenderer.prototype.render, wetlands = Wetlands.prototype.update;
    const balloon = () => scene.children.find(o => o.name === 'Sightseeing balloon');
    // Aim before distance selection. The flight still reads its actual
    // weather, clock, terrain and ordinary camera position in the main loop.
    Wetlands.prototype.update = function(...args) {
      wetlands.apply(this, args);
      const root = balloon();
      if (!state.shot || !root) return;
      const [dx, dy, dz, offsetY, fov, local = false] = state.shot;
      const {x, y, z} = root.position;
      if (dy === null) camera.position.set(-174, world.supportY(-174, -865, 240) + 1.68, -865);
      else if (local) camera.position.set(dx, dy, dz).applyQuaternion(root.quaternion).add(root.position);
      else camera.position.set(x + dx, y + dy, z + dz);
      camera.lookAt(x, y + offsetY, z);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
    };
    WorldRenderer.prototype.render = function(frame) {
      if (this.device !== activeGPU()) throw Error('Active WebGPU device changed');
      const result = render.call(this, frame);
      state.frames++;
      const root = balloon();
      const parts = root?.children ?? [];
      const people = parts.filter(o => o.isGroup);
      state.drawn = this.draws.blended.filter(d => parts.some(o => o.material === d.material)).map(d => d.size / 3);
      state.status = { frame: state.frames, hour: __atc.tod * 24, wind: frame.climate.wind, rain: frame.climate.rain,
        crew: people.length, peopleDrawn: people.filter(o => o.children.some(c => c.isSkinnedMesh &&
          this.draws.opaque.some(d => c.material === d.material && this.cache.items.get(c.geometry) === d.buffers))).length,
        visible: root?.visible, at: root?.position.toArray(), alpha: parts[0]?.material.opacity,
        fire: parts[0]?.material.emissiveIntensity, camera: camera.position.toArray(), draws: state.drawn };
      return result;
    };
  });
  await page.waitForFunction(() => probe.status?.alpha > .93 && !document.getElementById('enter-overlay'));
  report.start = await page.evaluate(() => probe.status);
  console.log('Free play', report.start);
  await page.waitForFunction(x => probe.status.at?.[0] > x + 3, report.start.at[0]);
  report.moved = await page.evaluate(() => probe.status);
  console.log('Moving', report.moved);
  await page.addStyleTag({content:'body * {visibility:hidden!important} #atc-webgpu {visibility:visible!important}'});
  async function shot(name, pose) {
    const start = await page.evaluate(p => { probe.shot = p; return probe.frames; }, pose);
    await page.waitForFunction(i => activeGPU() && probe.frames > i + 4 && probe.drawn.length >= 2, start);
    const status = await page.evaluate(() => probe.status);
    report.shots.push({name, ...status});
    console.log(name, status);
    await page.screenshot({path: join(dir, name + '.jpg'), quality: 95});
  }
  await shot('labe', [0, null, 0, -70, 38]);
  await page.waitForFunction(x => probe.drawn.length >= 2 && probe.status.at[0] > x + 2, report.shots[0].at[0]);
  await page.waitForFunction(() => {
    if (probe.status.fire < .57) return false;
    probe.clock.pauseDevTime(true);
    return true;
  });
  const aboveRiver = [-48, 14, -12, 12.7, 37];
  await shot('let', aboveRiver);
  await shot('mesto', [-48, 21, -22, 10.1, 41]);
  await shot('kos', [-3.1, 2.2, 6.8, 2.36, 40, true]);
  await shot('posadka', [2.4, 2.1, -4.4, 1.42, 30, true]);
  await shot('obal', [16, -24, 24, 11.6, 34]);
  await page.evaluate(() => probe.clock.pauseDevTime(false));
  await page.waitForFunction(() => {
    if (probe.status.fire > 0) return false;
    probe.clock.pauseDevTime(true);
    return true;
  });
  await shot('klid', aboveRiver);
  await page.evaluate(() => {
    probe.shot = [0, null, 0, -70, 45];
    const weather = document.querySelector('#atc-set select[name=weather]');
    weather.value = 'rain';
    weather.dispatchEvent(new Event('change'));
  });
  await page.waitForFunction(() => activeGPU() && probe.status.rain > .8 && !probe.status.visible && !probe.drawn.length);
  report.storm = await page.evaluate(() => probe.status);
  console.log('Rain', report.storm);
  await page.evaluate(() => { probe.shot = null; probe.clock.setDevTime(12, 0); });
  await page.waitForFunction(() => activeGPU() && probe.status.hour === 12 && !probe.status.at && !probe.drawn.length);
  report.noon = await page.evaluate(() => probe.status);
  console.log('Noon', report.noon);
  assert.equal(report.shots.find(x => x.name === 'kos').crew, 4);
  assert.ok(report.shots.find(x => x.name === 'kos').peopleDrawn >= 4);
  assert.deepEqual(report.errors, []);
} catch (error) {
  console.error(await page?.evaluate(() => ({ api: window.__atc?.graphicsApi, status: window.probe?.status,
    mode: window.__atc?.game?.mode, loading: document.getElementById('enter-label')?.textContent })).catch(() => null));
  throw error;
} finally {
  await page?.close().catch(() => {});
  await browser?.close().catch(() => {});
  await server?.close();
  writeFileSync(join(dir, 'balloon.json'), JSON.stringify(report, null, 2));
}
