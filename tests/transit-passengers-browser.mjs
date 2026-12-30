// One offline game. Use the traffic clock seam to observe a scheduled call
// on line 16. The normal city update owns every car, person and door event.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
const dir=process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
let server,browser,page;
const report={errors:[]};
await mkdir(dir,{recursive:true});
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1120,height:630}});
  page.setDefaultTimeout(75000);
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.stack?.slice(0,350));});
  page.on('console',m=>{if(/Invalid ShaderModule|GPUValidation|WebGPU:|could not be built/.test(m.text()))
    report.errors.push(m.text().slice(0,200));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u===url+'gpu-probe') return r.fulfill({contentType:'text/html',body:'<!doctype html>'});
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:true,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'MHD',realistic:true},pos:{x:980,z:-631,h:1.55}}));
    window.checkGPU=()=>{
      const canvas=document.querySelector('#atc-webgpu');
      const device=canvas?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !canvas?.clientWidth || !canvas.height ||
        !(device instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
      return device;
    };
  });
  await page.goto(url+'gpu-probe');
  assert.ok(await page.evaluate(async()=>!!await navigator.gpu?.requestAdapter()),'No WebGPU adapter');
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').waitFor();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
  });
  await page.locator('.atc-welcome').click();
  await page.locator('.fp-go:enabled').waitFor();
  console.log('profile',await page.locator('.fp-go').allTextContents());
  await page.locator('.fp-go:enabled').first().click();
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' &&
    !document.getElementById('enter-overlay') && __atc.game.mode==='play',null,{timeout:210000});
  report.api=await page.evaluate(()=>{
    const d=checkGPU();
    return {api:__atc.graphicsApi,vendor:d.adapterInfo.vendor};
  });
  console.log(report.api);
  if(await page.evaluate(()=>__atc.career.welcome()?.phase==='film' || !!document.querySelector('.welcome-film'))){
    await page.locator('.welcome-film').waitFor();
    await page.keyboard.press('Escape');
  }
  await page.waitForFunction(()=>!document.querySelector('.welcome-film') && __atc.peds?.busPassengers);
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  await page.evaluate(async()=>{
    checkGPU();
    const {player,world,camera,traffic,peds}=__atc;
    const sys=peds.busPassengers, real=sys.buses.real;
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const render=WorldRenderer.prototype.render;
    const probe=window.probe={frames:0,sys,real,traffic,log:[],shots:{},observed:new Set(),doors:new Set(),
      aboardFrames:0,duplicates:0,detached:0};
    probe.move=(x,z)=>{
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,landT:-1,grounded:true});
    };
    probe.move(980,-631);
    probe.view=(eye,aim)=>{
      camera.position.set(...eye);camera.lookAt(...aim);
      camera.fov=52;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
    };
    WorldRenderer.prototype.render=function(frame) {
      if (this.device!==checkGPU()) throw Error('Unexpected game renderer');
      const p=probe.actor??=sys.people.find(q=>q.key===probe.key && q.i===3 && q.platform);
      const car=probe.key && sys.trips.get(probe.key);
      let label;
      if (!probe.key) {
        const y=world.walkY(980,-631);
        probe.view([977.7,y+1.55,-630.1],[981.4,y+1,-627]);
        if (probe.frames>22 && sys.people.some(q=>q.sit && q.state==='wait')) label='wait';
      } else if (p && car) {
        const {x,y,z,heading:h}=car,c=Math.cos(h),s=Math.sin(h);
        const point=(u,v,w)=>[x+c*u+s*w,y+v,z-s*u+c*w];
        if (p.state==='ride' && car.speed>0) probe.move(x+c*11,z-s*11);
        const end=p.state==='exit'||p.state==='leave';
        const riding=p.state==='ride';
        if (sys.people.filter(q=>q.pid===p.pid).length!==1) probe.duplicates++;
        if (riding && car.speed>1) {
          probe.aboardFrames++;
          if (p.mesh.parent!==car.mesh.userData.body) probe.detached++;
        }
        const a=end ? 0 : riding ? -1.6 : -4.55;
        if (end) probe.view(point(3.35,1.81,4.2),point(2.2,1.25,0));
        else if (riding) probe.view(point(4.3,1.92,a-1.6),point(.65,1.64,a));
        else probe.view(point(4.1,1.83,a+4.4),point(1.65,1.32,a));
        if (p.state!==probe.prev) {
          probe.prev=p.state;
          probe.log.push({state:p.state,at:car.ai.atStop,pid:p.pid,exit:p.exit,mesh:p.mesh.uuid,
            parentIsBus:p.mesh.parent===car.mesh.userData.body,speed:car.speed,x:p.x,z:p.z,
            count:sys.people.filter(q=>q.pid===p.pid).length});
        }
        if (p.state==='board' && p.inside) label='board';
        else if (p.state==='board' && car.ai.standT>1 && Math.hypot(p.x-x,p.z-z)<5.5) label='approach';
        if (riding && p.sit===1 && car.speed>4) label='ride';
        if (p.state==='exit' && Math.hypot(p.x-x,p.z-z)>2.05) label='exit';
        if (p.state==='leave') label='leave';
      }
      for(const u of __atc.chatter._live) if(u.id?.startsWith('bus_')) probe.observed.add(u.text);
      const result=render.call(this,frame);
      if (car && this.draws.seats.crew.active.get(car.mesh.userData.carState.body)?.doors?.group.visible)
        probe.doors.add(car.ai.atStop);
      probe.frames++;
      if(label && !probe.shots[label]) probe.shots[label]=this.canvas.toDataURL('image/jpeg',.92);
      return result;
    };
  });
  await page.waitForFunction(()=>probe.frames>24 && probe.real.lines.some(l=>l.id===3839845) &&
    __atc.world.terrain.ready(974,-637) && probe.sys.people.length);
  report.natural=await page.evaluate(()=>{
    checkGPU();
    return probe.sys.people.map(p=>({ref:p.line.ref,platform:p.platform,state:p.state,sit:p.sit,
      body:p.cit.avatar?.id,action:p.outdoorEdit?.kind,x:p.x,y:p.mesh.position.y,z:p.z}));
  });
  console.log('natural',report.natural);
  await page.evaluate(()=>{checkGPU();probe.move(1140,-393);});
  await page.waitForFunction(()=>probe.sys.people.every(p=>p.platform!=='9745,-6381'));
  report.call=await page.evaluate(()=>{
    checkGPU();
    const {real,traffic,sys}=probe;
    const line=real.lines.find(l=>l.id===3839845);
    // Same service each run, including the surrounding cars at this call.
    const k=34926;
    if (!real.runs(line,k)) throw Error('Expected the scheduled line 16 departure');
    const start=real.depart(line,k)+line.N[3]+.05, base=performance.now();
    probe.key='bus:'+line.id+':'+k;
    sys.buses.clock=traffic.clock=()=>start+(performance.now()-base)/1000;
    return {key:probe.key,from:line.stops[3].n,to:line.stops[4].n,ref:line.ref};
  });
  console.log('call',report.call);
  await page.waitForFunction(()=>__atc.traffic._pool.get(probe.key)?.car,null,{timeout:25000});
  await page.evaluate(()=>{checkGPU();probe.move(979,-634);});
  await page.waitForFunction(()=>probe.actor?.state==='ride',null,{timeout:30000});
  await page.waitForFunction(()=>probe.actor?.state==='leave',null,{timeout:145000});
  await page.waitForFunction(()=>probe.shots.leave);
  assert.deepEqual(report.errors,[]);
} finally {
  if(report.api && !page.isClosed()) {
    const data=await page.evaluate(()=>{
      checkGPU();
      const p=window.probe;
      if (!p) return {};
      const t=p.traffic._pool.get(p.key);
      return {events:p.log,frames:p.frames,remarks:[...p.observed],doors:[...p.doors],shots:p.shots,
        aboardFrames:p.aboardFrames,duplicates:p.duplicates,detached:p.detached,
        last:{present:!!t,at:t?.atStop,next:t?.stand,speed:t?.car?.speed,arc:t?.sR,
          queue:p.sys.people.map(q=>[q.key,q.i,q.state,q.sit,q.platform])}};
    }).catch(()=>({}));
    for(const [name,url] of Object.entries(data.shots??{})) await writeFile(join(dir,name+'.jpg'),Buffer.from(url.split(',')[1],'base64'));
    delete data.shots;
    Object.assign(report,data);
    console.log(JSON.stringify(data));
  }
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2));
}
assert.deepEqual(report.events.map(e=>e.state),['wait','board','ride','exit','leave']);
assert.ok(report.events.every(e=>e.count===1 && e.mesh===report.events[0].mesh));
assert.ok(report.events[2].parentIsBus && report.events[3].at===1);
assert.deepEqual(report.doors,[0,1]);
assert.ok(report.aboardFrames>1 && report.duplicates===0 && report.detached===0);
