// One local page. No account, game session or external services required.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const cacheDir = await mkdtemp(join(tmpdir(), 'atc-landing-'));
const out = process.env.CAPTURE_DIR;

async function checkTouchScroll(page, base) {
  await page.goto(base);
  await page.locator('#uvod button').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
  });
  const position = () => page.evaluate(() => scrollY);
  async function drag(dx, dy) {
    const { width, height } = page.viewportSize();
    const x = Math.round(width * .65), y = Math.round(height * .53);
    await touch('touchStart', x, y);
    for (let i = 1; i <= 8; i++) await touch('touchMove', x + dx * i / 8, y + dy * i / 8);
    // Pause before lifting so the test measures snapping without inertial scrolling.
    await page.waitForTimeout(140);
    const held = await position();
    await touch('touchEnd');
    await page.waitForTimeout(500);
    const end = await position();
    assert.ok(Math.abs(end - held) < 3, `Scrolled back from ${held} to ${end} after release`);
    return end;
  }
  const first = await drag(0, -112);
  assert.ok(first > 60 && first < 135);
  assert.ok(await drag(8, -112) > first + 60);
  const back = await drag(0, 112);
  assert.ok(Math.abs(back - first) < 15);
  assert.equal(await page.locator('#uvod button').first().getAttribute('aria-pressed'), 'true');
  assert.equal(await drag(-152, 0), back);
  await page.locator('#uvod button:nth-child(2)[aria-pressed=true]').waitFor();
  await page.locator('.hero .explore').tap();
  await page.waitForFunction(() => Math.abs(document.querySelector('#svet').getBoundingClientRect().top) < 2);
  const world = await position();
  assert.ok(await drag(0, -104) > world + 50);
  console.log('Mobile: short drags hold their position, reverse scrolling, swipe and chapter link passed.');
}

