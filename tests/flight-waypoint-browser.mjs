// One local guest on the Přelouč return road. Let the real flight and
// navigation updates run for several refresh intervals after each action.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { TURN } from '../js/welcome/kuba/route.js';
import { airportMarks } from '../js/airport-marks.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors = [];
let server, browser, page;

async function check(target) {
  await page.waitForFunction(() => window.flightSeconds >= .8);
  const state = await page.evaluate(() => {
    checkGPU();
    const { worldMap, minimap, navigation, airport } = __atc;
    return [airport.flight?.home, airport.flight?.trip.state, worldMap.waypoint, minimap.waypoint, navigation.destination];
  });
  assert.deepEqual(state, ['LKPD', 'none', target, target, target]);
}

try {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio'] });
  page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 960, height: 540 } });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/GPUValidation|Invalid ShaderModule/.test(m.text())) errors.push(m.text().slice(0, 250));
  });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith(url + 'account/')) return r.fulfill({ json: {} });
    if (!u.startsWith(url) || r.request().method() !== 'GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(() => {
    localStorage.setItem('atc-settings', JSON.stringify({ graphicsApi: 'webgpu', preset: 'medium', v: 2,
      volume: 0, mouseLook: false, chatter: false, chatVoice: false }));
    localStorage.setItem('atc-look', '1-m01-m01');
    const live = { name: 'Test', choice: { mode: 'single', freeroam: true, realistic: true } };
    sessionStorage.setItem('atc-region-arrival', JSON.stringify({ v: 1, t: Date.now(), to: 'cz', from: 'cz',
      pose: { x: -2084.9, z: 1216, heading: 0 }, carry: { devPlace: 'Pardubice', live } }));
    window.checkGPU = () => {
      const device = document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi !== 'webgpu' || !(device instanceof GPUDevice)) throw Error('WebGPU inactive');
      return [__atc.graphicsApi, device.constructor.name, device.adapterInfo.vendor];
    };
  });
  await page.goto(url + '?devmode&loanCar=off&region=cz', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__atc?.graphicsApi === 'webgpu' && __atc.game.mode === 'play' &&
    !document.getElementById('enter-overlay'), null, { timeout: 180000 });
  console.log('GPU', await page.evaluate(() => checkGPU()));
  await page.waitForFunction(() => __atc.airport?.flight && __atc.navigation && __atc.worldMap);
  await page.evaluate(() => {
    if (__atc.net) throw Error('Expected offline guest');
    const flight = __atc.airport.flight, update = flight.update;
    window.flightSeconds = 0;
    flight.update = dt => { update(dt); window.flightSeconds += dt; };
  });
  await check(null);
  await page.evaluate(async () => {
    const { directions, toStation } = await import('/js/welcome/kuba/route.js');
    window.route = directions(__atc);
    route.point(toStation(__atc.player.pos), true);
    window.flightSeconds = 0;
  });
  await check(TURN);
  assert.ok(await page.evaluate(() => route.active));
  const { x, z } = airportMarks().find(p => p.label === 'Letiště Pardubice');
  await page.evaluate(({ x, z }) => {
    __atc.worldMap.setWaypoint(x, z);
    route.clear();
    window.flightSeconds = 0;
  }, { x, z });
  await check({ x, z });
  await page.evaluate(() => {
    __atc.worldMap.cancelWaypoint();
    window.flightSeconds = 0;
  });
  await check(null);
  assert.deepEqual(errors, []);
  console.log('Pardubice airport: free roam, station approach, manual airport and cancellation passed');
} finally {
  await page?.close().catch(() => {});
  await browser?.close().catch(() => {});
  await server?.close();
}
