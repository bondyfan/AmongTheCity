// Local guest at the end of M1. Use real movement and Shift key events.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { STATION_DROPOFF } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const out = process.env.ATC_CAPTURE_DIR;
if (out) await mkdir(out,{recursive:true});
let server, browser, page;
const errors = [];
const wait = (fn,timeout=30000) => page.waitForFunction(fn,null,{timeout});
async function active() {
  assert.ok(await page.evaluate(() => window.__atc?.graphicsApi === 'webgpu' &&
    document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice),
  'An active WebGPU device is required');
}
function sample() {
  return page.evaluate(() => {
    const {player,phone,worldMap,career} = __atc;
    return {
      pos:player.pos, speed:player.speed, sprint:player.sprinting, stamina:player.stamina,
      objective:document.querySelector('.kb-objective')?.textContent,
      pin:document.querySelector('.kb-pin:not([hidden])')?.textContent,
      tip:document.querySelector('.kb-sprint')?.textContent,
      seen:career.kubaCampaign()?.next.sprintHintDone, phone:phone.isOpen,
      goal:worldMap.waypoint && [worldMap.waypoint.x,worldMap.waypoint.z],
    };
  });
}
async function shot(name) {
  await active();
  if (out) await page.screenshot({path:join(out,name+'.jpg'),quality:92});
}
async function checkLayout() {
  const layout=await page.evaluate(()=>{
    const tip=document.querySelector('.kb-sprint').getBoundingClientRect();
    const obstacles=document.querySelectorAll('.kb-objective,.kb-subtitle,.kb-pin:not([hidden]),' +
      '#nav-hud:not(.hidden),#hud > .atc-fullscreen:not([hidden]),#status-hud,#atc-gear');
    const overlaps=[...obstacles].filter(el=>{
      const r=el.getBoundingClientRect();
      return r.left<tip.right && r.right>tip.left && r.top<tip.bottom && r.bottom>tip.top;
    }).map(el=>el.id || el.className);
    return {width:innerWidth,height:innerHeight,x:tip.left,y:tip.top,w:tip.width,h:tip.height,overlaps};
  });
  console.log('Layout',layout);
  assert.ok(layout.w>0 && layout.h>0 && layout.x>=0 && layout.x+layout.w<=layout.width);
  assert.deepEqual(layout.overlaps,[]);
}
try {
  server = await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{ if (/\[welcome\]|GPUValidationError/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(), u=req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || /\/(local-assets|assets\/(music|radio|club-music))\//.test(u) ||
        !['HEAD','GET'].includes(req.method())) return route.abort();
    return route.continue();
  });
  await page.addInitScript(pos=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',mouseLook:false,preset:'medium',
      season:'summer',weather:'clear',volume:0,chatVoice:false,v:2}));
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:850,played:220,savedAt:10,tod:.52,
      freeCharacter:{name:'Zkušební řidič',realistic:true},pos:{...pos,h:1.55},look:'1-m01-m01',
      welcome:{v:1,phase:'station',elapsed:220,kuba:{paid:true,outcome:'delivered'},next:{transfer:'train'}}}));
  },STATION_DROPOFF);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:150000});
  await page.getByRole('button',{name:'Pokračovat, kde jsem skončil',exact:true}).click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),180000);
  await active();
  console.log('WebGPU + GPUDevice');
  await page.getByRole('button',{name:'Začít',exact:true}).click({timeout:65000});
  await wait(()=>document.querySelector('.kb-objective')?.textContent.includes('vchodu') &&
    document.querySelector('.kb-pin:not([hidden])'));
  const before = await sample();
  console.log('Start',before);
  assert.ok(!before.tip && !before.seen && !before.phone && before.goal);
  await shot('01-start');
  await page.keyboard.down('w');
  await wait(()=>document.querySelector('.kb-sprint'));
  const walking = await sample();
  console.log('Walking',walking);
  assert.match(walking.tip,/Běh.*Shift.*Sprint.*2×.*Shift.*podruhé drž/);
  assert.equal(walking.objective,before.objective);
  assert.deepEqual(walking.goal,before.goal);
  assert.ok(walking.seen && !walking.phone && walking.pos.x < before.pos.x-2);
  assert.match(walking.pin,/Hlavní vchod/);
  await checkLayout();
  await shot('02-napoveda');
  await page.keyboard.up('w');
  await wait(()=>!__atc.player.speed);
  for (const [width,height] of [[640,480],[660,540],[810,580],[1280,720]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    await active();
    await checkLayout();
    if (width===660) await shot('02-male-okno');
  }
  await page.keyboard.down('w');
  await page.keyboard.down('ShiftLeft');
  await wait(()=>__atc.player.speed===5.6);
  const jogging = await sample();
  console.log('Held Shift',jogging);
  assert.ok(jogging.tip && !jogging.sprint && jogging.stamina===1);
  await page.keyboard.up('ShiftLeft');
  await wait(()=>__atc.player.speed===2.3);
  // Wait for each edge to reach a game frame, also on a busy machine.
  await page.keyboard.down('ShiftRight');
  await wait(()=>__atc.player._shiftWas);
  await page.keyboard.up('ShiftRight');
  await wait(()=>!__atc.player._shiftWas);
  await page.keyboard.down('ShiftRight');
  await wait(()=>__atc.player.sprinting && __atc.player.speed===8.8,6000);
  const running = await sample();
  console.log('Double Shift',running);
  assert.ok(!running.tip && running.stamina<1 && !running.phone);
  assert.equal(running.objective,before.objective);
  await shot('03-sprint');
  await page.keyboard.up('ShiftRight');
  await page.keyboard.up('w');
  await wait(()=>!__atc.player.speed && !__atc.player.sprinting);
  await page.keyboard.down('F1');
  const help = page.locator('#controls-hint');
  await help.waitFor({state:'visible'});
  assert.match(await help.innerText(),/Shift běh.*2× Shift sprint \(podruhé drž\)/);
  await shot('04-f1');
  await page.keyboard.up('F1');
  await active();
  assert.ok(!(await sample()).tip);
  assert.deepEqual(errors,[]);
  console.log('OK: M2 sprint, navigation, keyboard help');
} catch (error) {
  console.error(errors.slice(-5));
  if (page && !page.isClosed() && await active().then(()=>true,()=>false)) console.error(await sample());
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
