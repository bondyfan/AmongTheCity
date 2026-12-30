// Run this one file with ATC_PHONE_BROWSER=1 under atc-heavy. No game account or radio network.
import test from 'node:test';
import assert from 'node:assert/strict';

test('phone in WebGPU, touch and mouse, late installs, profile, expiry, abort and gestures',
  { skip: process.env.ATC_PHONE_BROWSER !== '1' }, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer } = await import('vite');
  let browser, page, server;
  t.after(async () => {
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await server?.close();
  });
  server = await createServer({ server: { host:'127.0.0.1', port:5719, hmr:false, watch:null }, logLevel:'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const errors = [], external = [];
  let active = true;
  browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio'] });
  page = await browser.newPage({ serviceWorkers:'block', viewport:{ width:390, height:844 }, hasTouch:true,
    isMobile:true, reducedMotion:'reduce' });
  page.setDefaultTimeout(7500);
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', route => {
    const target = route.request().url();
    if (target === url + 'personal') return route.fulfill({ contentType:'text/html', body:
      '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/css/style.css"><body><canvas width="16" height="16"></canvas>' });
    if (target === url + 'account/premium/status') return route.fulfill({ json:{
      uid:'test', active, serverTime:Date.now(), expiresAt:Date.now() + 60000, plan:'monthly', mode:'test',
    } });
    if (!target.startsWith(url)) { external.push(target); return route.abort(); }
    return route.continue();
  });
  await page.goto(url + 'personal');
  const api = await page.evaluate(async () => {
    const device = await (await navigator.gpu?.requestAdapter())?.requestDevice();
    if (!device) return null;
    const canvas = document.querySelector('canvas').getContext('webgpu');
    canvas.configure({ device, format:navigator.gpu.getPreferredCanvasFormat() });
    const commands = device.createCommandEncoder();
    commands.beginRenderPass({ colorAttachments:[{view:canvas.getCurrentTexture().createView(),
      clearValue:[0,0,0,1], loadOp:'clear', storeOp:'store'}] }).end();
    device.queue.submit([commands.finish()]);
    await device.queue.onSubmittedWorkDone();
    return canvas.getConfiguration()?.device === device ? 'webgpu' : null;
  });
  assert.equal(api, 'webgpu');
  console.log('Active API', api);
  await page.evaluate(async () => {
    const { makePhone } = await import('/js/phone.js');
    const { makePhoneHome } = await import('/js/phone-home.js');
    const { CarRadio } = await import('/js/carradio.js');
    const { install } = await import('/js/premium/personal/install.js');
    const access = await import('/js/premium/access.js');
    await access.bindPremiumAccount('test', true);
    const phone = makePhone({ clock:() => '14:32' });
    const home = makePhoneHome({ phone, campaign:() => null, balance:() => 1500 });
    const car = {}, controller = new AbortController();
    const radio = new CarRadio(() => null);
    radio.retune = () => { radio.status = 'live'; };
    const host = { phone, phoneHome:home, radio, game:{ mode:'play', car }, player:{ inCar:car, seat:0 },
      signal:controller.signal, profileKey:() => 'cz:test', account:() => null, isBusy:() => false,
      career:{phoneProfile:() => ({ name:'Ela', unlocked:{ kroky:5, auto:7 }, driveM:4300, districts:2 })} };
    phone.show(home);
    const personal = install(host);
    window.testPhone = { phone, home, controller, radio, access, personal };
  });
  const button = name => page.getByRole('button', { name, exact:true });
  const shot = async name => {
    if (process.env.CAPTURE_DIR) await page.locator('.atc-phone').screenshot({ path:process.env.CAPTURE_DIR + '/' + name + '.png' });
  };
  const labels = () => page.locator('.ph-app .ph-label').allTextContents();
  const body = page.locator('.atc-phone .atc-pn-body');
  const layout = async () => {
    const { overflow, targets, collision } = await body.evaluate(root => ({
      overflow:root.scrollWidth - root.clientWidth,
      targets:[...root.querySelectorAll('button')].filter(b => b.getClientRects().length)
        .every(b => b.offsetHeight >= 44 && b.offsetWidth >= 44),
      collision:document.querySelector('.ph-time').getBoundingClientRect().bottom > root.getBoundingClientRect().top,
    }));
    assert.deepEqual({ overflow, targets, collision }, { overflow:0, targets:true, collision:false });
  };
  assert.deepEqual((await labels()).slice(0, 6), ['Mapy','Kampaně','Zprávy','Kontakty','Jízdenky','Banka']);
  assert.deepEqual(await page.locator('.ph-app kbd').allTextContents(), ['M','L']);
  await page.keyboard.press('6');
  await page.locator('.ph-balance').waitFor();
  await button('Zpět na plochu').tap();
  await button('Můj profil').focus();
  await page.evaluate(() => {
    const { home } = testPhone;
    const others = {security:'Ochrana',homes:'Reality',visits:'Návštěvy',fleet:'Garáž',travel:'Rychlé cestování',transit:'MHD',
      delivery:'Přistavení',practice:'Zámky',routes:'Trasy',challenges:'Výzvy',rooms:'Světy',studio:'Studio',
      pets:'Můj pes',clubs:'Kluby',ventures:'Přístav',jobs:'Zakázky',tuning:'Tuning'};
    for (const [id,title] of Object.entries(others)) home.registerApp({ id, title, open() {} });
    const add = () => home.registerApp({ id:'example', title:'NeobvykleDlouháAplikaceBezMezer', open() {}, badge:() => true });
    const old = add();
    old();
    testPhone.remove = add();
    old();
    add()();
  });
  assert.equal(await page.evaluate(() => document.activeElement.dataset.app), 'personal');
  assert.equal((await labels()).length, 25);
  assert.equal(await page.locator('.ph-example.ph-missed').count(), 1);
  await layout();
  await body.evaluate(el => { el.scrollTop = 0; });
  await shot('home');
  const cdp = await page.context().newCDPSession(page);
  const box = await body.boundingBox();
  for (let i = 0; i <= 5; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type:i === 0 ? 'touchStart' : i === 5 ? 'touchEnd' : 'touchMove',
      touchPoints:i === 5 ? [] : [{ x:box.x+100, y:box.y+box.height-25-i*65 }] });
  }
  await page.waitForFunction(() => testPhone.phone.panel.body.scrollTop > 40);
  await cdp.detach();
  await page.setViewportSize({ width:320, height:568 });
  await layout();
  await page.setViewportSize({ width:844, height:390 });
  await layout();
  await button('Můj profil').tap();
  await button('Telefon').waitFor();
  await layout();
  await page.getByLabel('Moje motto').fill('Pardubice <3');
  await page.keyboard.press('Enter');
  assert.match(await page.locator('.pp-cover').textContent(), /Pardubice <3/);
  await page.locator('[data-pin="auto"]').tap();
  assert.equal(await page.locator('.pp-shelf > span').count(), 1);
  assert.ok(await page.locator('[data-pin="volant"]').isDisabled());
  await page.setViewportSize({ width:390, height:844 });
  await body.evaluate(el => { el.scrollTop = 0; });
  await shot('profile');
  await button('Telefon').tap();
  await layout();
  await button('Kosatec').tap();
  await button('Malá Strana').tap();
  await button('Nádražní zvon').tap();
  assert.equal(await page.locator('.atc-pn-sub .pp-saved').textContent(), 'Uloženo');
  assert.equal(await page.locator('.atc-phone').getAttribute('data-theme'), 'iris');
  assert.equal(await page.locator('.atc-phone').getAttribute('data-wall'), 'praha');
  assert.equal(await button('Nádražní zvon').getAttribute('aria-pressed'), 'true');
  await body.evaluate(el => { el.scrollTop = 0; });
  await shot('theme');
  await button('Rádio').click();
  await button('Oblíbená stanice Evropa 2').click();
  await page.locator('[data-station="Evropa 2"]').tap();
  assert.equal(await page.evaluate(() => testPhone.radio.station.name), 'Evropa 2');
  await layout();
  await shot('radio');
  active = false;
  await page.evaluate(async () => { await testPhone.access.refreshPremium(); });
  assert.equal(await button('Oblíbená stanice Evropa 2').getAttribute('aria-pressed'), 'true');
  await button('Telefon').click();
  await button('Laguna').click();
  assert.equal(await page.locator('.atc-phone').getAttribute('data-theme'), 'iris');
  assert.ok(await page.locator('.pp-status').isVisible());
  await button('Zpět na plochu').click();
  assert.equal(await page.locator('.pp-saved, .pp-status').count(), 0);
  assert.match(await page.locator('.atc-phone').evaluate(el => getComputedStyle(el).backgroundImage), /mala-strana/);
  await page.setViewportSize({ width:1024, height:720 });
  await body.evaluate(el => { el.scrollTop = 0; });
  await body.hover();
  await page.mouse.wheel(0, 600);
  await page.waitForFunction(() => testPhone.phone.panel.body.scrollTop > 100);
  await page.evaluate(() => testPhone.remove());
  assert.equal(await page.locator('.ph-example').count(), 0);
  const dialog = page.locator('.atc-phone');
  const panel = await dialog.boundingBox();
  await page.mouse.move(panel.x+70, panel.y+22);
  await page.mouse.down();
  await page.mouse.move(10, 10);
  await page.mouse.up();
  assert.ok(await dialog.isVisible());
  const backdrop = page.locator('.atc-phone-back');
  for (const [type,pointerId] of [['pointerdown',1],['pointerup',2],['click',2],
    ['pointerdown',3],['pointercancel',3],['pointerup',3],['click',3]]) {
    await backdrop.dispatchEvent(type, { pointerId, clientX:10, clientY:10 });
  }
  assert.ok(await dialog.isVisible());
  await page.mouse.click(10, 10);
  assert.ok(await dialog.isHidden());
  await page.evaluate(() => testPhone.phone.show(testPhone.home));
  await page.keyboard.press('Escape');
  assert.ok(await dialog.isHidden());
  await page.evaluate(() => {
    const { home, phone, personal, controller } = testPhone;
    controller.abort();
    personal.dispose();
    phone.show(home);
  });
  assert.equal(await page.locator('.ph-personal').count(), 0);
  assert.equal(await dialog.getAttribute('data-theme'), null);
  await page.evaluate(() => testPhone.phone.close());
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
});
