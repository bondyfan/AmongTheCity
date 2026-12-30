// Run through atc-heavy with ATC_OFFERS_BROWSER=1 and PLAYWRIGHT_MODULE pointing to Playwright.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const { ATC_HEAVY_SLOT, PLAYWRIGHT_MODULE, ATC_OFFER_PREVIEW } = process.env;
test('WebGPU: preserve the dealer and phone under offers and pricing', {
  skip: process.env.ATC_OFFERS_BROWSER !== '1', timeout: 90000,
}, async t => {
  assert.ok(ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const { createServer } = await import('vite');
  const { chromium } = await import(PLAYWRIGHT_MODULE || 'playwright-core');
  const server = await createServer({
    configFile: false, logLevel: 'error', resolve: { alias: { three: resolve('libs/three.module.js') } },
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true },
  });
  let browser, page;
  const errors = [];
  t.after(async () => {
    await page?.evaluate(() => { window.dispose?.(); window.gpu?.dispose(); }).catch(() => {});
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server.close();
  });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio'] });
  page = await browser.newPage({ viewport: { width: 920, height: 610 }, serviceWorkers: 'block', hasTouch: true });
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const req = route.request();
    if (req.method() !== 'GET' || !req.url().startsWith(base)) {
      errors.push(req.method() + ' blocked');
      return route.abort();
    }
    if (req.url() === base + 'offers-test') return route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/style.css"><body></body>' });
    return route.continue();
  });
  await page.goto(base + 'offers-test');
  const api = await page.evaluate(async () => {
    const { openRenderer } = await import('/js/webgpu/renderer.js');
    window.gpu = await openRenderer(e => { throw Error(e.message); });
    document.body.prepend(gpu.canvas);
    window.activeGPU = () => {
      const ctx = gpu.canvas.getContext('webgpu');
      if (!(ctx instanceof GPUCanvasContext && gpu.device instanceof GPUDevice &&
        ctx === gpu.context && ctx.getConfiguration().device === gpu.device)) throw Error('WebGPU inactive');
      return 'webgpu';
    };
    return [activeGPU(), gpu.label];
  });
  assert.equal(api[0], 'webgpu');
  t.diagnostic(api.join(' '));
  await page.evaluate(async () => {
    activeGPU();
    await import('/js/premium/pricing/keys.js');
    const { bindPremiumAccount } = await import('/js/premium/access.js');
    const { install } = await import('/js/premium/offers/install.js');
    const { offerPremium } = await import('/js/premium/offers.js');
    const { CarPanel } = await import('/js/shoppanel.js');
    const { Garage } = await import('/js/garage.js');
    const { makePhone } = await import('/js/phone.js');
    await bindPremiumAccount(null);
    const host = new AbortController();
    window.busy = false;
    const ctx = { signal: host.signal, isBusy: () => window.busy };
    const runtime = install(ctx);
    const mine = { kind: 'fabia', color: 0x112233, fleetId: 'old', x: 10, z: 0, owned: true };
    const next = { kind: 'octavia', color: 0x662211, x: 1, z: 0, _show: {} };
    const garage = new Garage({ player: { pos: { x: 0, z: 0 } }, game: {}, parked: [mine, next] });
    garage.car = mine;
    window.buys = 0;
    window.dealer = new CarPanel({ garage, money: () => 2000000, onBuy: () => { window.buys++; } });
    dealer.show(garage.view(next));
    window.keep = dealer.panel.body.querySelector('.atc-pn-actions button');
    window.sameCar = () => dealer.isOpen && garage.car === mine && dealer._view.car === next &&
      garage.count === 1 && buys === 0 && keep.isConnected && document.activeElement === keep &&
      document.body.dataset.panelOpen === '1';
    window.phone = ctx.phone = makePhone({});
    const { realtyScreen } = await import('/js/premium/homes/phone.js');
    const { roomScreen } = await import('/js/premium/rooms/screen.js');
    ctx.wallet = { money: () => 2000000 };
    ctx.career = { homeState: () => undefined };
    window.showHomes = () => phone.show(realtyScreen(ctx, { book: () => null, valid: () => true }));
    window.showWorlds = () => phone.show(roomScreen(ctx, {
      state: { ready: true, inbox: [] }, show() {}, hide() {},
    }));
    window.showPhone = () => phone.show({ title: 'Test', build(body) {
      const draft = document.createElement('input');
      draft.value = 'Pardubice';
      body.append(draft);
      for (const [feature, source] of [['tuning', 'plate'], ['travel'], ['style', 'outfit']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.id = button.textContent = feature;
        button.onclick = () => { window.finished = offerPremium(feature, { source, anchor: button }); };
        body.append(button);
      }
    } });
    window.dispose = () => { host.abort(); runtime.dispose(); phone.close(); dealer.close(); };
    window.staleAnchor = () => offerPremium('routes', { anchor: keep });
  });

  const dialog = page.locator('dialog.atc-offer[open]');
  const pricing = page.locator('dialog.atc-premium[open]');
  const preview = async name => {
    if (ATC_OFFER_PREVIEW) await dialog.locator('section').screenshot({ path: resolve(ATC_OFFER_PREVIEW, name + '.png') });
  };
  assert.equal(await dialog.count(), 0);
  await page.getByRole('button', { name: /Nechat si obě auta/ }).click();
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /protiúčet/);
  assert.doesNotMatch(await dialog.innerText(), /připravujeme/iu);
  assert.equal(await pricing.count(), 0);
  await preview('auto');
  assert.equal(await dialog.locator('button:focus').innerText(), 'Zpět k autům');
  await page.keyboard.press('Tab');
  assert.equal(await dialog.locator('button:focus').innerText(), 'Cena a výhody');
  await page.keyboard.press('Enter');
  await pricing.waitFor();
  assert.match(await pricing.locator('select option:checked').innerText(), /aut/i);
  assert.equal(await pricing.locator('.premium-prices button:visible').count(), 1);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => sameCar());
  await page.evaluate(() => keep.click());
  assert.equal(await dialog.count(), 0);
  await page.evaluate(() => showPhone());
  await page.evaluate(() => staleAnchor());
  assert.equal(await dialog.count(), 0);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#tuning').tap();
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /Vlastní SPZ/);
  await preview('spz');
  assert.ok(await dialog.locator('section').evaluate(el => el.scrollWidth <= el.clientWidth));
  const inside = await dialog.locator('h2').boundingBox();
  const x = inside.x + 5, y = inside.y + 5;
  for (const [start, end] of [[[x, y], [4, 4]], [[4, 4], [x, y]]]) {
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(...end, { steps: 4 });
    await page.mouse.up();
    assert.equal(await dialog.count(), 1);
  }
  for (const kind of ['pointercancel', 'different']) {
    await dialog.evaluate((el, kind) => {
      const fire = (type, pointerId) => el.dispatchEvent(new PointerEvent(type,
        { pointerId, clientX: 4, clientY: 4, bubbles: true }));
      fire('pointerdown', 1);
      if (kind === 'pointercancel') fire('pointercancel', 1);
      fire('pointerup', kind === 'different' ? 2 : 1);
      fire('click', 1);
    }, kind);
    assert.equal(await dialog.count(), 1);
  }
  await page.touchscreen.tap(4, 4);
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await page.evaluate(async () => {
    await finished;
    return phone.isOpen && document.activeElement.id === 'tuning' &&
      phone.panel.body.querySelector('input').value === 'Pardubice';
  }));
  await page.evaluate(() => showHomes());
  await page.locator('.realty-row').first().tap();
  const place = await page.locator('.realty-view h3').innerText();
  await page.getByRole('button', { name: /Vlastní bydlení/ }).tap();
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => phone.isOpen && document.activeElement.textContent.includes('Vlastní bydlení'));
  assert.equal(await page.locator('.realty-view h3').innerText(), place);
  await page.evaluate(() => showWorlds());
  await page.getByRole('button', { name: 'Zjistit víc o Premium' }).tap();
  await dialog.waitFor();
  await page.evaluate(() => { window.busy = true; });
  await dialog.waitFor({ state: 'hidden' });
  await page.evaluate(() => { window.busy = false; showPhone(); });
  await page.setViewportSize({ width: 568, height: 320 });
  await page.locator('#style').tap();
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /20 outfitů/);
  await preview('outfit');
  await dialog.getByRole('button', { name: 'Zpět k outfitům' }).tap();
  await page.waitForFunction(() => phone.isOpen && document.activeElement.id === 'style');
  await page.locator('#travel').tap();
  await dialog.getByText('Cena a výhody').tap();
  await pricing.waitFor();
  await page.evaluate(() => dispose());
  await pricing.waitFor({ state: 'hidden' });
  assert.ok(await page.evaluate(async () => {
    await finished;
    return activeGPU() === 'webgpu' && !document.body.dataset.panelOpen && !document.querySelector('dialog');
  }));
  assert.deepEqual(errors, []);
});
