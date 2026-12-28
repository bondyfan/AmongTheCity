import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { downloadURL, SlowFrames, windowsMode } from '../js/windows-desktop.js';
import { shipPublicFile } from '../scripts/lib/publish-data.mjs';

test('Windows desktop browsers get the offer, mobile and other platforms do not', () => {
  const host = { navigator: { platform:'Win32' } };
  assert.equal(windowsMode(host, false), 'browser');
  assert.equal(windowsMode(host, true), null);
  host.navigator = {userAgentData:{platform:'Windows', mobile:false}};
  assert.equal(windowsMode(host, false), 'browser');
  host.navigator.userAgentData.mobile = true;
  assert.equal(windowsMode(host, false), null);
  for (const platform of ['MacIntel', 'iPad', 'Linux x86_64', 'Android']) {
    assert.equal(windowsMode({navigator:{platform}}, false), null);
  }
  assert.equal(windowsMode({navigator:{userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}}, false), 'browser');
});

test('app launch suppresses repeated downloads on navigation and works without storage', () => {
  const h = {navigator:{platform:'Win32'}, location:{search:'?desktop=windows'}};
  assert.equal(windowsMode(h, false), 'desktop');
  const storage = new Map();
  h.sessionStorage = { getItem:k=>storage.get(k), setItem:(k,v)=>storage.set(k,v) };
  assert.equal(windowsMode(h, false), 'desktop');
  h.location.search = '?region=mahe';
  assert.equal(windowsMode(h, false), 'desktop');
});

function feed(rate, seconds, meter = new SlowFrames(), start = 0) {
  const samples = [];
  for (let i=0; i<=seconds*rate; i++) {
    const sample = meter.sample(start + i*1000/rate);
    if (sample) samples.push(sample);
  }
  return samples;
}
test('six continuous slow seconds include 10 FPS and exclude exactly 25 FPS', () => {
  for (const fps of [2, 10, 23, 24, 25, 30, 60]) {
    const samples = feed(fps, 6);
    assert.equal(samples.length, 6);
    assert.ok(samples.slice(0,5).every(s => !s.low));
    assert.deepEqual(samples.at(-1), {fps, low:fps < 25});
  }
});
test('inactive play, a long gap, backwards times or a fast second reset pressure', () => {
  for (const reset of [null, NaN, 11000, 50, 'fast']) {
    const meter = new SlowFrames();
    feed(10, 5, meter);
    if (reset === 'fast') {
      for (let i=1;i<=60;i++) meter.sample(5000+i*1000/60);
    } else meter.sample(reset);
    const start = reset === 'fast' ? 6000 : Number.isFinite(reset) ? reset : 5000;
    for (let i=1; i<=50; i++) assert.ok(!meter.sample(start+i*100)?.low);
  }
});
test('public download is a Windows x64 GUI executable with the expected origin and switch', () => {
  const path = downloadURL.slice(1);
  assert.ok(shipPublicFile(path));
  const pe = readFileSync(new URL('../public/'+path, import.meta.url));
  assert.equal(pe.toString('ascii', 0, 2), 'MZ');
  const header = pe.readUInt32LE(60);
  assert.equal(pe.readUInt32LE(header), 0x4550);
  assert.equal(pe.readUInt16LE(header+4), 0x8664);
  assert.equal(pe.readUInt16LE(header+24+68), 2);
  assert.ok(pe.includes('--force-high-performance-gpu'));
  assert.ok(pe.includes('--app=https://amongthecity.pages.dev/?desktop=windows'));
  assert.ok(pe.includes('--user-data-dir='));
  assert.ok(!pe.includes('--no-sandbox'));
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  assert.ok(headers.includes(downloadURL));
  assert.match(headers,/Content-Disposition: attachment; filename="AmongTheCity.exe"/);
});