let server, browser, page;
try {
  if (out) await mkdir(out, { recursive: true });
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error' });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const errors = [], requests = [];
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio'] });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  await page.route('**/*', r => {
    const url = r.request().url();
    const path = new URL(url).pathname;
    requests.push(path);
    if (path === '/health') return r.fulfill({ json: { ready: false }, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (url.startsWith(base + 'account/')) return r.fulfill({ json: {} });
    return url.startsWith(base) ? r.continue() : r.abort();
  });
  const snap = async name => {
    if (out) await page.screenshot({ path: join(out, name + '.jpg'), quality: 92 });
  };
  const scene = async id => {
    await page.locator('#' + id).evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
    await page.locator('#' + id + ' .shot').first().evaluate(img => img.decode());
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  await page.goto(base);
  await page.locator('#uvod button').first().waitFor();
  assert.equal(await page.locator('.shots button').count(), 20);
  await page.evaluate(() => document.fonts.ready);
  await scene('uvod');
  await snap('desktop');
  assert.equal(await page.locator('canvas, video, audio, #atc-menu, #atc-rotate').count(), 0);
  assert(!requests.includes('/assets/landing/hrad.webp'));
  await page.locator('nav [href="#svet"]').click();
  await page.waitForFunction(() => Math.abs(document.querySelector('#svet').getBoundingClientRect().top) < 2);
  await page.locator('#svet button').first().focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForSelector('#svet img.shot[src$="vltava.webp"]');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const sections = ['uvod', 'svet', 'jizda', 'zivot', 'akce', 'parta', 'start'];
  const gallery = new Set();
  const portraits = new Set();
  async function checkPhotos(id, portrait) {
    const buttons = page.locator('#' + id + ' button');
    const photo = page.locator('#' + id + ' .shot:not([aria-hidden])');
    const count = await buttons.count();
    for (let i = Math.max(0, count - 1); i >= 0; i--) {
      if (count) {
        await buttons.nth(i).click();
        await page.waitForFunction(([id, n]) => document.querySelectorAll('#' + id + ' button')[n].getAttribute('aria-pressed') === 'true', [id, i]);
        assert.equal(await page.locator('#' + id + ' button[aria-pressed="true"]').count(), 1);
      }
      const src = await photo.getAttribute('src');
      gallery.add(src);
      if (count) assert.equal(await buttons.nth(i).locator('img').getAttribute('src'), src.replace('.webp', '-mini.webp'));
      assert.ok(await photo.getAttribute('alt'));
      const { current, size } = await photo.evaluate(async img => {
        await img.decode();
        return { current: new URL(img.currentSrc).pathname, size: [img.naturalWidth, img.naturalHeight] };
      });
      if (portrait) {
        assert.equal(current, src.replace('.webp', '-portrait.webp'));
        assert.deepEqual(size, [1200, 1800], current);
        portraits.add(src);
      } else {
        assert.equal(current, src);
        assert.deepEqual(size, [2560, 1440], current);
      }
      if (count && out) await snap((portrait ? 'portrait-' : 'gallery-') + id + '-' + i);
    }
  }
  for (const id of sections) {
    await scene(id);
    await checkPhotos(id, false);
    await snap('wide-' + id);
  }
  assert.equal(gallery.size, 22);
  assert(!requests.some(path => path.endsWith('-portrait.webp')));
  await scene('svet');
  await page.getByRole('button', { name: 'Na vodě' }).click();
  for (const [width, height, file] of [[390, 844, 'vltava-portrait.webp'], [844, 390, 'vltava.webp']]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(file => {
      const current = document.querySelector('#svet .shot:not([aria-hidden])');
      return current.complete && current.currentSrc.endsWith('/' + file);
    }, file);
    assert.equal(await page.locator('#svet [aria-pressed=true]').textContent(), 'Na vodě');
  }
  await page.locator('#svet button').first().click();
  await page.waitForSelector('#svet img.shot[src$="most.webp"]');
  for (const [width, height] of [[320,568], [390,844], [844,390], [768,1024], [1366,768], [1920,820]]) {
    await page.setViewportSize({width,height});
    for (const id of sections) {
      await scene(id);
      if (width === 390) await checkPhotos(id, true);
      const issues = await page.locator('#' + id).evaluate(section => {
        const rect = section.getBoundingClientRect();
        const header = document.querySelector('header').getBoundingClientRect();
        const conflicts = [];
        for (const el of section.querySelectorAll('h1,h2,.kicker,p,button,a,.place')) {
          const box = el.getBoundingClientRect();
          if (box.left < -1 || box.right > innerWidth + 1 || box.bottom > rect.bottom + 1 ||
            box.top < rect.top + header.height - 1) conflicts.push([el.tagName, el.textContent.trim(), box.toJSON()]);
        }
        if (document.body.scrollWidth > innerWidth) conflicts.push('horizontal overflow');
        return conflicts;
      });
      if (issues.length) errors.push({id,width,issues});
      if (width === 390 || width === 844 || id === 'uvod') await snap(width + '-' + id);
    }
  }
  assert.deepEqual(portraits, gallery);
  console.log(`Verified ${gallery.size} scenes and ${portraits.size} alternate portrait captures.`);
  assert.deepEqual(requests.filter(path => /^\/(?:js\/(?!landing\.js)|account\/|data\/|assets\/(?!landing\/)|viewport\.js|health)/.test(path)), []);
  console.log('Gallery: 20 choices, six viewport sizes, no game requests', JSON.stringify(errors));
  assert(!requests.some(path => path.includes('/trailer-') || path.endsWith('.mp4') || path.startsWith('/embed/')));
  const trailers = page.locator('#trailery');
  for (const [width, height, cut] of [[1280,720,'wide'], [390,844,'tall']]) {
    await page.setViewportSize({ width, height });
    await scene('start');
    await page.locator('footer .trailer-link').click();
    assert.equal(await trailers.getAttribute('data-cut'), cut);
    await trailers.locator('button[aria-pressed=false]').click();
    assert.notEqual(await trailers.getAttribute('data-cut'), cut);
    assert.equal(await trailers.locator('iframe, video').count(), 0);
    const box = await trailers.boundingBox();
    assert.ok(box.x >= 0 && box.y >= 0 && box.width <= width && box.height <= height);
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.down();
    await page.mouse.move(2, 2);
    await page.mouse.up();
    assert.ok(await trailers.isVisible());
    if (cut === 'wide') await page.keyboard.press('Escape');
    else await page.mouse.click(2, 2);
    await trailers.waitFor({ state: 'hidden' });
    assert.ok(await page.locator('footer .trailer-link:focus').count());
  }
  assert(!requests.some(path => path.endsWith('.mp4') || path.startsWith('/embed/')));
  await page.setViewportSize({width:1280,height:720});
  for (const cta of ['header .play', '#start .play']) {
    await page.goto(base);
    await page.locator(cta).click();
    await page.waitForURL(base + 'hra');
    await page.locator('#atc-menu .atc-welcome:enabled').waitFor();
    assert.equal(await page.locator('#atc-menu .atc-multi').count(), 1);
    assert.equal(await page.locator('canvas#atc-webgpu, main .scene').count(), 0);
    await page.locator('#enter-overlay').waitFor({state:'hidden'});
    await snap('menu');
  }
  await page.goto(base + '#dubina');
  await page.waitForSelector('.db-card');
  assert.equal(new URL(page.url()).pathname, '/hra');
  await page.goto(base + '?region=cz#vyzva/9b1d2451-c39d-47e7-9e03-3d8434975572');
  await page.locator('#atc-menu .atc-welcome:enabled').waitFor();
  assert.equal(page.url(), base + 'hra?region=cz#vyzva/9b1d2451-c39d-47e7-9e03-3d8434975572');
  assert.deepEqual(errors, []);
  console.log('Both CTAs and legacy race link passed.');
  await page.close();
  page = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await checkTouchScroll(page, base);
} finally {
  await page?.close().catch(() => {});
  await browser?.close();
  await server?.close();
  await rm(cacheDir, {recursive:true, force:true});
}
