// One local WebGPU game, with a disposable profile and no remote services.
// Run via atc-heavy. CAPTURE_DIR enables stills and the sampled walk.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { HOSPITAL_EXIT as route } from '../js/hospital-pardubice/site.js';
import { nx, nz } from '../js/hospital-pardubice/plan.js';
import { PRICE } from '../js/prices.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
const film = dir && process.env.CAPTURE_FRAMES;
const images = [];
let browser, server, page;
const errors = [];
const report = { route, errors };
const wait = (fn,arg=null,timeout=30000) => page.waitForFunction(fn,arg,{timeout});
const button = name => page.getByRole('button',{name,exact:true});
const shot = async name => {
  await page.evaluate(()=>checkGPU());
  if (dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:92,timeout:12000});
};

try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:54845,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,320)); });
  page.on('console', m => {
    if (/^WebGPU:|GPUValidation|shader error|Chyba při načítání/.test(m.text())) console.error(m.text().slice(0,200));
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u = r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/loading)\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',graphicsApi:'webgpu',mouseLook:false,
      resScale:1,volume:0,season:'summer',weather:'clear',v:2}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    window.checkGPU = () => {
      const canvas = document.getElementById('atc-webgpu');
      if (__atc.graphicsApi!=='webgpu' || !canvas?.clientWidth || !canvas.height ||
          !canvas.getContext('webgpu')?.getConfiguration()?.device) throw Error('No active WebGPU surface');
    };
  });
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await button('Město a pravidla').click({timeout:90000});
  await page.locator('.atc-cities input').check();
  await button('Pardubice').click();
  await wait(()=>{
    if (document.getElementById('enter-label')?.textContent.startsWith('Chyba') ||
        document.getElementById('atc-api-info')?.textContent.includes('Pokračuje')) throw Error('WebGPU boot failed');
    return window.__atc?.graphicsApi==='webgpu' && document.querySelector('.welcome-film');
  },null,180000);
  await page.evaluate(()=>checkGPU());
  await page.keyboard.press('Escape');
  await wait(()=>!document.querySelector('.welcome-film') && __atc.career.welcomeReady() && __atc.police);
  report.start = await page.evaluate(async route=>{
    checkGPU();
    const clock = await import('/js/worldclock.js');
    clock.overrideTod(.55);
    clock.overrideSky(.55);
    const a=__atc, p=a.player;
    const dist = (q,r) => Math.hypot(q.x-r.x,q.z-r.z);
    window.readPose = () => {
      checkGPU();
      const cam=a.camera.position;
      const loan=a.parked.find(c=>c.kind==='octavia' && c.color===0x2061aa && dist(c,p.pos)<46);
      return {ms:performance.now(),...p.pos,y:p.y,ground:a.world.terrain.heightAt(p.pos.x,p.pos.z),
        heading:p.heading,speed:p.speed,stride:p.walkT,
        door:dist(p.pos,route.door),outside:dist(p.pos,route.outside),grounded:p.grounded,
        body:p.mesh.parent===a.scene && p.mesh.visible && p.mesh.layers.test(a.camera.layers),
        primary:a.cam().armFoot,cam:[cam.x,cam.y,cam.z],loan:loan && dist(loan,p.pos),
        parked:loan && [loan.x,loan.z,loan.heading]};
    };
    window.walkFrames = [];
    window.recording = false;
    a.vitals.onRevive(()=>{ window.recording=true; });
    const sample=()=>{
      if (recording && !a.vitals.down() && dist(p.pos,a.camera.position)<14 && walkFrames.length<450)
        walkFrames.push(readPose());
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    return {api:a.graphicsApi,net:!!a.net,mode:a.game.mode,money:a.wallet.money(),...readPose()};
  },route);
  console.log('Start',report.start);
  assert.equal(report.start.net,false);
  if (process.env.FROM_CAR) {
    await page.keyboard.press('e');
    await wait(()=>__atc.game.car && !__atc.player.boarding && !__atc.player.doorAnim);
    await page.keyboard.press('c');
    await wait(()=>__atc.cam().cabin);
    report.seat = await page.evaluate(()=>({kind:__atc.game.car.kind,...__atc.cam()}));
    console.log('Before impact',report.seat);
  }
  const fall = async cdp => {
    assert.ok(await page.evaluate(()=>{
      checkGPU();
      __atc.vitals.damage(400,'havárie');
      return __atc.vitals.down();
    }));
    if (cdp) {
      await page.waitForTimeout(3300);
      await cdp.send('Page.startScreencast',{format:'jpeg',quality:90,maxWidth:1152,maxHeight:648});
    }
    await wait(()=>!__atc.vitals.down() && window.recording);
  };
  let cdp;
  if (film) {
    cdp = await page.context().newCDPSession(page);
    cdp.on('Page.screencastFrame', ({sessionId,data,metadata})=>{
      if (images.length<300) images.push({data,seconds:metadata.timestamp});
      void cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    });
  }
  await fall(cdp);
  await wait(()=>walkFrames.some(p=>p.door<.5 && p.speed>.12) || walkFrames.length>75);
  await shot('01-prah');
  await wait(()=>readPose().door>1.25 || walkFrames.length>170);
  await shot('02-chuze');
  await wait(()=>readPose().door>3.32 || walkFrames.length>200);
  await shot('03-otoceni');
  await wait(()=>readPose().outside<.01 && readPose().speed===0 && walkFrames.length>15,null,15000);
  await wait(()=>readPose().loan>0);
  await shot('04-predani');
  report.walk = await page.evaluate(()=>{
    window.recording=false;
    return {api:__atc.graphicsApi,hp:__atc.vitals.hp(),money:__atc.wallet.money(),end:readPose(),frames:walkFrames};
  });
  const {end,frames} = report.walk;
  console.log('Walk',frames.length,frames[0],end);
  assert.ok(frames.length>10 && frames.some(f=>f.door<.2) && frames.some(f=>f.speed>1.6));
  assert.ok(frames.every(f=>f.body && f.grounded && !f.primary));
  assert.ok(frames.some(f=>f.door>2 && f.door<3) && end.outside<.01 && end.stride-frames[0].stride>7);
  assert.equal(report.start.money-report.walk.money,PRICE.hospital.fee);
  assert.equal(report.walk.hp,100);
  assert.ok(end.loan>5);
  const across = ([x,z]) => (x-route.door.x)*nz - (z-route.door.z)*nx;
  assert.ok(Math.abs(across(end.parked))>2.75,'the loan must leave the pedestrian crossing open');
  await page.keyboard.down('w');
  try { await wait(()=>readPose().outside>1 && readPose().speed>0,null,6000); }
  finally { await page.keyboard.up('w'); }
  await wait(()=>readPose().speed===0);
  report.after = await page.evaluate(()=>readPose());
  await shot('05-ovladani');
  console.log('After W',report.after);
  assert.ok(report.after.door>end.door+1);
  if (cdp) {
    await cdp.send('Page.stopScreencast');
    await cdp.detach();
  }

  // Return once more, this time interrupting the walk in first person.
  await page.keyboard.press('c');
  await wait(()=>__atc.cam().armFoot);
  await fall();
  await wait(()=>readPose().door<1.6 && readPose().speed>.25);
  await page.keyboard.down('Space');
  try { await wait(()=>readPose().outside<.01 && __atc.cam().armFoot,null,4000); }
  finally { await page.keyboard.up('Space'); }
  report.skip = await page.evaluate(()=>({money:__atc.wallet.money(),...readPose()}));
  console.log('Skip',report.skip);
  assert.ok(report.skip.grounded && report.skip.primary && report.skip.stride-report.after.stride<5);
  assert.ok(Math.abs(across(report.skip.parked))>2.75);
  assert.equal(report.walk.money-report.skip.money,PRICE.hospital.fee);
  assert.deepEqual(errors,[]);
  console.log('WebGPU hospital exit OK');
} catch (error) {
  if (page) {
    report.debug = await page.evaluate(()=>{
      checkGPU();
      const pos=__atc.player?.pos;
      return {pos,first:window.walkFrames?.[0],last:window.walkFrames?.at(-1),count:window.walkFrames?.length};
    }).catch(()=>null);
    console.log(report.debug);
    await shot('diagnostika').catch(()=>{});
  }
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  if (dir) await writeFile(join(dir,'webgpu.json'),JSON.stringify(report,null,2));
  if (images.length) {
    const folder=join(dir,'frames');
    await mkdir(folder,{recursive:true});
    for (const [i,{data}] of images.entries())
      await writeFile(join(folder,String(i).padStart(3,'0')+'.jpg'),Buffer.from(data,'base64'));
    await writeFile(join(folder,'time.json'),JSON.stringify(images.map(f=>f.seconds)));
  }
}
