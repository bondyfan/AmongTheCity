// Observe the normal Hrát zdarma film, including the cut to the mason.
// Run under atc-heavy. CAPTURE_DIR enables two small stills and a report.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR: dir, PORTRAIT, REDUCED, HOUR = '6.5' } = process.env;
const viewport = PORTRAIT ? {width:390, height:844} : {width:1280, height:720};
const errors = [], frames = [];
let server, browser, page;

async function observe(name) {
  const frame = await page.evaluate(() => {
    const canvas = document.querySelector('#atc-webgpu');
    if (window.__atc?.graphicsApi !== 'webgpu' || !canvas?.width || !canvas.height ||
        !canvas.getBoundingClientRect().width) throw Error('WebGPU presentation unavailable');
    const {scene, world, player, camera, settings, game} = __atc;
    const shot = document.querySelector('.welcome-film')?.dataset.shot;
    const yard = world.pernerka.root;
    const stage = scene.getObjectByName('welcome-film/pernerka');
    const anchor = stage || scene.getObjectByName('mason-pernerka');
    const {x,y,z} = camera.position;
    return {
      shot, api:__atc.graphicsApi, buffer:[canvas.width,canvas.height], preset:settings.preset,
      yard:yard.name, live:yard.visible && yard.parent === scene,
      station:world.stationPassages.nearby(0,0)?.platformsGroup?.parent === scene,
      lift:yard.getObjectByName('Pernerka / kladkostroje').instanceMatrix.version,
      height:stage && y - world.heightAt(x,z,world.terrain.heightAt(x,z) + 1),
      gaze:camera.getWorldDirection(camera.position.clone()).toArray(),
      eye:camera.position.toArray(), fov:camera.fov, mode:game.mode, player:[player.pos.x,player.pos.z],
      anchor:anchor?.position.toArray(), column:anchor?.userData.column, slab:anchor?.userData.slab,
      empty:stage?.visible && stage.children.length === 0, released:!stage, time:performance.now(),
    };
  });
  assert.equal(frame.preset,'high');
  assert.equal(frame.shot,name);
  assert.ok(frame.live && frame.station && frame.mode === 'play');
  assert.equal(frame.column,1563);
  assert.equal(frame.slab,1542);
  frames.push(frame);
  return frame;
}

try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1', port:5514, hmr:false, watch:null}, logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({viewport, serviceWorkers:'block', isMobile:!!PORTRAIT, hasTouch:!!PORTRAIT,
    reducedMotion:REDUCED ? 'reduce' : 'no-preference'});
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/\[welcome film\].*(pernerka|mason)|WebGPU:/.test(m.text())) errors.push(m.text().slice(0,250));
  });
  await page.route('**/*', route => {
    const req = route.request();
    if (req.url().startsWith(url + 'account/')) return route.fulfill({json:{}});
    return req.url().startsWith(url) && req.method() === 'GET' ? route.continue() : route.abort();
  });
  await page.addInitScript(() => {
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset:'high',graphicsApi:'webgpu',v:2,season:'summer',weather:'clear',volume:0,mouseLook:false}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  const start = page.locator('.atc-welcome:enabled');
  await start.waitFor({timeout:90000});
  // Match the morning light of the reference film without changing the
  // simulation clock, hoists, director or playback speed.
  if (HOUR) await page.evaluate(async hour => {
    const {overrideSky} = await import('/js/worldclock.js');
    overrideSky(hour / 24);
  }, Number(HOUR));
  await start.click();
  await page.locator('.welcome-film[data-shot]').waitFor({timeout:150000});
  assert.ok(await page.evaluate(() => __atc.graphicsApi === 'webgpu' && !!document.querySelector('#atc-webgpu')));
  await page.waitForFunction(() => document.querySelector('.welcome-film')?.dataset.shot === 'pernerka',
    null,{timeout:35000});
  // Sample before the next scene's pre-roll. A screenshot can take longer
  // than the remaining time until a cut, especially on a cold mobile run.
  for (const ms of [0, 1100]) {
    if (ms) await page.waitForFunction(t => performance.now() >= t, frames[0].time + ms);
    const frame = await observe('pernerka');
    assert.ok(frame.empty);
    assert.ok(frame.eye[2] > -162 && frame.eye[2] < -153 && Math.abs(frame.height - 1.66) < .01);
    assert.ok(frame.gaze[2] < 0 && frame.gaze[1] > 0);
    if (dir) await page.screenshot({path:join(dir,'pernerka-' + ms + '.jpg'), quality:92});
  }
  await page.waitForFunction(() => document.querySelector('.welcome-film')?.dataset.shot === 'mason',
    null,{timeout:10000});
  const closer = await observe('mason');
  assert.ok(closer.released && frames[1].lift > frames[0].lift);
  assert.deepEqual(frames[0].anchor, closer.anchor);
  for (const f of frames) assert.deepEqual(f.player, frames[0].player);
  if (REDUCED) assert.deepEqual(frames[0].eye,frames[1].eye);
  else assert.ok(frames[1].eye[2] < frames[0].eye[2]);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => __atc.career.welcome()?.phase === 'explore',null,{timeout:15000});
  const cleared = await page.evaluate(() => __atc.graphicsApi === 'webgpu' && !!document.querySelector('#atc-webgpu') &&
    !__atc.scene.children.some(o => o.name.startsWith('welcome-film/')) && __atc.world.pernerka.root.parent === __atc.scene);
  const report = {viewport,skyHour:HOUR ? Number(HOUR) : null,frames,cleared,errors};
  console.log(JSON.stringify(report));
  if (dir) await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2));
  assert.ok(cleared);
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error({errors,frames});
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
