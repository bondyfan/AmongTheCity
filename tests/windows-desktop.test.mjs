import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isChrome } from '../js/windows-gpu-help.js';
import { SlowFrames, windowsMode } from '../js/windows-desktop.js';
import { shipPublicFile } from '../scripts/lib/publish-data.mjs';

test('Windows desktop browsers get GPU help, mobile and other platforms do not', () => {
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

test('only Chrome gets the Chrome flag, other Windows browsers get system instructions', () => {
  const agent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36';
  const hints = brand => ({userAgent:agent, userAgentData:{brands:[{brand:'Chromium'}, {brand}]}});
  assert.ok(isChrome(hints('Google Chrome')));
  assert.ok(isChrome({userAgent:agent}));
  for (const brand of ['Microsoft Edge','Opera','Brave']) assert.ok(!isChrome(hints(brand)));
  for (const suffix of [' Edg/150', ' OPR/119', ' Vivaldi/7']) assert.ok(!isChrome({userAgent:agent+suffix}));
  assert.ok(!isChrome({userAgent:'Mozilla/5.0 Firefox/140'}));
});

test('existing web launcher sessions retain their marker on navigation and work without storage', () => {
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
test('the website hides Windows downloads but continues to serve login and the update manifest', () => {
  const legacy = 'downloads/AmongTheCity.exe';
  assert.equal(shipPublicFile('downloads/AmongTheCity-Native.exe'),false);
  assert.equal(shipPublicFile(legacy),false);
  assert.ok(shipPublicFile('_redirects'));
  for (const resource of ['windows-release.json','windows-login.html','windows-login.js']) {
    assert.ok(shipPublicFile(resource));
  }
  const receipt = JSON.parse(readFileSync(new URL('../public/windows-release.json',import.meta.url),'utf8'));
  assert.match(receipt.tag,/^native-test-\d{8}-r\d+$/);
  assert.ok(Number.isSafeInteger(receipt.build) && receipt.build > 0);
  assert.ok(receipt.bytes > 1024 && receipt.bytes < 64*1024*1024);
  assert.ok(receipt.dataBytes > receipt.bytes);
  for (const hash of [receipt.sha256,receipt.dataSha256]) assert.match(hash,/^[a-f0-9]{64}$/);
  const rules = readFileSync(new URL('../public/_redirects',import.meta.url),'utf8').trim().split(/\r?\n/);
  assert.ok(rules.includes('/'+legacy+' / 302'));
  assert.ok(rules.every(rule => !/releases\/download|\s\S*\.exe\s/i.test(rule)));
});
