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
const slow = process.env.SLOW_HOSPITAL;
let heldGrid;
const shot = async name => {
  await page.evaluate(()=>checkGPU());
  if (dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:92,timeout:12000});
};

try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:54845,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,320)); });
  page.on('console', m => {
    if (/^WebGPU:|GPUValidation|shader error|Chyba při načítání|\[vitals\]/.test(m.text())) console.error(m.text().slice(0,200));
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u = r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/loading)\//.test(u)) return r.abort();
    if (slow && u.endsWith('/terrain/0_0.atg')) { heldGrid = r; return; }
    return r.continue();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-car-camera-used','1'); // Start outside for the manual camera switch.
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',graphicsApi:'webgpu',mouseLook:false,
      resScale:1,volume:0,season:'summer',weather:'clear',v:2}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    const live={name:'Local',choice:{mode:'single',freeroam:true,realistic:true,start:null}};
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:-8400,z:500,heading:0},carry:{devPlace:'Pardubicko',live}}));
    window.checkGPU = () => {
      const canvas = document.getElementById('atc-webgpu');
      if (__atc.graphicsApi!=='webgpu' || !canvas?.clientWidth || !canvas.height ||
          !canvas.getContext('webgpu')?.getConfiguration()?.device) throw Error('No active WebGPU surface');
    };
  });
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded'});
  await wait(()=>{
    if (document.getElementById('enter-label')?.textContent.startsWith('Chyba') ||
        document.getElementById('atc-api-info')?.textContent.includes('Pokračuje')) throw Error('WebGPU boot failed');
    return window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
      __atc.police && !document.getElementById('enter-overlay');
  },null,180000);
  await page.evaluate(()=>checkGPU());
  // Let the first street frames finish before timing a fall on a cold GPU.
  await wait(()=>{
    checkGPU();
    window.startFrames=(window.startFrames ?? 0)+1;
    return startFrames>=35;
  });
  report.start = await page.evaluate(async route=>{
    checkGPU();
    const clock = await import('/js/worldclock.js');
    clock.overrideTod(.55);
    clock.overrideSky(.55);
    const a=__atc, p=a.player;
    const device = document.getElementById('atc-webgpu').getContext('webgpu').getConfiguration().device;
    const {vendor,architecture} = device.adapterInfo;
    const dist = (q,r) => Math.hypot(q.x-r.x,q.z-r.z);
    window.readPose = () => {
      checkGPU();
      const cam=a.camera.position;
      const loan=a.parked.find(c=>c.kind==='golf4' && c.color===0x2061aa && dist(c,p.pos)<46);
      const head = p.ragdoll && p._cit.joints?.().head;
      return {ms:performance.now(),...p.pos,y:p.y,ground:a.world.walkY(p.pos.x,p.pos.z),
        phase:p.ragdoll?.phase,head:head && head.y-a.world.walkY(head.x,head.z),
        altitude:cam.y-p.y,range:dist(p.pos,cam),
        front:(p.pos.x-cam.x)*Math.sin(p.heading)+(p.pos.z-cam.z)*Math.cos(p.heading),
        heading:p.heading,speed:p.speed,stride:p.walkT,
        door:dist(p.pos,route.door),outside:dist(p.pos,route.outside),grounded:p.grounded,
        body:p.mesh.parent===a.scene && p.mesh.visible && p.mesh.layers.test(a.camera.layers),
        primary:a.cam().armFoot,cam:[cam.x,cam.y,cam.z],loan:loan && dist(loan,p.pos),
        parked:loan && [loan.x,loan.z,loan.heading]};
    };
    window.walkFrames = []; window.downFrames=[];
    window.recording = false;
    a.vitals.onRevive(()=>{ window.recording=true; });
    const sample=()=>{
      if (a.vitals.down() && downFrames.length<550) downFrames.push(readPose());
      if (recording && !a.vitals.down() && walkFrames.length<1500)
        walkFrames.push(readPose());
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    return {api:a.graphicsApi,vendor,architecture,net:!!a.net,mode:a.game.mode,money:a.wallet.money(),...readPose()};
  },route);
  console.log('Start',report.start);
  assert.equal(report.start.net,false);
  assert.ok(report.start.door>10000 && !report.start.phase);
  assert.ok(await page.evaluate(()=>{
    __atc.vitals.damage(5,'test');
    return !__atc.vitals.down() && !__atc.player.ragdoll;
  }));
  if (process.env.FROM_CAR) {
    await page.keyboard.press('e');
    await wait(()=>__atc.game.car && !__atc.player.boarding && !__atc.player.doorAnim);
    await page.keyboard.press('c');
    await wait(()=>__atc.cam().cabin);
    report.seat = await page.evaluate(()=>({kind:__atc.game.car.kind,...__atc.cam()}));
    console.log('Before impact',report.seat);
  }
  const fall = async cdp => {
    if (cdp) await cdp.send('Page.startScreencast',{format:'jpeg',quality:86,maxWidth:1152,maxHeight:648});
    if (cdp && !process.env.FROM_CAR) {
      await page.keyboard.down('w');
      await wait(()=>readPose().speed>1.3);
    }
    assert.ok(await page.evaluate(()=>{
      checkGPU();
      window.downFrames=[];
      __atc.vitals.damage(400,'havárie');
      return __atc.vitals.down() && __atc.player.ragdoll?.fatal;
    }));
    await wait(()=>downFrames.some(f=>f.phase==='lie' || f.head<.5),null,15000);
    if (cdp && !process.env.FROM_CAR) await page.keyboard.up('w');
    await page.waitForTimeout(800);
    await shot('00-sejmut'+(report.down?'-fp':''));
    await wait(()=>!__atc.vitals.down() && window.recording);
    const frames = await page.evaluate(()=>downFrames);
    if (!report.down) report.down=frames;
    else report.downFP=frames;
    const last=frames.at(-1);
    console.log('Down',frames.length,last);
    assert.ok(last.body && !last.primary && last.speed===0 && last.head<.6 && last.head>0);
    assert.ok(frames.some(f=>f.head>1) && frames.some(f=>f.head<.85 && f.head>.5));
  };
  let cdp;
  if (film) {
    cdp = await page.context().newCDPSession(page);
    cdp.on('Page.screencastFrame', ({sessionId,data,metadata})=>{
      if (images.length<500 && (!images.length || metadata.timestamp-images.at(-1).seconds>1/32))
        images.push({data,seconds:metadata.timestamp});
      void cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    });
  }
  await fall(cdp);
  if (slow) {
    await page.waitForTimeout(7000);
    assert.ok(heldGrid);
    assert.ok(await page.evaluate(()=>{
      checkGPU();
      const cover=document.querySelector('.hospital-return:not(.arriving) .destination');
      const map=cover?.querySelector('.load-map');
      return map?.naturalWidth && map.src.endsWith('/cesko.svg') && getComputedStyle(cover).opacity==='1'
        && cover.innerText.includes('Pardubická nemocnice') && !cover.querySelector('video')
        && !__atc.world.terrain.ready(__atc.player.pos.x,__atc.player.pos.z);
    }));
    await shot('00-cesko');
    await heldGrid.continue();
  }
  await wait(()=>document.querySelector('.hospital-return.arriving'),null,90000);
  report.reveal = await page.evaluate(()=>{
    checkGPU();
    const {world,player} = __atc;
    return { full:world.readyFull(player.pos,true), ...world.bootProgress(player.pos),
      loadingMs:Math.round(performance.now()-walkFrames[0].ms),
      label:document.querySelector('.hospital-return .menu-status')?.textContent,
      height:readPose().altitude };
  });
  console.log('Reveal',report.reveal);
  assert.ok(report.reveal.full && report.reveal.built===report.reveal.total && report.reveal.height>100);
  assert.match(report.reveal.label,/100 %/);
  await wait(()=>readPose().door>1);
  await shot('01-mesto');
  await wait(()=>walkFrames.some(p=>p.altitude>8 && p.range<.05));
  await shot('02-shora');
  await wait(()=>readPose().front>4.5 && readPose().altitude<1.85);
  await shot('03-vstup');
  await wait(()=>readPose().front<.25);
  await shot('03-otoceni');
  await wait(()=>readPose().front< -4.7 && readPose().outside<.01 && readPose().speed===0,null,15000);
  await wait(()=>!document.querySelector('.hospital-return'));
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
  if (process.env.FULL_FP) {
    await fall();
    await wait(()=>document.querySelector('.hospital-return.arriving'));
    await wait(()=>!document.querySelector('.hospital-return') && __atc.cam().armFoot);
    report.firstPerson = await page.evaluate(()=>({money:__atc.wallet.money(),...readPose()}));
    assert.ok(report.firstPerson.grounded && report.firstPerson.range<.001);
    assert.equal(report.skip.money-report.firstPerson.money,PRICE.hospital.fee);
    await shot('06-prvni-osoba');
  }
  assert.deepEqual(errors,[]);
  console.log('WebGPU hospital exit OK');
} catch (error) {
  if (page) {
    report.debug = await page.evaluate(async()=>{
      checkGPU();
      const pos=__atc.player?.pos;
      const w=__atc.world;
      const {roadProgress}=await import('/js/road-demand.js');
      return {pos,fallen:window.downFrames?.length,phase:window.downFrames?.at(-1)?.phase,now:performance.now(),
        first:window.walkFrames?.[0],last:window.walkFrames?.at(-1),count:window.walkFrames?.length,
        full:w.readyFull(pos,true),roads:roadProgress(w),terrain:w.terrain.ready(pos.x,pos.z),
        pending:[w.terrain,w.ground,w.canopy].map(r=>[...r._pending]),
        photos:w.mats.ortho?.pendingInView(pos,w.viewChunks+w.shellChunks),stale:w._stale.size,
        label:document.querySelector('.hospital-return .menu-status')?.textContent,
        ready:w?.ready(pos),built:w?.bootProgress(pos),cover:document.querySelector('.hospital-return')?.className,
        maxHeight:Math.max(...(window.walkFrames||[]).map(f=>f.altitude))};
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
