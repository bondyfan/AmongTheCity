// One offline WebGPU game, deterministic local shots, no account or other players.
// Run with atc-heavy. TOUCH=1 enables touch UI. CAPTURE_DIR saves small stills.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
const touch = process.env.TOUCH === '1';
let browser, page, server;
const errors = [];
const wait = (fn, timeout = 30000) => page.waitForFunction(fn, null, {timeout});
const clear = () => wait(() => !document.querySelector('.hit-direction'));
const press = key => touch ? page.locator('[data-control="Key'+key+'"]').tap() : page.keyboard.press(key.toLowerCase());

async function shot(angle, expected, label) {
  await clear();
  const result = await page.evaluate(({angle, expected}) => window.fireAtPlayer(angle,expected), {angle, expected});
  assert.equal(result.outcome, expected);
  if (!['foot','cabin'].includes(expected)) {
    assert.equal(result.loss,0);
    assert.equal(result.count,0);
    console.log(expected, result);
    return;
  }
  assert.ok(result.loss > 0);
  assert.equal(result.count,1);
  await wait(() => Number(document.querySelector('.hit-direction')?.style.opacity) > .55, 5000);
  const view = await page.evaluate(() => {
    checkGPU();
    const arc = document.querySelector('.hit-direction'), svg = arc.querySelector('svg');
    const box = arc.getBoundingClientRect(), style = getComputedStyle(arc);
    const x = box.x + box.width/2 - innerWidth/2, y = box.y + box.height/2 - innerHeight/2;
    return {api:__atc.graphicsApi, angle:Math.atan2(x,-y)*180/Math.PI, opacity:+style.opacity,
      visible:style.visibility, pointer:style.pointerEvents, motion:getComputedStyle(svg).transform,
      inside:box.left>0 && box.right<innerWidth && box.top>0 && box.bottom<innerHeight,
      distance:Math.hypot(x,y)/Math.min(innerWidth,innerHeight), ...__atc.cam()};
  });
  console.log(label, result, view);
  assert.ok(view.inside && view.distance > .3 && view.opacity <= .92);
  assert.equal(view.pointer,'none');
  assert.equal(view.visible,'visible');
  assert.ok(Math.cos((view.angle-angle)*Math.PI/180) > .99);
  if (dir) await page.screenshot({path:dir+'/'+label+'.jpg',quality:92});
  return view;
}

try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:5483,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',hasTouch:touch,isMobile:touch,
    viewport:touch ? {width:844,height:390} : {width:1280,height:720}});
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,320)); });
  page.on('console', m => { if (/^WebGPU:|Chyba při načítání/.test(m.text())) console.error(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u = r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(loading|music|radio))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-car-camera-used','1'); // Start outside for the manual camera switch.
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset:'low',graphicsApi:'webgpu',mouseLook:false,
      resScale:.75,volume:0,season:'summer',weather:'clear',v:2}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    window.checkGPU = () => {
      const canvas = document.getElementById('atc-webgpu');
      if (__atc.graphicsApi!=='webgpu' || !canvas?.clientWidth || !canvas.height ||
          !canvas.getContext('webgpu')?.getConfiguration()?.device) throw Error('No active WebGPU surface');
    };
  });
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded'});
  const button = name => page.getByRole('button',{name,exact:true});
  await button('Město a pravidla').click({timeout:90000});
  await page.locator('.atc-cities input').check();
  await button('Pardubice').click();
  await wait(()=>{
    const message = document.getElementById('enter-label')?.textContent;
    if (message?.startsWith('Chyba') || document.getElementById('atc-api-info')?.textContent.includes('Pokračuje'))
      throw Error('WebGPU boot failed');
    return window.__atc?.graphicsApi==='webgpu' && document.querySelector('.welcome-film');
  },180000);
  await page.evaluate(()=>checkGPU());
  if (touch) await button('Přeskočit film').tap();
  else await page.keyboard.press('Escape');
  await wait(()=>!document.querySelector('.welcome-film') && __atc.career.welcomeReady() && __atc.police?.gunfire);
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('mobile')), touch);
  await page.evaluate(async () => {
    checkGPU();
    const {Gunfire} = await import('/js/copfire.js');
    // Keep the real HUD, frame, body and player's seat. Control the firing
    // lane and spread so a passing bus cannot change the requested case.
    window.fireAtPlayer = (angle, outcome) => {
      checkGPU();
      const {player,camera,game:{car},vitals,police} = __atc;
      const {feedback} = police.gunfire;
      if (!feedback) throw Error('Player hit feedback not connected');
      const target = car ? {car} : {foot:true,x:player.pos.x,z:player.pos.z,y:player.y};
      const {x,y,z} = car ?? target;
      const forward = camera.getWorldDirection(camera.position.clone());
      const yaw = Math.atan2(forward.x,-forward.z) + angle*Math.PI/180;
      const city = outcome==='blocked' ? {buildingAt:()=>true} : null;
      const gun = new Gunfire({city,feedback,vitals,rnd:()=>outcome==='miss' ? .5 : outcome==='car' ? .75 : .25});
      const hp = vitals.hp();
      const result = gun.shoot(x+16*Math.sin(yaw),y+1.4,z-16*Math.cos(yaw),target,false);
      return {outcome:result,loss:hp-vitals.hp(),count:document.querySelectorAll('.hit-direction').length};
    };
  });
  await shot(0,'miss');
  await shot(0,'blocked');
  assert.equal((await shot(0,'foot','foot-third')).armFoot,false);
  await press('C');
  await wait(()=>__atc.cam().armFoot);
  assert.ok((await shot(-45,'foot','foot-first')).armFoot);
  await clear();
  const angles = await page.evaluate(async () => {
    checkGPU();
    fireAtPlayer(0,'foot');
    fireAtPlayer(90,'foot');
    const drag = Math.PI / (2 * .004);
    __atc.input.dragX = drag;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    checkGPU();
    return [...document.querySelectorAll('.hit-direction')].map(arc=>{
      const box = arc.getBoundingClientRect();
      return Math.atan2(box.x+box.width/2-innerWidth/2,innerHeight/2-box.y-box.height/2)*180/Math.PI;
    });
  });
  console.log('After right turn', angles);
  assert.ok(angles.length===2 && Math.abs(angles[0]+90)<1 && Math.abs(angles[1])<1);
  if (dir) await page.screenshot({path:dir+'/two-directions.jpg',quality:92});
  await page.evaluate(()=>{ __atc.input.dragX = -Math.PI / (2 * .004); });
  await press('C');
  await wait(()=>!__atc.cam().armFoot);
  await press('E');
  await wait(()=>__atc.game.car && !__atc.player.boarding && !__atc.player.doorAnim);
  await shot(90,'car');
  assert.equal((await shot(90,'cabin','chase')).fpView,false);
  await press('C');
  await wait(()=>__atc.cam().cabin);
  await page.setViewportSize({width:844,height:390});
  await page.emulateMedia({reducedMotion:'reduce'});
  const cabin = await shot(135,'cabin','cabin');
  assert.ok(cabin.fpView && cabin.cabin);
  assert.equal(cabin.motion,'none');
  await page.setViewportSize({width:390,height:844});
  await shot(-90,'cabin','portrait');
  await page.evaluate(()=>{ checkGPU(); __atc.vitals.damage(200,'postřelení'); });
  await clear();
  assert.ok(await page.evaluate(()=>__atc.vitals.down()));
  await wait(()=>!__atc.vitals.down());
  await clear();
  await shot(180,'foot','revived');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.atc-mode.free:enabled').waitFor({timeout:90000});
  assert.equal(await page.locator('.hit-direction').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Respawn and menu OK');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
