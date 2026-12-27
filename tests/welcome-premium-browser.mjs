// Run via atc-heavy, once normally and separately with TOUCH=1. One local game page.
// Optional PLAYWRIGHT_MODULE points to playwright-core/index.mjs outside this repo.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR, TOUCH } = process.env;
const touch = TOUCH === '1';
const sizes = touch ? [[390,844],[320,568],[375,667],[844,390],[667,375],[568,320]]
  : [[1440,900],[1280,720],[720,520],[560,800]];
const errors = [];
let browser, page, server;

async function capture(name) {
  if (!CAPTURE_DIR) return;
  await page.screenshot({path:join(CAPTURE_DIR, name + '.png')});
}

// Animation frame cadence in the menu only, never a gameplay benchmark.
async function cadence() {
  return page.evaluate(() => new Promise(resolve => {
    let first, frames = 0;
    function sample(now) {
      first ??= now;
      if (now - first >= 1400) return resolve(+(frames * 1000 / (now - first)).toFixed(1));
      frames++;
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  }));
}

async function checkGestures(root) {
  const inside = await root.locator('h3').boundingBox();
  const mouse = page.mouse;
  await mouse.move(inside.x + 6, inside.y + 5);
  await mouse.down();
  await mouse.move(2, 2, {steps: 6});
  await mouse.up();
  assert.ok(await root.isVisible(), 'Drag out');
  await mouse.down();
  await mouse.move(inside.x + 6, inside.y + 5);
  await mouse.up();
  assert.ok(await root.isVisible(), 'Drag in');
  for (const [cancel, id] of [[true,1],[false,2]]) {
    const pointer = {pointerId:1,clientX:2,clientY:2,bubbles:true};
    await root.dispatchEvent('pointerdown', pointer);
    if (cancel) await root.dispatchEvent('pointercancel', pointer);
    await root.dispatchEvent('pointerup', {...pointer,pointerId:id});
    await root.dispatchEvent('click', pointer);
    assert.ok(await root.isVisible(), 'Cancelled or mismatched pointer');
  }
  if (touch) await page.touchscreen.tap(2, 2);
  else await mouse.click(2, 2);
  assert.ok(await root.isHidden(), 'Outside click');
}

try {
  if (CAPTURE_DIR) await mkdir(CAPTURE_DIR, {recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:5374,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true});
  page = await browser.newPage({serviceWorkers:'block',hasTouch:touch,isMobile:touch,locale:'cs-CZ',
    viewport:{width:sizes[0][0],height:sizes[0][1]}});
  page.on('pageerror', err => { errors.push(err.message); console.error(err.message); });
  await page.route('**/*', route => {
    const request = route.request(), address = request.url();
    if (address === url + 'account/profile') return route.fulfill({json:{}});
    if (address.endsWith('/health')) return route.fulfill({json:{ready:true,players:0},
      headers:{'Access-Control-Allow-Origin':'*'}});
    if (address.startsWith(url) && request.method() === 'GET' && !address.includes('/account/')) {
      return route.continue();
    }
    errors.push('Unexpected request: ' + new URL(address).pathname);
    return route.abort();
  });
  await page.goto(url + '?devmode&people=off', {waitUntil:'domcontentloaded',timeout:85000});
  const entry = page.locator('.atc-app-actions .atc-premium-entry');
  const root = page.locator('.atc-premium');
  const back = root.locator('.premium-back'), close = root.locator('.atc-pn-close');
  const focused = loc => loc.evaluate(node => document.activeElement === node);
  const storage = () => page.evaluate(() => JSON.stringify([localStorage,sessionStorage]));
  await entry.waitFor({timeout:20000});
  await page.locator('.atc-welcome:enabled').waitFor();
  await page.waitForTimeout(3000); // settle the title and menu's opening animation
  const before = await storage();
  const fps = {};
  if (CAPTURE_DIR) {
    await entry.evaluate(node => { node.style.display = 'none'; });
    await capture(touch ? 'mobile-before' : 'desktop-before');
    if (!touch) fps.hidden = await cadence();
    await entry.evaluate(node => { node.style.removeProperty('display'); });
  }
  for (const [width,height] of sizes) {
    const size = width + 'x' + height;
    await page.setViewportSize({width,height});
    await page.evaluate(() => { document.querySelector('#atc-menu').scrollTop = 0; });
    await page.waitForTimeout(200);
    await capture('menu-' + size);
    assert.ok(await entry.evaluate(node => node.scrollWidth <= node.clientWidth));
    if (!touch && height === 520) {
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0,400);
      await page.waitForTimeout(300);
      assert.ok(await entry.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight), 'Wheel reaches Premium');
    }
    if (!touch && width === sizes[0][0] && CAPTURE_DIR) fps.menu = await cadence();
    if (touch) await entry.tap();
    else await entry.click();
    await root.waitFor();
    await page.waitForTimeout(240);
    await capture('premium-' + size);
    if (!touch && width === sizes[0][0] && CAPTURE_DIR) fps.open = await cadence();
    assert.ok(await focused(close));
    assert.equal(await root.getByRole('dialog',{name:/Among The City Premium/i}).count(),1);
    assert.match(await root.textContent(), /299 Kč jednorázově Připravujeme/);
    assert.equal(await root.locator('a, input, form, iframe, select, textarea').count(),0);
    assert.equal(await root.locator('button').count(),2);
    assert.equal(await root.locator('li').count(),5);
    const info = await root.locator('.atc-pn-body').evaluate(node => ({
      overflowX:node.scrollWidth - node.clientWidth, overflowY:node.scrollHeight - node.clientHeight,
      overflowText:[...node.querySelectorAll('h2,li,p,button')].some(item => item.scrollWidth > item.clientWidth),
      scrollTop:node.scrollTop,
    }));
    console.log(size, info);
    assert.equal(info.overflowX,0);
    assert.equal(info.overflowY,0);
    assert.equal(info.overflowText,false);
    assert.equal(info.scrollTop,0);
    await page.keyboard.press('Tab');
    assert.ok(await focused(back));
    assert.ok(await back.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
    await page.keyboard.press('Shift+Tab');
    assert.ok(await focused(close));
    await page.keyboard.press('Escape');
    assert.ok(await focused(entry));
    assert.ok(await root.isHidden());
    await page.keyboard.press('Enter');
    assert.ok(await focused(close));
    await checkGestures(root);
    assert.ok(await focused(entry));
    await page.keyboard.press('Space');
    assert.ok(await focused(close));
    assert.equal(await page.evaluate(() => getSelection().toString()),'');
    if (touch) await back.tap();
    else await back.click();
    assert.ok(await root.isHidden());
    assert.ok(await focused(entry));
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    assert.ok(await root.isHidden());
    assert.ok(await focused(entry));
  }
  assert.ok(await entry.evaluate(node => {
    const panel = document.querySelector('.atc-premium');
    for (let i=0; i<20; i++) {
      node.click();
      if (!panel.classList.contains('atc-open') || !document.body.dataset.panelOpen) return false;
      panel.querySelector('.atc-pn-close').click();
    }
    return document.querySelectorAll('.atc-premium').length === 1 &&
      document.querySelectorAll('.atc-premium-css').length === 1 && !document.body.dataset.panelOpen &&
      !node.closest('[inert]') && document.activeElement === node;
  }));
  assert.equal(await storage(),before);
  assert.deepEqual(errors,[]);
  // The first click now opens the character picker. Dismissing it restores the same menu.
  await page.locator('.atc-welcome').click();
  await page.getByRole('dialog',{name:'Tvoje postava'}).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#atc-menu:not([inert])').waitFor();
  assert.ok(await focused(page.locator('.atc-welcome')));
  assert.equal(await entry.count(),1);
  console.log('PASS', touch ? 'touch' : 'desktop', 'menu, focus, gestures, 20 reopens, storage, return', fps);
} catch (err) {
  if (page) await capture(touch ? 'touch-error' : 'desktop-error').catch(() => {});
  throw err;
} finally {
  try { await browser?.close(); } finally { await server?.close(); }
}
