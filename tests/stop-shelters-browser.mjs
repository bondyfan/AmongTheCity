// One isolated local game, actual streamed terrain, stop geometry and WebGPU.
// Launch via atc-heavy. Pass a capture directory outside the shared checkout.
import assert from 'node:assert/strict';
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
const dir=process.argv[2];
const baseline=process.argv[3] ? JSON.parse(readFileSync(process.argv[3],'utf8')).shots : [];
if (!process.env.ATC_HEAVY_SLOT || !dir) throw Error('Use atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
mkdirSync(dir,{recursive:true});
let browser,page,server;
const report={shots:[],errors:[]};
const log=()=>writeFileSync(join(dir,'webgpu.json'),JSON.stringify(report,null,2));
try {
  server=await createServer({server:{host:'127.0.0.1',port:5742,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>{console.error(e.message);report.errors.push(e.message);});
  page.on('console',m=>{ if (/^WebGPU:|GPUValidation|Invalid ShaderModule/.test(m.text())) report.errors.push(m.text().slice(0,200)); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',resScale:1,mouseLook:false,
      season:'summer',weather:'clear',graphicsApi:'webgpu',volume:.3,chatter:false,chatVoice:false,v:2}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    window.checkGPU=()=>{
      const canvas=document.querySelector('#atc-webgpu');
      if (__atc.graphicsApi!=='webgpu' || !canvas?.clientWidth || !canvas.height ||
        !canvas.getContext('webgpu')?.getConfiguration()?.device) throw Error('No active WebGPU device');
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  const button=name=>page.getByRole('button',{name,exact:true});
  await button('Město a pravidla').click();
  await page.locator('.atc-cities input').check();
  await button('Pardubice').click();
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && document.querySelector('.welcome-film'),null,{timeout:210000});
  await page.evaluate(()=>checkGPU());
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('.welcome-film') && __atc.career.welcomeReady() && __atc.game.mode==='play');
  console.log('WebGPU active');
  await page.evaluate(async()=>{
    checkGPU();
    const {player,world}=__atc;
    const time=await import('/js/worldclock.js');
    time.overrideTod(.57);time.overrideSky(.57);
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const render=WorldRenderer.prototype.render;
    const trial=window.trial={frames:0,dwells:{}};
    WorldRenderer.prototype.render=function(frame) {
      const cam=__atc.camera;
      if(trial.eye) {
        cam.position.set(...trial.eye);
        cam.lookAt(...trial.aim);
        cam.fov=trial.fov;
        cam.updateProjectionMatrix();cam.updateMatrixWorld(true);
      }
      const result=render.call(this,frame);
      trial.frames++;
      for (const car of __atc.traffic?.cars ?? []) {
        const p=car.ai;
        if(!p?.fixed || !(p.atStop>=0) || car.speed>.3) continue;
        const s=p.stops?.[p.atStop];
        if(!s || !/Masarykovo|Univerzita|Polabiny, hotel/.test(s.n)) continue;
        const key=p.fixed.key;
        trial.dwells[key]={n:s.n,x:s.x,z:s.z,kind:car.kind,pos:[car.x,car.z],speed:car.speed,
          first:p.atStop===0,ref:p.fixed.tag?.ref,routeStart:p.fixed.startS,arc:s.arc};
      }
      return result;
    };
    window.setSite=async([x,z])=>{
      checkGPU();
      await world.city.ensureTiles(x,z);
      world.terrain.ensure?.(x,z);
      Object.assign(player.pos,{x:x+2,z:z+3});
      player.y=world.walkY(x+2,z+3);
      player.heading=1.7;
    };
  });
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  // Target, eye and lens. Same world coordinates across revisions.
  for(const [name,x,z,ex,ez,fov,up=1.7,aim=1.38] of [
    ['palac-silnice',956.85,-628.2,968,-633,45],
    ['palac-chodnik',957,-628,962,-614,43],
    ['palac-1',981.55,-625,972,-631,45],
    ['palac-3',969.85,-676.6,958,-674,44],
    ['prijezd-190',671.3,-1974,711,-1788,40,2.65,2.1],
    ['prijezd-80',671.3,-1974,695,-1898,44,2.65,2.1],
    ['terminal-silnice',671.3,-1974,686,-1956,53,2,2.1],
    ['terminal-chodnik',672,-1969,676,-1951,58,1.7,2],
    ['terminal-1',698,-1985,683,-2003,55,2,2],
    ['univerzita-silnice',1029.5,-1889.2,1025,-1880,40],
    ['univerzita-chodnik',1029.5,-1889.2,1037,-1888,52],
    ['univerzita-proti',1056,-1872.1,1051,-1878,45],
    ['polabiny',497.6,-1777,491,-1786,45],
  ]) {
    if(process.env.STOPS && !new RegExp(process.env.STOPS).test(name)) continue;
    await page.evaluate(p=>setSite(p),Math.hypot(ex-x,ez-z)>50 ? [ex,ez] : [x,z]);
    await page.waitForFunction(([x,z])=>{
      checkGPU();
      const {world}=__atc;
      return world._detail.get(Math.floor(x/120)+','+Math.floor(z/120))==='full' && world.terrain.ready(x,z);
    },[x,z],{timeout:120000});
    const reference=baseline.find(r=>r.name===name);
    const result=await page.evaluate(async({x,z,ex,ez,fov,up,aim,reference})=>{
      checkGPU();
      const {world,graphicsApi}=__atc;
      const y=world.walkY(x,z);
      Object.assign(trial,{eye:reference?.eye??[ex,world.walkY(ex,ez)+up,ez],aim:reference?.aim??[x,y+aim,z],fov});
      const wait=async n=>{const target=trial.frames+n;while(trial.frames<target) await new Promise(requestAnimationFrame);};
      await wait(12);
      const start=performance.now();
      await wait(15);
      const fps=15000/(performance.now()-start);
      const cell=world.city.chunkIndex.get(Math.floor(x/120)+','+Math.floor(z/120));
      const near=([a,b])=>Math.hypot(a-x,b-z)<26;
      const roofs=cell.buildings.filter(b=>b.o?.some(near)&&b.t==='roof').map(b=>[b.o[0],b.h,b.y,b._gy,b._stopShelter]);
      const shelters=cell.furniture.filter(f=>f.k==='shelter'&&near(f.p[0])).map(f=>f.p[0]);
      const pos={x,z};
      const collision=world.collide(pos,.34,{interior:true,yLo:y+.1,yHi:y+1.75,aboveY:y+.3});
      const canvas=document.querySelector('#atc-webgpu');
      const clearance=[];
      for(const row of roofs) {
        const p=row[4];
        if(!p || Math.hypot(p.x-x,p.z-z)>12) continue;
        for(const t of [-.35,-.2,0,.2,.35]) {
          const u=t*p.w,v=.36*p.d;
          const foot={x:p.x+p.nz*u+p.nx*v,z:p.z-p.nx*u+p.nz*v};
          const h=world.walkY(foot.x,foot.z);
          clearance.push(world.collide(foot,.34,{interior:true,yLo:h+.1,yHi:h+1.75,aboveY:h+.3}));
        }
      }
      return {graphicsApi,preset:__atc.settings.preset,fps,width:canvas.width,height:canvas.height,eye:trial.eye,aim:trial.aim,fov,roofs,shelters,collision,pos,clearance};
    },{x,z,ex,ez,fov,up,aim,reference});
    assert.equal(result.graphicsApi,'webgpu');
    assert.equal(result.preset,'medium');
    console.log(name,JSON.stringify(result));report.shots.push({name,...result});log();
    await page.screenshot({path:join(dir,name+'.jpg'),quality:92,timeout:30000});
  }
  report.dwells=await page.evaluate(()=>trial.dwells);
  // Optional reproducible service. Shift only the trip's clock and identity,
  // leave the real graph, lane choice, body, stop arcs and braking intact.
  if(process.env.TRIAL_BUS) {
    // Let the timetable be streamed outside the ordinary visibility gate,
    // then approach a vehicle that already exists.
    await page.evaluate(async()=>{
      await setSite([733,-1719]);
      Object.assign(trial,{eye:[733,224,-1719],aim:[686,221,-1994],fov:48});
    });
    await page.waitForFunction(()=>__atc.world.terrain.ready(695,-2007));
    report.controlled=await page.evaluate(async()=>{
      checkGPU();
      const {world,traffic}=__atc;
      const {RealLines}=await import('/js/realtransit.js');
      const model=new RealLines(world.city,traffic);
      for (const url of world.city.routeFilesNear(685,-1978,1900)) model.addFile(url,await model.load(url));
      const line=model.lines.find(l=>l.ref==='3' && l.stops.some(s=>s.x===693.3 && s.z===-2002.5));
      model._budget=1;
      model._match(line);
      const spec=model._spec(line,1,line.stops.findIndex(s=>s.x===693.3 && s.z===-2002.5));
      const delta=traffic.now()-spec.t0;
      spec.key='trial-3';spec.t0+=delta;spec.tEnd+=delta;
      for(const s of spec.stops) s.hold+=delta;
      const bus=traffic.addFixed(spec);
      const start=performance.now();
      let arrived=false;
      while(performance.now()-start<18000) {
        await new Promise(requestAnimationFrame);
        if (bus.car && !arrived) {
          arrived=true;
          await setSite([695,-2007]);
          const h=world.walkY(695,-2007);
          Object.assign(trial,{eye:[695,h+1.68,-2010],aim:[687,h+1.65,-1994],fov:64});
        }
        if (trial.dwells[spec.key]?.speed<.02) break;
      }
      const call=trial.dwells[spec.key];
      const {stopRoad}=await import('/js/stop-shelters/platforms.js');
      const {bayAt}=await import('/js/streets.js');
      let gap,short;
      if (call) {
        const [x,z]=call.pos;
        const proj=stopRoad([bus.edge.road],x,z);
        const bay=bayAt(proj.road,proj.along,-proj.side);
        gap=proj.road.w/2+bay-proj.distance-bus.car.wid/2;
        short=Math.abs(proj.dx*(call.x-x)+proj.dz*(call.z-z))-bus.car.len/2;
      }
      return {call,active:!!bus.car,firstArc:spec.stops[0].arc,start:spec.startS,gap,short};
    });
    await page.screenshot({path:join(dir,'linka-3.jpg'),quality:92,timeout:30000});
    console.log('trial',report.controlled);
    assert.ok(report.controlled.call && report.controlled.gap>=0 && report.controlled.gap<1.5);
  }
  assert.deepEqual(report.errors,[]);
  report.passed=true;
} finally {
  log();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
