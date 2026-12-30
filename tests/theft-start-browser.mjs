// Set PLAYWRIGHT_MODULE to the path to playwright-core/index.mjs. Run with
// atc-heavy -- node --max-old-space-size=4096 tests/theft-start-browser.mjs [output]
// Single page, no city boot, accounts, remote assets, hardware timing or build.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createMechanism, press, tick } from '../js/theft/start/mechanism.js';
import { turn, shortest } from '../js/theft/start/tiles.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const out = process.argv[2];
if (out) mkdirSync(out, {recursive:true});

const fixture = `<!doctype html><html lang="cs"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/touch.css">
<link rel="stylesheet" href="/css/mobile-screen.css"><script src="/public/viewport.js"></script>
<body><canvas width="16" height="16" style="width:100%;height:100%"></canvas>
<dialog id="atc-rotate"><div>Otoč telefon</div></dialog>
<script type="module">
import { openStartGame } from '/js/theft/start/index.js';
import { initMobileScreen,carPuzzleOrientation } from '/js/mobile-screen.js';
import { initAudio,setVolume,audioGraph } from '/js/audio.js';
import { anyPanelOpen } from '/js/panel.js';
initMobileScreen();
const pending = new Set(), raf = requestAnimationFrame, caf = cancelAnimationFrame;
window.requestAnimationFrame = callback => {
  const id = raf(t=>{ pending.delete(id); callback(t); });
  pending.add(id);
  return id;
};
window.cancelAnimationFrame = id=>{ pending.delete(id); caf(id); };
window.launch = (tier, broken = false) => {
  carPuzzleOrientation(true);
  setVolume(0);
  window.results = [];
  window.mistakes = [];
  window.handle = openStartGame({
    tier, seed:5306, skill:.25, tool:tier<3?'hands':tier===3?'starter':'decoder',
    carName:'Praga S 450 Grand Touring Sport',
    onMistake({severity}) { mistakes.push(severity); return !broken; },
    onFinish(result) {
      results.push({result,clean: !pending.size && !anyPanelOpen() && !document.body.dataset.panelOpen && !document.querySelector('.atc-start')});
      carPuzzleOrientation(false);
    }
  });
};
window.muted = () => audioGraph()?.dry.gain.value === 0;
window.addEventListener('pointerdown',initAudio,{once:true,capture:true});
</script>`;

