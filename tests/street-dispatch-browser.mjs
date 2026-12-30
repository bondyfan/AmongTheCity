// One local WebGPU city. Shorten only the interval between opportunities
// and select the event rolls. Use the actual streamed roads and vehicles.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const cacheDir = mkdtempSync(join(tmpdir(), 'atc-street-'));
const errors = [];
let server, browser, page;

try {
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 5489, hmr: false, watch: null }, logLevel: 'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio'] });
  page = await browser.newPage({ viewport: { width: 1100, height: 640 }, serviceWorkers: 'block' });
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0, 500)); });
  page.on('console', m => {
    if (/WebGPU:|GPUValidation|Invalid ShaderModule|WGSL|\[incidents\]/.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith(url + 'account/')) return r.fulfill({ json: {} });
    if (u.startsWith(url + 'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method() === 'GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem('atc-settings', JSON.stringify({ graphicsApi: 'webgpu', v: 2, preset: 'low',
      traffic: 120, police: .7, volume: .65, chatVoice: true, mouseLook: false, season: 'summer', weather: 'clear' }));
    sessionStorage.setItem('atc-region-arrival', JSON.stringify({ v: 1, t: Date.now(), to: 'cz', from: 'cz',
      pose: { x: 345, z: -236, heading: -1.12 },
      carry: { devPlace: 'Palackého třída', live: { name: 'Test', choice: { mode: 'single', freeroam: true, realistic: true } } } }));
  });
  await page.goto(url + '?devmode&loanCar=off', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => {
    if (document.querySelector('#atc-api-info')?.textContent.includes('Pokračuje')) throw Error('WebGPU unavailable');
    return window.__atc?.graphicsApi === 'webgpu' && __atc.game.mode === 'play' &&
      document.getElementById('atc-webgpu')?.getClientRects().length && !document.getElementById('enter-overlay');
  }, null, { timeout: 150000 });
  const initial = await page.evaluate(async () => {
    const a = window.a = __atc;
    if (a.graphicsApi !== 'webgpu' || a.net || !a.streetDispatch?.pursuit) throw Error('Expected single-player WebGPU');
    const clock = window.day = await import('/js/worldclock.js');
    clock.pauseDevTime(true);
    clock.setDevTime(16, 0);
    window.audio = await import('/js/audio.js');
    window.addEventListener('keydown', () => audio.initAudio(), { once: true });
    return { api: a.graphicsApi, graphics: a.settings.graphicsApi, police: a.traffic.patrolP, at: [a.player.pos.x,a.player.pos.z] };
  });
  console.log(initial);
  await page.keyboard.press('Shift');
  await page.waitForFunction(() => a.graphicsApi === 'webgpu' && audio.audioGraph() && Math.abs(a.traffic.hour - 16) < .01 &&
    a.world.ready(a.player.pos) && a.traffic.cars.size > 10, null, { timeout: 45000 });

  const start = await page.evaluate(() => {
    const d = a.streetDispatch;
    d.random = () => .9;
    d.delay = 0;
    const cars = Array.from(a.traffic.cars, c => c.ai).filter(p => p?.cityK);
    const moving = cars.filter(p => p.edge.cityStreet && p.car.speed > 5);
    const kph = moving.map(p => p.car.speed * 3.6);
    const { ctx } = audio.audioGraph();
    const make = ctx.createBufferSource.bind(ctx);
    window.sirens = [];
    window.utterances = [];
    ctx.createBufferSource = () => {
      const source = make(), start = source.start.bind(source);
      source.start = (...args) => {
        if (source.loop && source.buffer?.duration === .8) sirens.push(source);
        for (const id of ['voice_police_driver_stop', 'voice_police_out', 'voice_police_hands', 'patrol/track1'])
          if (source.buffer && source.buffer === audio.cachedSound(id)) utterances.push(id);
        return start(...args);
      };
      return source;
    };
    audio.warmSounds(['patrol/track1']);
    return { cars: cars.length, moving: moving.length, fastest: Math.max(...kph), profiles: new Set(cars.map(p => p.cityK)).size };
  });
  console.log('traffic', start);
  assert.ok(start.profiles > 4);
  await page.waitForFunction(() => a.ambulance.ambientRunActive || a.streetDispatch.delay > 0, null, { timeout: 5000 });
  const run = await page.evaluate(() => {
    const u = a.ambulance._run;
    if (!u) return null;
    window.van = u.car;
    return { x: van.x, z: van.z, siren: van.siren, onCall: u.onCall, road: u.edge.road.t };
  });
  console.log('ambulance', run);
  assert.ok(run?.siren && run.onCall);
  await page.waitForFunction(() => sirens.length && van.speed > 3 && Math.abs(sirens.at(-1).playbackRate.value - 1) > .003,
    null, { timeout: 12000 });
  await page.waitForFunction(() => !!audio.cachedSound('patrol/track1'));
  const ride = await page.evaluate(async () => {
    const { StreetRadio } = await import('/js/police-radio/street.js');
    const status = { x: van.x, z: van.z, pitch: sirens.at(-1).playbackRate.value, speed: van.speed, stars: a.wanted.stars() };
    const d = a.streetDispatch;
    d.stop();
    if (a.ambulance.ambientRunActive || van.siren) throw Error('Active after cancellation');
    d.random = () => 0;
    d.pursuit.random = () => 0;
    d.delay = 0;
    window.events = [];
    window.radioTest = null;
    const update = d.pursuit.update.bind(d.pursuit);
    d.pursuit.update = dt => {
      const p = d.pursuit;
      // Sample the dispatched car with a controlled listener offset. A
      // second ambient patrol need not happen to be on the same road.
      if (!radioTest && p.phase === 'chasing') {
        const local = new StreetRadio(() => .99);
        const ears = { x: p.patrol.x - 8, z: p.patrol.z };
        audio.setListener(ears.x, ears.z, 0, -1);
        local.update(.2, ears, a.traffic, p, a.ambulance);
        const name = local.last, playing = !!local.voice && utterances.at(-1) === 'patrol/track1';
        ears.x += 120;
        local.update(.2, ears, a.traffic, p, a.ambulance);
        window.radioTest = { name, playing, left: !local.voice };
        local.stop();
        const {x,z} = a.player.pos;
        const dir = a.camera.getWorldDirection(a.camera.position.clone());
        audio.setListener(x,z,dir.x,dir.z);
      }
      if (p.phase !== events.at(-1)?.phase || p.shot !== events.at(-1)?.shot) {
        events.push({ phase: p.phase, siren: p.patrol?.siren, shot: p.shot, flats: p.suspect?.flats?.rear,
          speed: p.suspect?.speed, officers: a.police.officers.out.length, stars: a.wanted.stars() });
      }
      return update(dt);
    };
    return status;
  });
  console.log('moving ambulance', ride);
  assert.equal(ride.stars, 0);
  await page.waitForFunction(() => events.length || a.streetDispatch.delay > 30, null, { timeout: 65000 });
  await page.waitForFunction(() => !a.streetDispatch.pursuit.active || events.at(-1)?.phase === 'talking',
    null, { timeout: 60000 });
  const chase = await page.evaluate(() => ({ events, calls: utterances.slice(), api: a.graphicsApi, stars: a.wanted.stars() }));
  console.log('pursuit', JSON.stringify(chase));
  assert.equal(chase.api, 'webgpu');
  assert.equal(chase.stars, 0);
  assert.ok(chase.events.some(e => e.phase === 'chasing' && e.siren));
  assert.ok(chase.events.every(e => !e.stars));

  const radio = await page.evaluate(() => {
    a.streetDispatch.stop(true);
    day.setDevTime(2, 0);
    return radioTest;
  });
  console.log('passing patrol', radio);
  assert.ok(radio.playing && radio.left);
  await page.waitForFunction(() => Math.abs(a.traffic.hour - 2) < .01 && a.traffic._densK <= .4);
  console.log('night', await page.evaluate(() => ({ hour: a.traffic.hour, density: a.traffic._densK,
    stars: a.wanted.stars(), api: a.graphicsApi })));
  assert.deepEqual(errors, []);
} finally {
  try { await page?.close(); } finally {
    try { await browser?.close(); } finally {
      await server?.close();
      rmSync(cacheDir, { recursive: true, force: true });
    }
  }
}
