// Opt in with ATC_HOMES_BROWSER=1 under atc-heavy. One full game page,
// an isolated test account and no off-site requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { catalog } from '../js/premium/homes/catalog.js';

test('WebGPU city, phone purchase, selected home, physical threshold and furnished room', {
  skip: process.env.ATC_HOMES_BROWSER !== '1',
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer } = await import('vite');
  const cacheDir = await mkdtemp(join(tmpdir(), 'atc-homes-'));
  let browser, server, page, active = true;
  t.after(async () => {
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server?.close();
    await rm(cacheDir, { recursive:true, force:true });
  });
  const errors = [], saves = [], [studio, flat] = catalog;
  server = await createServer({ cacheDir, server:{ host:'127.0.0.1', port:0, watch:null, hmr:false }, logLevel:'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const uid = 'homes-test', money = 125000;
  const state = { v:3, money, played:130, savedAt:10, look:'1-m06-m06',
    freeCharacter:{ name:'Reality', realistic:true }, pos:{ x:studio.x, z:studio.z, h:0 } };
  browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio'] });
  page = await browser.newPage({ serviceWorkers:'block', viewport:{ width:1080, height:670 }, hasTouch:true });
  page.setDefaultTimeout(25000);
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,320)); });
  page.on('console', m => {
    if (/GPUValidation|WebGPU:|\[premium\].*(homes|decor)|^\[decor\]/.test(m.text())) errors.push(m.text().slice(0,300));
  });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.route('**/*', r => {
    const u = r.request().url();
    if (u === url+'gpu-probe') return r.fulfill({ contentType:'text/html', body:'<!doctype html>' });
    if (u === url+'account/profile') return r.fulfill({ json:{ uid, email:'fixture@example.invalid',
      premiumBilling:'test', saves:{ 'atc-save-free':{ revision:crypto.randomUUID(), state } } } });
    if (u === url+'account/premium/status') return r.fulfill({ json:{ uid, mode:'test', active,
      plan:'monthly', serverTime:Date.now(), expiresAt:Date.now()+600000 } });
    if (u === url+'account/save') saves.push(r.request().postDataJSON().state);
    if (u.startsWith(url+'account/')) return r.fulfill({ json:{} });
    if (u.includes('/dubina-v1/')) return r.fulfill({ json:{ top:[], best:null } });
    if (!u.startsWith(url) || r.request().method() !== 'GET' ||
        /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'hardwareConcurrency',{ value:2 });
    localStorage.setItem('atc-settings',JSON.stringify({ graphicsApi:'webgpu', preset:'medium', v:2,
      season:'summer', weather:'clear', resScale:1, volume:0, mouseLook:false, chatter:false, chatVoice:false }));
    window.checkGPU = () => {
      const canvas = document.querySelector('#atc-webgpu');
      const device = canvas?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi !== 'webgpu' || !canvas?.clientWidth || !canvas.height ||
          !(device instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
      return { api:__atc.graphicsApi, vendor:device.adapterInfo.vendor };
    };
  });
  await page.goto(url+'gpu-probe');
  assert.ok(await page.evaluate(async () => !!await navigator.gpu?.requestAdapter()), 'No WebGPU adapter');
  await page.goto(url+'?devmode&loanCar=off',{ waitUntil:'domcontentloaded', timeout:85000 });
  await page.locator('.atc-welcome:enabled').click({ timeout:80000 });
  await page.locator('.fp-go:enabled').first().click({ timeout:65000 });
  await page.waitForFunction(() => window.__atc?.graphicsApi === 'webgpu' &&
    !document.getElementById('enter-overlay') && __atc.game.mode === 'play', null, { timeout:210000 });
  console.log(await page.evaluate(() => checkGPU()));
  if (await page.evaluate(() => __atc.career.welcome()?.phase === 'film' || !!document.querySelector('.welcome-film'))) {
    await page.locator('.welcome-film').waitFor();
    await page.keyboard.press('Escape');
  }
  await page.evaluate(async () => {
    checkGPU();
    window.homes = await import('/js/premium/homes/model.js');
    window.access = await import('/js/premium/access.js');
    window.events = [];
    for (const name of ['enter','leave']) addEventListener('atc:home-'+name, e => events.push([name,e.detail.home.id]));
  });
  try {
    await page.waitForFunction(() => homes.activeHome() && __atc.career.dressingReady() && __atc.player.grounded,
      null, { timeout:60000 });
    assert.equal(await page.evaluate(() => homes.activeHome().id), studio.id);
    await page.keyboard.press('p');
    await page.locator('[data-app=homes]').tap();
    const app = page.locator('.atc-realty');
    assert.ok((await app.innerText()).includes(studio.address));
    assert.equal(await app.evaluate(e => e.scrollWidth > e.clientWidth+1), false);
    await app.locator('.realty-row').filter({ hasText:flat.name }).tap();
    const press = name => app.getByRole('button',{ name }).tap();
    await press(/^Koupit za/);
    assert.equal(await page.evaluate(() => __atc.wallet.money()), money);
    await press(/^Potvrdit koupi/);
    assert.equal(await page.evaluate(() => __atc.wallet.money()), money-flat.price);
    await press(/^Nastavit jako domov/);
    assert.equal(await page.evaluate(() => homes.activeHome().id), flat.id);
    active = false;
    await page.evaluate(() => access.refreshPremium());
    await app.locator('.realty-view small').filter({ hasText:'V archivu' }).waitFor();
    assert.equal(await page.evaluate(() => homes.activeHome()), null);
    active = true;
    await page.evaluate(() => access.refreshPremium());
    assert.equal(await page.evaluate(() => homes.activeHome().id), flat.id);
    await app.locator('.realty-row').filter({ hasText:studio.name }).tap();
    await press(/^Navigovat ke vchodu/);
    assert.equal(await page.evaluate(() => __atc.phone.isOpen), false);
    console.log('Phone purchase, choice, expiry and renewal OK');
    await page.waitForFunction(id => __atc.world.interiors.models.get(id)?.interiorBuilt, studio.buildingId);
    // The path through each door and lift is checked separately in the building tests.
    // Probe the same unit in the streamed world, on both sides of the actual threshold.
    await page.evaluate(async home => {
      checkGPU();
      const { player, world } = __atc, model = world.interiors.models.get(home.buildingId);
      const { planToWorld } = await import('/js/interiors.js');
      const floor = model.plan.floors[home.floor];
      const unit = floor.units.find(u => u.door.id === home.flat);
      const d = unit.door;
      window.move = delta => {
        Object.assign(player.pos,planToWorld(model.plan.fr,d.u,d.v+unit.side*delta,{}));
        Object.assign(player,{ y:floor.y, vy:0, speed:0, grounded:true });
      };
      move(1.05);
    },studio);
    await page.waitForFunction(id => homes.insideHome()?.buildingId === id &&
      __atc.world.interiors.models.get(id)?.homeDecor && document.querySelector('.dc-launch'), studio.buildingId);
    await page.evaluate(() => { checkGPU(); move(-.77); });
    await page.waitForFunction(id => !homes.insideHome() && !__atc.world.interiors.models.get(id)?.homeDecor, studio.buildingId);
    assert.deepEqual(await page.evaluate(() => events), [['enter',studio.id],['leave',studio.id]]);
    assert.ok(saves.some(s => s?.homes?.realistic?.active === flat.id && s.money === money-flat.price));
    assert.deepEqual(errors,[]);
  } catch (e) {
    console.error(errors, await page.evaluate(() => {
      checkGPU();
      const { player, world } = __atc;
      return { pos:[player.pos.x,player.pos.z,player.y], active:homes.activeHome()?.id, events,
        current:world.interiors.visit?.house?.m.plan.id, ui:document.body.innerText.slice(-650) };
    }).catch(() => null));
    throw e;
  }
});