const server = createServer((req,res) => {
  const name = req.url.slice(1);
  if (!name) return res.writeHead(200,{'Content-Type':'text/html'}).end(fixture);
  if (/^(js|css|public)\/[A-Za-z0-9_/-]+\.(js|css)$/.test(name)) {
    const mime = name.endsWith('.css') ? 'text/css' : 'text/javascript';
    try {
      const body = readFileSync(name);
      return res.writeHead(200,{'Content-Type':mime}).end(body);
    } catch {}
  }
  res.writeHead(404).end();
});
let browser, page;
async function cleanup() {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await new Promise(resolve => server.close(resolve));
}
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, async () => {await cleanup(); process.exit(1);});
const errors = [];
try {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:812,height:375},deviceScaleFactor:1});
  page.setDefaultTimeout(4800);
  page.on('pageerror',err => { errors.push(err.message); console.error(err); });
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  // A single WebGPU clear behind the isolated DOM HUD, no second renderer.
  const api = await page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw Error('WebGPU unavailable');
    const device = await adapter.requestDevice();
    const context = document.querySelector('canvas').getContext('webgpu');
    context.configure({device,format:navigator.gpu.getPreferredCanvasFormat()});
    const encoder = device.createCommandEncoder();
    encoder.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),
      clearValue:[.12,.17,.19,1], loadOp:'clear', storeOp:'store'}]}).end();
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    if (!(context instanceof GPUCanvasContext) || !(device instanceof GPUDevice) ||
        context.getConfiguration().device !== device || device.adapterInfo?.isFallbackAdapter !== false)
      throw Error('Hardware WebGPU device not active');
    return {api:'webgpu',vendor:device.adapterInfo.vendor};
  });
  console.log('fixture',api);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type,...touchPoints) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const center = async (selector,id=1) => {
    const b = await page.locator(selector).boundingBox();
    return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2),id};
  };
  const open = (tier,broken=false) => page.evaluate(([t,b])=>launch(t,b),[tier,broken]);
  const end = async result => {
    // Keep the test runner's own polling out of the animation-frame ledger.
    await page.waitForFunction(()=>results.length,null,{polling:40});
    await page.evaluate(()=>{handle.close();handle.close();});
    assert.deepEqual(await page.evaluate(()=>results),[{result,clean:true}]);
  };
  const cancel = async () => {
    await page.evaluate(()=>handle.close());
    await end('cancel');
  };
  const phase = status => page.waitForFunction(p=>document.querySelector('.atc-start')?.dataset.phase === p,status);
  const zone = () => page.waitForFunction(()=>document.querySelector('.atc-start')?.dataset.zone === 'true');
  const resize = async (width,height) => {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  };
  for (const [w,h] of [[320,568],[568,320],[390,844],[844,390],[1280,720]]) {
    if (w === 1280) {
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});
      assert.ok(await page.evaluate(()=>matchMedia('(pointer:fine)').matches));
    }
    await resize(w,h);
    for (const tier of [1,3,4,5]) {
      await open(tier);
      const issues = await page.evaluate(()=>{
        const issues=[];
        if (document.querySelector('dialog').open !== (innerWidth <= innerHeight)) issues.push('orientation dialog');
        for (const node of document.querySelectorAll('.atc-start :is(.atc-pn,button,.ats-message,.ats-count,.ats-instruction)')) {
          const b = node.getBoundingClientRect();
          if (b.left<0 || b.top<0 || b.right>innerWidth+.01 || b.bottom>innerHeight+.01 ||
            node.scrollHeight > node.clientHeight+1 || node.scrollWidth > node.clientWidth+1 ||
            (node.tagName==='BUTTON' && (b.width<43.9 || b.height<43.9))) {
            issues.push([node.className,b.toJSON(),node.scrollWidth,node.scrollHeight]);
          }
        }
        return issues;
      });
      if (out) await page.screenshot({path:join(out,w+'-'+tier+'.png')});
      assert.deepEqual(issues,[],JSON.stringify({w,h,tier,issues}));
      await cancel();
    }
  }
  console.log('20 layouts fit and leave at least 44 px per button');
  await open(1);
  const aim = '.ats-aim';
  const point = await center(aim);
  await page.mouse.move(point.x,point.y);
  await page.mouse.down();
  await page.mouse.move(20,20);
  await page.mouse.up();
  await phase('ready');
  await page.mouse.down();
  await page.mouse.move(point.x,point.y);
  await page.mouse.up();
  await phase('ready');
  await page.mouse.click(10,10);
  await end('cancel');
  await open(1);
  await page.locator('.atc-pn-close').click();
  await end('cancel');
  await open(4);
  await page.keyboard.press('Escape');
  await end('cancel');
  await open(4);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await end('cancel');
  console.log('outside click in both directions, X, Escape, idempotent close');

  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await resize(568,320);
  await open(3);
  await page.touchscreen.tap(22,16);
  await end('cancel');
  await open(2);
  const first = await center(aim);
  const second = {x:20,y:10,id:2};
  await page.evaluate(()=>{
    window.touches = [];
    for (const type of ['pointerdown','pointerup','lostpointercapture','pointercancel']) {
      window.addEventListener(type, e=>touches.push([type,e.pointerId,e.clientX,e.isPrimary]),true);
    }
  });
  await touch('touchStart',first);
  await touch('touchStart',first,second);
  await touch('touchEnd',second);
  assert.equal(await page.locator('.ats-held').count(),1,JSON.stringify(await page.evaluate(()=>touches)));
  await touch('touchCancel');
  await phase('ready');
  assert.equal(await page.locator('.ats-held').count(),0);
  await touch('touchStart',{x:20,y:10,id:1});
  await touch('touchMove',first);
  await touch('touchEnd');
  await phase('ready');
  await touch('touchStart',first);
  await resize(320,568);
  await touch('touchEnd');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#atc-rotate').evaluate(d=>d.open));
  assert.equal(await page.locator('.ats-held').count(),0);
  assert.deepEqual(await page.evaluate(()=>results),[]);
  await resize(568,320);
  await page.keyboard.down('ArrowLeft');
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.press('Meta');
  await page.keyboard.up('ArrowLeft');
  assert.equal(await page.locator('.ats-held').count(),0);
  assert.deepEqual(await page.evaluate(()=>mistakes),[]);
  assert.equal(await page.evaluate(()=>muted()),true);
  await cancel();
  assert.ok(await page.locator('#atc-rotate').evaluate(d=>!d.open));
  console.log('multitouch, pointercancel, touch outside/inside, orientation, blur, mute');

  await resize(812,375);
  await open(3,true);
  await page.locator('.ats-pad:not(.ats-aim)').tap();
  await end('fail');
  const mistakes = await page.evaluate(()=>mistakes);
  assert.ok(mistakes.length===1 && mistakes[0]>0 && mistakes[0]<=1);
  console.log('broken tool stops at first mistake');
  for (const tier of [1,2,3]) {
    const start = Date.now();
    await open(tier);
    if (tier===2 || tier===3) {
      await resize(320,568);
      const state = () => page.locator('.atc-start .atc-pn-body').innerHTML();
      const paused = await state();
      await page.waitForTimeout(300);
      assert.equal(await state(),paused);
      await resize(568,320);
    }
    for (let i=0;i<[0,3,4,6][tier];i++) {
      await phase('ready');
      const p = await center(aim);
      const key = await page.locator(aim).evaluate(b=>b.dataset.pad==='0'?'ArrowLeft':'ArrowRight');
      if (tier===1 && i===0) {
        await page.mouse.move(p.x,p.y);
        await page.mouse.down();
        await zone();
        await page.mouse.up();
      } else if (tier===1) {
        await page.keyboard.down(key);
        await zone();
        await page.keyboard.up(key);
      } else if (tier===2) {
        await touch('touchStart',p);
        await zone();
        await touch('touchEnd');
      } else {
        await zone();
        await page.touchscreen.tap(p.x,p.y);
      }
      await phase(i === [0,2,3,5][tier] ? 'success':'hit');
    }
    await end('success');
    assert.deepEqual(await page.evaluate(()=>mistakes),[]);
    console.log('tier',tier,'solved without mistakes',Date.now()-start,'ms');
  }
  for (const tier of [4,5]) {
    await resize(tier===4 ? 812 : 568,tier===4 ? 375 : 320);
    await open(tier);
    const s = createMechanism({tier,skill:.25,seed:5306,tool:'decoder'});
    let current = s.board.entry;
    for (let stage=0; stage<s.total; stage++) {
      await phase('ready');
      const b = s.board;
      assert.deepEqual(await page.locator('.ats-cell').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.mask))),b.cells);
      let steps = shortest(b);
      while (steps) {
        const i = b.cells.findIndex((mask,j)=>{
          const copy = {...b,cells:b.cells.slice()};
          turn(copy,j);
          return shortest(copy)<steps;
        });
        if (tier===4) {
          const x = current % b.cols, y = Math.floor(current / b.cols);
          const dx = i%b.cols-x, dy = Math.floor(i/b.cols)-y;
          for(let n=0;n<Math.abs(dx);n++) await page.keyboard.press(dx<0?'ArrowLeft':'ArrowRight');
          for(let n=0;n<Math.abs(dy);n++) await page.keyboard.press(dy<0?'ArrowUp':'ArrowDown');
          await page.keyboard.press('Space');
          current=i;
        } else {
          const p = await center('[data-pad="'+i+'"]');
          await page.touchscreen.tap(p.x,p.y);
        }
        press(s,i);
        steps--;
      }
      await phase(stage === s.total-1 ? 'success':'hit');
      tick(s,.5);
    }
    await end('success');
    assert.deepEqual(await page.evaluate(()=>mistakes),[]);
    console.log('tier',tier,'solved',tier===4?'keyboard':'touch');
  }
  assert.deepEqual(errors,[]);
} finally { await cleanup(); }
