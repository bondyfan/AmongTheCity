import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const asset = path => readFile(new URL('../public/' + path, import.meta.url));

test('home screen launcher opens the game in fullscreen or standalone, with phone and maskable icons', async () => {
  const page = await readFile(new URL('../hra.html', import.meta.url), 'utf8');
  assert.match(page, /rel="manifest" href="\/manifest.webmanifest"/);
  assert.match(page, /apple-mobile-web-app-capable" content="yes"/);
  assert.match(page, /user-scalable=no, viewport-fit=cover/);
  assert.match(page, /src="\/viewport.js"/);
  const manifest = JSON.parse(await asset('manifest.webmanifest'));
  assert.equal(manifest.start_url, '/hra');
  assert.equal(manifest.display, 'fullscreen');
  assert.ok(manifest.display_override.includes('standalone'));
  assert.ok(manifest.icons.some(i => i.purpose === 'maskable'));
  const apple = page.match(/rel="apple-touch-icon" sizes="([^"]+)" href="([^"]+)"/);
  for (const { src, sizes } of [...manifest.icons, { src: apple[2], sizes: apple[1] }]) {
    const png = await asset(src.slice(1));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes);
  }
});

test('pinch, double click and page zoom shortcuts are blocked without capturing normal UI scroll or radio keys', async () => {
  const window = new EventTarget();
  runInNewContext(String(await asset('viewport.js')), { window });
  function prevented(type, init = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), init);
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }
  for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) assert.ok(prevented(type));
  assert.ok(prevented('touchmove', { touches: [{}, {}] }));
  assert.ok(!prevented('touchmove', { touches: [{}], scale: 1 }));
  assert.ok(!prevented('pointermove'));
  assert.ok(!prevented('wheel'));
  for (const modifier of ['ctrlKey', 'metaKey']) {
    assert.ok(prevented('wheel', { [modifier]: true }));
    for (const key of ['+', '-', '=', '0']) {
      assert.ok(prevented('keydown', { [modifier]: true, key }));
      assert.ok(!prevented('keydown', { key }));
    }
    assert.ok(!prevented('keydown', { [modifier]: true, key: 'c' }));
  }
});

test('network loss offers a retry for the game without intercepting streams, data or release checks', async () => {
  const origin = 'https://example.test';
  let handler;
  const self = { location: { origin }, addEventListener(type, cb) { if (type === 'fetch') handler = cb; } };
  runInNewContext(String(await asset('sw.js')), {
    self, URL, Response, fetch: async () => { throw Error('offline'); },
  });
  const request = (path, mode = 'navigate') => {
    let response;
    handler({
      request: { url: new URL(path, origin).href, mode, method: 'GET' },
      respondWith(r) { response = r; },
    });
    return response;
  };
  assert.match(await (await request('/?from=home')).text(), /Zkusit znovu/);
  assert.match(await (await request('/hra?region=mahe')).text(), /Zkusit znovu/);
  assert.equal(request('/', 'cors'), undefined);
  assert.equal(request('/atc-release.json'), undefined);
  assert.equal(request('https://radio.example.test/'), undefined);
});
