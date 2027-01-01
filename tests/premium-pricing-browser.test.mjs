// One temporary Chrome page. Run with ATC_PRICING_BROWSER=1 through atc-heavy.
// TOUCH=1 exercises the game's phone layout, including its landscape guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { ATC_PRICING_BROWSER, ATC_HEAVY_SLOT, CAPTURE_DIR, PLAYWRIGHT_MODULE, TOUCH } = process.env;
const touch = TOUCH === '1';
const sizes = touch ? [[844,390],[667,375],[568,320],[956,440]]
  : [[1280,720],[720,520],[390,844],[320,568],[1440,900]];

test('pricing from menu and from a WebGPU character panel', { skip: ATC_PRICING_BROWSER !== '1' }, async () => {
  assert.ok(ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const { createServer } = await import('vite');
  const { chromium } = await import(PLAYWRIGHT_MODULE || 'playwright-core');
  let server, browser, page;
  const errors = [], actions = [];
  let status = { active: false, checkoutAvailable: false }, profile = {};
  const capture = async name => {
    if (!CAPTURE_DIR) return;
    if (touch) await page.waitForTimeout(200); // Let the browser's tap highlight fade.
    await page.screenshot({path:join(CAPTURE_DIR, name + '.jpg'), quality:91});
  };
  const click = loc => touch ? loc.tap() : loc.click();
  const focused = loc => loc.evaluate(el => document.activeElement === el);
  try {
    if (CAPTURE_DIR) await mkdir(CAPTURE_DIR, {recursive:true});
    server = await createServer({server:{host:'127.0.0.1', port:5524, hmr:false, watch:null},logLevel:'error'});
    await server.listen();
    const url = server.resolvedUrls.local[0];
    browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
    page = await browser.newPage({ serviceWorkers:'block', hasTouch:touch, isMobile:touch, locale:'cs-CZ',
      viewport:{width:sizes[0][0],height:sizes[0][1]} });
    page.setDefaultTimeout(12000);
    page.on('pageerror', err => { errors.push(err.message); console.error(err.message); });
    await page.route('**/*', route => {
      const req = route.request(), address = req.url();
      if (address.endsWith('/health'))
        return route.fulfill({ json:{ ready:true, players:2 }, headers:{ 'Access-Control-Allow-Origin':'*' } });
      if (address === url + 'account/profile') return route.fulfill({ json:profile });
      if (address === url + 'account/premium/status')
        return route.fulfill({ json:{ uid:'pricing-test', mode:'test', ...status } });
      if (address.startsWith(url + 'account/premium/')) {
        actions.push([new URL(address).pathname, req.postDataJSON().plan]);
        return route.fulfill({ status:503, json:{} });
      }
      return address.startsWith(url) && req.method() === 'GET' ? route.continue() : route.abort();
    });
    await page.goto(url + 'hra', {waitUntil:'domcontentloaded', timeout:65000});
    const play = page.locator('.atc-welcome:enabled');
    const entry = page.locator('.atc-premium-entry');
    const dialog = page.locator('dialog.atc-premium');
    const back = dialog.locator('.premium-back');
    const picker = dialog.locator('select');
    const closed = () => dialog.waitFor({state:'detached'});
    await play.waitFor({timeout:45000});
    // The menu itself is DOM and video, before the game renderer boots.
    assert.equal(await page.evaluate(async () => !window.__atc && !!navigator.gpu &&
      (await import('/js/settings.js')).getSettings().graphicsApi === 'webgpu'), true);
    assert.equal(await play.getAttribute('aria-label'), 'Hrát zdarma');
    assert.equal(await page.locator('.atc-menu-card button').count(), 2);
    assert.equal(await page.locator('.atc-multi').getAttribute('aria-label'), 'Multiplayer');
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
      .some(r => r.name.includes('/pricing/open.js'))), false);
    await page.locator('#enter-overlay').waitFor({state:'hidden'});
    const store = () => page.evaluate(() => JSON.stringify([localStorage,sessionStorage]));
    const before = await store();

    for (const [width,height] of sizes) {
      const size = width + 'x' + height;
      await page.setViewportSize({width,height});
      await page.evaluate(() => { document.querySelector('#atc-menu').scrollTop = 0; });
      const visibleModes = await page.evaluate(() => {
        const [play, multi, premium] = ['.atc-welcome','.atc-multi','.atc-premium-entry'].map(s =>
          document.querySelector(s).getBoundingClientRect());
        return play.top >= 0 && play.bottom <= multi.top && multi.bottom <= innerHeight &&
          multi.bottom <= premium.top && premium.right <= innerWidth && premium.height >= 44;
      });
      assert.ok(visibleModes, size + ' modes');
      await capture('menu-' + size);
      await click(entry);
      await dialog.waitFor();
      await capture('pricing-' + size);
      assert.equal(await page.getByRole('dialog',{name:/Among The City Premium/}).count(),1);
      assert.ok(await focused(back));
      const failures = await dialog.evaluate(root => {
        const issues = [];
        const select = root.querySelector('select');
        const detail = root.querySelector('.premium-detail');
        const list = root.querySelector('.premium-list');
        const card = root.querySelector('.premium-card');
        for (let i=0; i<select.options.length; i++) {
          const current = root.querySelector('.premium-benefit[aria-pressed=true]:not([hidden])');
          const box = current.getBoundingClientRect();
          const frame = list.getBoundingClientRect();
          if (select.selectedIndex !== i || select.value !== root.querySelector('h3').textContent ||
              !current.innerText.startsWith(select.value) ||
              box.top < frame.top - 1 || box.bottom > frame.bottom + 1 ||
              detail.scrollHeight > detail.clientHeight + 1 || card.scrollHeight > card.clientHeight + 1 ||
              [card, list, detail, current].some(node => node.scrollWidth > node.clientWidth + 1))
            issues.push([select.value, box.top - frame.top, frame.bottom - box.bottom,
              detail.scrollHeight - detail.clientHeight, card.scrollHeight - card.clientHeight]);
          root.querySelector('.premium-next').click();
        }
        return issues;
      });
      assert.deepEqual(failures, [], size + ' full carousel and overflow');
      assert.equal(await picker.locator('option').count(),25);
      assert.equal(await picker.locator('optgroup').count(),5);
      assert.equal(await dialog.getByRole('region', {name:'Výhody Premium'}).count(), 1);
      assert.equal(await picker.inputValue(), 'Svět pro jednoho');
      assert.match(await dialog.locator('.premium-preview p').innerText(), /sólové hře.*počasí.*roční období.*hustotu provozu.*vypnout policii/);
      assert.equal(await dialog.locator('.premium-status').textContent(), '');
      assert.match(await dialog.locator('.premium-prices').innerText(), /99 Kč měsíčně/);
      assert.doesNotMatch(await dialog.innerText(), /899|ročně|roční předplatné|299 Kč|připravujeme/iu);
      assert.equal(await dialog.locator('.premium-copy button:visible').count(),1);
      assert.ok(await dialog.evaluate(el => {
        const body = el.querySelector('.premium-body');
        return body.scrollWidth <= body.clientWidth && !body.scrollTop &&
          [...el.querySelectorAll('button:not([hidden]), h2, h3, p, .premium-navigation')].every(node =>
            node.scrollWidth <= node.clientWidth + 1);
      }), size + ' overflow');
      console.log(size, await dialog.locator('.premium-body').evaluate(el =>
        ({ scroll:el.scrollHeight - el.clientHeight, width:el.clientWidth })));
      await page.keyboard.press('Shift+Tab');
      assert.ok(await focused(dialog.locator('.premium-prices button')));
      await page.keyboard.press('Tab');
      assert.ok(await focused(back));
      await click(dialog.locator('.premium-next'));
      assert.equal(await picker.inputValue(), 'Rychlá cesta');
      await click(dialog.locator('.premium-topic').filter({ hasText:'Domov' }));
      assert.match(await dialog.locator('.premium-preview p').innerText(), /Stavařově je v ceně/);
      await click(dialog.locator('[data-feature=pets]'));
      assert.equal(await picker.inputValue(), 'Vlastní pes');
      await picker.selectOption({label:'Vlastní závody'});
      assert.equal(await picker.inputValue(), 'Vlastní závody');
      await click(dialog.locator('.premium-prev'));
      assert.equal(await picker.inputValue(), 'Soukromý svět');
      await capture('rooms-' + size);
      await click(dialog.locator('[data-feature=feedback]'));
      assert.equal(await picker.inputValue(), 'Návrhy do hry');
      assert.match(await dialog.locator('.premium-preview p').innerText(), /Hlasovat můžeš i zdarma.*přednost/);
      if (touch && CAPTURE_DIR) await page.waitForTimeout(300);
      await capture('feedback-' + size);
      await dialog.locator('.premium-topic[aria-pressed=true]').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await picker.inputValue(), 'Svět pro jednoho');
      await dialog.locator('[data-feature=world]').focus();
      await page.keyboard.press('ArrowUp');
      assert.equal(await picker.inputValue(), 'Kavárna a loď');
      await click(dialog.locator('.premium-next'));
      assert.equal(await picker.inputValue(), 'Až deset aut');
      await capture('fleet-' + size);
      await click(dialog.locator('[data-feature=tools]'));
      assert.equal(await picker.inputValue(), 'Výbava do dílny');
      await page.keyboard.press('Escape');
      await closed();
      assert.ok(await focused(entry));
      await page.keyboard.press('Space');
      await dialog.waitFor();
      await click(back);
      await closed();
      assert.ok(await focused(entry));
    }

    await page.keyboard.press('Enter');
    await dialog.waitFor();
    const inside = await dialog.locator('h3').first().boundingBox();
    await page.mouse.move(inside.x + 5, inside.y + 5);
    await page.mouse.down();
    await page.mouse.move(2, 2, {steps:4});
    await page.mouse.up();
    assert.ok(await dialog.isVisible(), 'drag out');
    await page.mouse.down();
    await page.mouse.move(inside.x + 5, inside.y + 5, {steps:4});
    await page.mouse.up();
    assert.ok(await dialog.isVisible(), 'drag in');
    for (const [cancel,id] of [[true,1],[false,2]]) {
      const event = { pointerId:1, button:0, clientX:2, clientY:2, bubbles:true };
      await dialog.dispatchEvent('pointerdown', event);
      if (cancel) await dialog.dispatchEvent('pointercancel', event);
      await dialog.dispatchEvent('pointerup', {...event,pointerId:id});
      await dialog.dispatchEvent('click', event);
      assert.ok(await dialog.isVisible());
    }
    if (touch) await page.touchscreen.tap(2,2);
    else await page.mouse.click(2,2);
    await closed();
    assert.equal(await store(),before);
    assert.deepEqual(actions,[]);
    await page.evaluate(async () => {
      const {openPricing} = await import('/js/premium/pricing/open.js');
      for (let i=0; i<20; i++) {
        const done = openPricing({source:'menu'});
        const root = document.querySelector('dialog.atc-premium[open]');
        if (!root || !document.body.dataset.panelOpen) throw Error('Missing modal state');
        root.querySelector('.premium-back').click();
        await done;
        if (document.body.dataset.panelOpen || document.querySelector('.atc-premium,.atc-premium-css'))
          throw Error('Dialog did not detach');
      }
    });
    assert.equal(await store(),before);

    await click(page.locator('#atc-gear'));
    await click(page.locator('button[data-tab=world]'));
    const locked = page.locator('#atc-set .sw-locked');
    for (const escape of [true, false]) {
      await click(locked);
      await dialog.waitFor();
      assert.equal(await dialog.locator('h3').innerText(), 'Svět pro jednoho');
      assert.equal(await back.innerText(), 'Zpět do nastavení');
      await capture('settings-world-' + (touch ? 'touch' : 'pc'));
      await click(dialog.locator('.premium-next'));
      if (escape) await page.keyboard.press('Escape');
      else await click(back);
      await closed();
      assert.ok(await focused(locked));
      assert.equal(await page.locator('#atc-set.atc-open .atc-set-page.on[data-tab=world]').count(),1);
      assert.equal(await page.evaluate(() => document.body.dataset.panelOpen),'1');
    }
    await page.keyboard.press('Escape');
    await page.locator('#atc-set.atc-open').waitFor({state:'hidden'});

    // Account API uses a local fixture. No external URL can be opened.
    await click(entry);
    await dialog.waitFor();
    assert.doesNotMatch(await dialog.innerText(), /připravujeme/iu);
    await click(dialog.getByRole('button',{name:'Zaplatit'}));
    assert.match(await dialog.locator('.premium-status').textContent(), /Platby připravujeme/);
    await capture('pay-' + (touch ? 'touch' : 'pc'));
    await click(back);
    await closed();
    await click(entry);
    await dialog.waitFor();
    assert.doesNotMatch(await dialog.innerText(), /připravujeme/iu);
    const refresh = () => page.evaluate(async () =>
      (await import('/js/premium/access.js')).bindPremiumAccount('pricing-test', true));
    status = {active:false, checkoutAvailable:true};
    await refresh();
    for (const state of [status, {active:false, portalAvailable:true}]) {
      status = state;
      await refresh();
      await click(dialog.getByRole('button',{name:'Zaplatit'}));
      assert.match(await dialog.locator('.premium-status').textContent(), /Platby připravujeme/);
      assert.deepEqual(actions, []);
    }
    status = {active:true, plan:'monthly', expiresAt:Date.now()+60000, serverTime:Date.now()};
    await refresh();
    assert.match(await dialog.locator('.premium-status').textContent(), /Premium je aktivní/);
    assert.doesNotMatch(await dialog.innerText(), /připravujeme|není dostupný/iu);
    assert.equal(await dialog.locator('.premium-prices button:visible').count(),0);
    await page.evaluate(async () => (await import('/js/premium/access.js')).bindPremiumAccount(null,false));
    assert.equal(await dialog.locator('.premium-copy button:visible').count(),1);
    assert.equal(await dialog.locator('.premium-status').textContent(), '');
    profile = { uid:'p'+'1'.repeat(32), devModeMs:60000 };
    await page.evaluate(async () => {
      const {fetchAccount} = await import('/js/account-profile.js');
      const {bindProfilePremium} = await import('/js/premium/access.js');
      await bindProfilePremium((await fetchAccount('profile')).data);
    });
    assert.equal(await dialog.locator('.premium-prices').isVisible(), false);
    assert.match(await dialog.locator('.premium-status').textContent(), /administrátor zdarma/);
    await capture('admin-' + (touch ? 'touch' : 'pc'));
    await page.evaluate(async uid => (await import('/js/premium/access.js')).setAdminPremium(uid,false), profile.uid);
    assert.equal(await dialog.locator('.premium-status').textContent(), '');
    assert.equal(await dialog.locator('.premium-prices button:visible').count(),1);
    profile = {};
    await page.evaluate(async () => (await import('/js/premium/access.js')).bindPremiumAccount(null,false));
    await click(back);
    await closed();
    assert.deepEqual(actions, []);
    await page.evaluate(async () => {
      const {openPricing} = await import('/js/premium/pricing/open.js');
      const c = new AbortController();
      const p = openPricing({ feature:'tuning', source:'plate', signal:c.signal });
      if (document.querySelector('.premium-detail h3')?.textContent !== 'Vlastní SPZ') throw Error('Wrong feature');
      const duplicate = openPricing();
      if (document.querySelectorAll('dialog.atc-premium').length !== 1) throw Error('Duplicate');
      c.abort();
      await Promise.all([p, duplicate]);
      if (document.body.dataset.panelOpen || document.querySelector('.atc-premium,.atc-premium-css'))
        throw Error('Stale dialog');
    });

    // Repaint the same menu with a resumable save, then verify the active
    // renderer before testing the real offer over the original picker.
    await page.evaluate(async () => {
      localStorage.setItem('atc-save-free', JSON.stringify({v:3,money:77777,played:130,savedAt:10,pos:{x:-95668,z:-6192,h:1}}));
      await (await import('/js/account.js')).restoreAccount();
    });
    await page.getByRole('button',{name:'Pokračovat', exact:true}).waitFor();
    await click(play);
    const canvas = page.locator('.fp-stage canvas[data-api=webgpu]');
    await canvas.waitFor({timeout:100000});
    const gpu = await canvas.evaluate(el => {
      const device = el.getContext('webgpu')?.getConfiguration()?.device;
      return { api:el.dataset.api, active:device instanceof GPUDevice, vendor:device?.adapterInfo?.vendor,
        fallback:device?.adapterInfo?.isFallbackAdapter };
    });
    console.log(gpu);
    assert.ok(gpu.api === 'webgpu' && gpu.active && gpu.vendor && gpu.fallback === false);
    const draft = page.locator('.fp-name input');
    await draft.fill('Tereza');
    const focus = page.locator('.fp-view');
    await focus.focus();
    await page.evaluate(async () => {
      const { offerPremium } = await import('/js/premium/offers.js');
      void offerPremium('creator', {source:'creator/free',anchor:document.activeElement});
    });
    await click(page.getByRole('button',{name:'Cena a výhody'}));
    await dialog.waitFor();
    assert.equal(await picker.inputValue(), 'Vlastní postava');
    await capture('creator-webgpu-' + (touch ? 'touch' : 'pc'));
    assert.equal(await dialog.locator('.premium-copy button:visible').count(),1);
    await page.keyboard.press('Escape');
    await closed();
    await page.waitForFunction(() => document.activeElement?.classList.contains('fp-view'));
    assert.equal(await page.locator('.fp.atc-open').count(),1);
    assert.equal(await draft.inputValue(),'Tereza');
    assert.equal(await page.evaluate(() => document.body.dataset.panelOpen),'1');
    await page.keyboard.press('Escape');
    await page.locator('.fp.atc-open').waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
  } finally {
    try { await browser?.close(); } finally { await server?.close(); }
  }
});
