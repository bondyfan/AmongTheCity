// Isolated media check, not a game run. Use one local WebGPU page via atc-heavy.
import { createServer } from 'vite';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors = [], media = [];
let server, browser, page;
try {
  server = await createServer({
    server: { host:'127.0.0.1', port:5567, hmr:false, watch:null },
    logLevel:'error',
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio'] });
  page = await browser.newPage({ serviceWorkers:'block', viewport:{ width:1280, height:720 } });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const req = route.request(), path = req.url();
    if (path === url) return route.fulfill({ contentType:'text/html',
      body:'<!doctype html><canvas></canvas><button>Start</button>' });
    if (!path.startsWith(url) || req.method() !== 'GET') return route.abort();
    if (/\.(mp4|m4a|mp3)$/.test(path)) media.push(path.slice(path.lastIndexOf('/') + 1));
    return route.continue();
  });
  await page.goto(url);
  const device = await page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference:'high-performance' });
    if (!adapter) throw Error('No WebGPU adapter');
    if (adapter.info.isFallbackAdapter) throw Error('Fallback GPU: ' + adapter.info.vendor);
    const gpu = await adapter.requestDevice();
    const surface = document.querySelector('canvas').getContext('webgpu');
    surface.configure({ device:gpu, format:navigator.gpu.getPreferredCanvasFormat() });
    if (surface.getConfiguration()?.device !== gpu) throw Error('WebGPU device not active');
    const encoder = gpu.createCommandEncoder();
    encoder.beginRenderPass({ colorAttachments:[{ view:surface.getCurrentTexture().createView(),
      clearValue:[.04,.05,.07,1], loadOp:'clear', storeOp:'store' }] }).end();
    gpu.queue.submit([encoder.finish()]);
    await gpu.queue.onSubmittedWorkDone();
    return { api:surface.constructor.name, device:gpu.constructor.name, vendor:adapter.info.vendor,
      architecture:adapter.info.architecture, downlink:navigator.connection?.downlink };
  });
  console.log(device);
  assert.equal(device.api,'GPUCanvasContext');
  assert.equal(device.device,'GPUDevice');
  await page.evaluate(async () => {
    const { initAudio, audioGraph, setVolume } = await import('/js/audio.js');
    const { createMontage } = await import('/js/welcome/film/montage.js');
    const { soundtrack } = await import('/js/welcome/film/sound.js');
    // Compare every cue to the frame actually submitted, including a
    // decoder which first supplies the second or third frame of the reel.
    const request = HTMLVideoElement.prototype.requestVideoFrameCallback;
    if (!request) throw Error('Compositor timestamps required');
    let presented;
    HTMLVideoElement.prototype.requestVideoFrameCallback = function(cb) {
      return request.call(this,(now,frame)=>{
        presented = frame.mediaTime;
        cb(now,frame);
      });
    };
    const start = AudioBufferSourceNode.prototype.start;
    window.clock = [];
    window.music = [];
    AudioBufferSourceNode.prototype.start = function(at, offset, duration) {
      if (Math.abs(this.buffer?.duration - 21.6) < .06) {
        const row = { at, offset, duration, ended:false, presented,
          visible:Number(document.querySelector('.wf-montage video')?.style.opacity)>0 };
        this.addEventListener('ended', () => { row.ended = true; });
        clock.push(row);
      }
      if (this.loop && Math.abs(this.buffer?.duration - 91.2) < .06) {
        const row = { at, offset, ended:false };
        this.addEventListener('ended', () => { row.ended = true; });
        music.push(row);
      }
      return start.apply(this, arguments);
    };
    window.begin = mobile => {
      window.film = createMontage({ mobile });
      film.prepare(0);
    };
    document.querySelector('button').onclick = () => {
      setVolume(.55);
      initAudio();
      window.graph = audioGraph(true);
      window.sound = soundtrack(true);
      begin(false);
    };
  });
  await page.locator('button').click();
  await page.waitForFunction(() => !sound.pending());
  await page.evaluate(() => {
    window.firstPicture = null;
    window.ready = () => {
      if (firstPicture != null) return;
      firstPicture = graph.ctx.currentTime;
      sound.startScore();
    };
  });
  for (const index of [0,1,2]) {
    if (index) await page.evaluate(i => {
      sound.pause();
      sound.syncInsert(i===1?'window':'pursuit',0);
      sound.pause();
      film.prepare(i);
    }, index);
    await page.waitForFunction(i => film.play(i,ready), index, { timeout:8000 });
    const result = await page.evaluate(async i => {
      const video = document.querySelector('.wf-montage video');
      const z = getComputedStyle(video.parentElement).zIndex;
      const width = video.videoWidth;
      const offsets = [];
      let held = false;
      const deadline = performance.now() + 15000;
      const frame = () => new Promise(requestAnimationFrame);
      while (film.update(.016)) {
        if (performance.now() > deadline) throw Error('chapter never finished');
        const current = clock.at(-1);
        if (current && !current.ended) {
          const drift = graph.ctx.currentTime - current.at + current.offset - video.currentTime - [0,7.8,19.2][i];
          offsets.push(Math.abs(drift));
        }
        if (i===0 && !held && video.currentTime > .72) {
          film.pause();
          sound.pause();
          sound.pauseScore();
          const t = video.currentTime;
          await new Promise(resolve => setTimeout(resolve,240));
          if (!video.paused || video.currentTime !== t || !current?.ended || !music.at(-1)?.ended) throw Error('pause');
          sound.resumeScore();
          held = true;
        }
        await frame();
      }
      offsets.sort((a,b) => a-b);
      return { index:i, z, width, held, time:video.currentTime, count:offsets.length,
        p95ms:Math.round(1000*offsets[Math.floor(offsets.length*.95)]),
        maxMs:Math.round(1000*offsets.at(-1)), visible:video.isConnected };
    },index);
    console.log(result);
    assert.ok(!result.visible && result.z==='144' && result.count>5);
    assert.equal(result.width, 2560);
    assert.ok(Math.abs(result.time - [8.7,6.6,2.4][index]) < .2);
    assert.ok(result.p95ms < 100);
    if (!index) assert.ok(result.held);
  }
  await page.waitForFunction(() => clock.length >= 4 && clock.every(row => row.ended), null, { timeout:7000 });
  const playback = await page.evaluate(() => {
    film.dispose();
    if (firstPicture == null || music[0]?.at < firstPicture || clock[0]?.at < firstPicture)
      throw Error('Audio started ahead of the first frame');
    return { clock, music, level:graph.film.gain.value };
  });
  console.log(playback);
  assert.equal(playback.clock.length,4,'three chapters and one intentional resume');
  for (const [i,start,origin] of [[0,0,0],[1,0,0],[2,0,7.8],[3,0,19.2]]) {
    const {offset,presented,visible}=playback.clock[i];
    assert.ok(visible && presented>start,'a visible frame must precede every cue');
    assert.ok(Math.abs(offset-origin-(presented-start)) < .001,'use the displayed frame time');
    if (i!==1) assert.ok(presented-start <= 2/30+.001,'lost more than two opening frames');
  }
  assert.equal(playback.music.length,2,'only the real pause may interrupt the score');
  assert.ok(playback.music[1].offset > .65 && !playback.music[1].ended);
  assert.ok(Math.abs(playback.level-.55)<.001);
  assert.ok(Math.abs(playback.clock.at(-1).offset + playback.clock.at(-1).duration - 21.6)<.002);
  assert.deepEqual([...new Set(media)].sort(),['Strih-1-1440.mp4','Strih-2-1440.mp4','Strih-3-1440.mp4',
    'akce.mp3','hokej.mp3','mesto.mp3','mezi-mesty.mp3','obraz.mp3']);
  await page.evaluate(() => begin(true));
  await page.waitForFunction(() => film.play(0), null, { timeout:8000 });
  await page.waitForFunction(() => film.update(.016) && document.querySelector('.wf-montage video')?.currentTime > .25);
  const skipped = await page.evaluate(() => {
    const video = document.querySelector('.wf-montage video');
    const width = video.videoWidth;
    film.dispose();
    film.dispose();
    return { width, closed:!video.isConnected && video.paused && !video.hasAttribute('src') && !film.update(.04) };
  });
  assert.deepEqual(skipped,{ width:854, closed:true });
  await page.waitForFunction(() => clock.at(-1).ended);

  // Hold real browser requests beyond the cut. Releasing them after disposal
  // must not resurrect the detached player or start a deferred soundtrack.
  const delayed = new Set();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const pattern = /\/montage\/(kratky\/Strih-480\.mp4|obraz\.mp3)$/;
  await page.route(pattern, async route => {
    delayed.add(route.request().url());
    await held;
    await route.continue().catch(() => {});
  });
  try {
    await page.evaluate(() => begin(true));
    await page.waitForTimeout(800);
    assert.equal(delayed.size,2);
    assert.equal(await page.evaluate(() => {
      const missed = !film.play(0);
      film.dispose();
      return missed && !film.update(.05);
    }),true);
  } finally {
    release();
    await page.unroute(pattern);
  }
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => !document.querySelector('.wf-montage') && clock.length===5));

  // Simulate autoplay rejection on a ready decoder after a real user gesture.
  await page.evaluate(() => {
    window.normalPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('blocked','NotAllowedError'));
    begin(true);
  });
  await page.waitForFunction(() => film.play(0), null, { timeout:8000 });
  const rejected = await page.evaluate(() => {
    const closed = !film.update(.01) && !document.querySelector('.wf-montage') && clock.length===5;
    film.dispose();
    return closed;
  });
  assert.ok(rejected);
  assert.ok(await page.evaluate(() => {
    sound.sync(8.35);
    const uninterrupted = music.length===2 && !music[1].ended;
    sound.dispose();
    return uninterrupted;
  }));
  await page.waitForFunction(() => music.every(event=>event.ended));
  // Pages can ignore byte ranges. Exercise all three starts from one
  // complete HTTP 200 response, including the two seeks across live scenes.
  let downloads = 0;
  await page.route('**/kratky/Strih-480.mp4', async route => {
    downloads++;
    const body = await (await fetch(route.request().url())).arrayBuffer();
    await route.fulfill({ status:200, contentType:'video/mp4', body:Buffer.from(body) });
  });
  await page.evaluate(() => {
    HTMLMediaElement.prototype.play = window.normalPlay;
    begin(true);
  });
  for (const [i, start] of [0,8.7,15.3].entries()) {
    await page.waitForFunction(i => film.play(i), i, {timeout:8000});
    const info = await page.evaluate(i => {
      if (i<2) film.prepare(i+1);
      const v = document.querySelector('.wf-montage video');
      return { t:v.currentTime, width:v.videoWidth, end:v.seekable.end(0) };
    },i);
    assert.ok(info.width===854 && Math.abs(info.t-start)<.4 && info.end>17.6);
    await page.waitForFunction(() => !film.update(.016), null, {timeout:14000});
    const effect = await page.evaluate(() => clock.at(-1));
    assert.ok(effect.visible && effect.presented>=start && effect.presented<start+.4);
    console.log('compact',i,info,effect.presented);
  }
  assert.equal(downloads,1);
  await page.evaluate(() => film.dispose());
  // Pause real decoded pictures and resize the same page. Confirm the
  // lettering lives inside the viewport, independently of the cover crop.
  await page.evaluate(async () => {
    await import('/js/welcome/film/film.css');
    const { titles } = await import('/js/welcome/film/overlay.js');
    window.overlay = titles(() => film.dispose(), () => film.pause(), false);
    overlay.show(3, 'arrival');
    const matte = document.querySelector('.welcome-film .wf-matte');
    if (getComputedStyle(matte).display !== 'none') throw Error('Live shot still letterboxed');
  });
  for (const [chapter,offset,label] of [[0,.5,'Praha'],[0,5.3,'Pardubice'],[2,1.3,'Among']]) {
    const mobile = chapter === 2;
    await page.evaluate(({chapter,mobile}) => {
      begin(mobile);
      if (chapter) film.prepare(chapter);
      overlay.insert('montage-' + chapter, true);
    }, {chapter,mobile});
    await page.waitForFunction(i => film.play(i), chapter, {timeout:8000});
    await page.waitForFunction(({offset,label}) => {
      if (!film.update(.016)) throw Error('No visible picture');
      const card = document.querySelector('.wf-montage-title');
      const video = document.querySelector('.wf-montage video');
      if (video.currentTime < offset || card.hidden || card.style.opacity !== '1' ||
          !card.textContent.includes(label)) return false;
      film.pause();
      return true;
    }, {offset:offset + (mobile ? 15.3 : 0),label}, {timeout:9000});
    for (const [width,height] of [[1280,720],[1720,720],[1920,540],[844,390],[390,844]]) {
      await page.setViewportSize({width,height});
      const result = await page.evaluate(() => {
        const video = document.querySelector('.wf-montage video');
        const rect = video.getBoundingClientRect();
        const button = document.querySelector('.welcome-film button').getBoundingClientRect();
        const text = [...document.querySelectorAll('.wf-montage-title > *')];
        return {
          full:rect.left===0 && rect.top===0 && rect.width===innerWidth && rect.height===innerHeight,
          fit:getComputedStyle(video).objectFit,
          title:text.length===2 && text.every(span => {
            const box = span.getBoundingClientRect();
            return box.width>0 && box.left>=0 && box.right<=innerWidth &&
              box.top>=0 && box.bottom<=innerHeight && (box.top>=button.bottom || box.right<=button.left);
          }),
          skip:document.elementFromPoint(button.x+8,button.y+20)?.closest('button')?.ariaLabel,
        };
      });
      assert.deepEqual(result, {full:true, fit:'cover', title:true, skip:'Přeskočit film'},
        label + ' at ' + width + 'x' + height);
    }
    await page.evaluate(() => film.dispose());
  }
  await page.evaluate(() => overlay.dispose());
  assert.deepEqual(errors,[]);
  console.log({ skipped, delayed:delayed.size, rejected, media, errors });
} finally {
  await page?.close().catch(() => {});
  await browser?.close().catch(() => {});
  await server?.close();
}
