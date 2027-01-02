// Run from the checkout with atc-heavy. One offline Chrome guest per run.
// Usage: PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs ~/.local/bin/atc-heavy -- node --max-old-space-size=4096 tests/three-webgpu-benchmark.mjs result.json
// Pass --switch instead of a filename to check both releases via the graphics UI.
import { createServer } from 'vite';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
const file=process.argv[2];
const seed=Number(process.env.ATC_BENCH_SEED??1621);
assert.ok(Number.isInteger(seed) && seed>=0 && seed<=0xffffffff);
if(!process.env.ATC_HEAVY_SLOT || !file) throw Error('Run via atc-heavy with an output JSON path');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const cacheDir=await mkdtemp(join(tmpdir(),'atc-benchmark-'));
let server,browser,page;
const errors=[],warnings=new Set();
try {
  server=await createServer({configFile:false,root:process.cwd(),cacheDir,logLevel:'error',
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
    resolve:{alias:{three:resolve('libs/three.module.js')}},worker:{format:'es'}});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,
    args:['--enable-gpu','--mute-audio','--disable-frame-rate-limit','--disable-gpu-vsync']});
  page=await browser.newPage({viewport:{width:1920,height:1080},serviceWorkers:'block'});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,480))});
  page.on('console',m=>{
    const t=m.text().slice(0,340);
    if (/GPUValidation|Invalid ShaderModule|^WebGPU:|Uncaught|TypeError:|ReferenceError:/.test(t)) {
      if(errors.length<4) console.error(t);
      errors.push(t);
    } else if((m.type()==='warning'||m.type()==='error') && /THREE|three\.js/i.test(t) && !warnings.has(t)){
      if(warnings.size<8) console.warn(t);
      warnings.add(t);
    }
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(!u.startsWith(url) || r.request().method()!=='GET' || /\/(local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(({seed,switching})=>{
    if (switching) performance.setResourceTimingBufferSize(10000);
    // Use the same main-thread random sequence in each clean browser.
    // Streaming and worker completion order can still vary between runs.
    let state=seed;
    Math.random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,preset:'medium',
      season:'summer',weather:'clear',resScale:1,showFps:switching,volume:0,mouseLook:false,chatter:false,chatVoice:false,
      traffic:0,peds:34,police:0}));
    localStorage.setItem('atc-look','1-m01-m01');
    const live={name:'Local',choice:{mode:'single',freeroam:true,realistic:true,start:null}};
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:45,z:-176.8,heading:Math.PI/2},carry:{devPlace:'Pardubice',live}}));
    window.deviceForGame=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  },{seed,switching:file==='--switch'});
  const ready=()=>page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' &&
    deviceForGame() instanceof GPUDevice && __atc.game.mode==='play' &&
    __atc.world.ready(__atc.player.pos) && !document.getElementById('enter-overlay'),null,{timeout:145000});
  await Promise.race([new Promise((_,reject)=>page.once('pageerror',reject)),(async()=>{
    await page.goto(url+'hra.html?devmode&loanCar=off',{waitUntil:'domcontentloaded',timeout:90000});
    await ready();
  })()]);
  if (file==='--switch') {
    const {checkSwitch}=await import('./three-switch-browser.mjs');
    await checkSwitch(page,ready);
    assert.deepEqual(errors,[]);
  } else await benchmark();

  async function benchmark() {
    const setup=await page.evaluate(async()=>{
      const d=deviceForGame(), c=document.querySelector('#atc-webgpu');
      if(__atc.graphicsApi!=='webgpu' || !(d instanceof GPUDevice) || __atc.net || d.adapterInfo.isFallbackAdapter)
        throw Error('Need local hardware WebGPU');
      await d.queue.onSubmittedWorkDone();
      const T=await import('/libs/three.module.js');
      const {WorldRenderer}=await import('/js/webgpu/renderer.js');
      const clock=await import('/js/worldclock.js');
      const {settings,player,world,game,vehicles,scene}=__atc;
      if(!(scene instanceof T.Scene))throw Error('Multiple Three.js instances');
      clock.overrideTod(.55); clock.overrideSky(.55);
      Object.assign(settings,{traffic:0,peds:34,season:'summer',police:0});
      __atc.traffic.resetTrips();
      const car=vehicles.add('octavia',45,-176.8,Math.PI/2,0x2061aa);
      car.ignition='running';
      car.y=world.walkY(car.x,car.z);
      player.setInCar(car);
      game.car=car;
      let i=0,moving=false,tickAt=0;
      // Keep simulated time per rendered frame independent of throughput.
      (T.Timer ?? T.Clock).prototype.getDelta=()=>{
        tickAt=performance.now();
        const x=45-(moving ? i*.2 : 0),z=-176.8;
        Object.assign(car,{x,z,heading:Math.PI/2,speed:moving?12:0,yaw:0,y:world.walkY(x,z)});
        return 1/60;
      };
      const draw=WorldRenderer.prototype.render;
      window.sample=async(name,warm,count)=>{
        const night=name==='rain',tod=night ? .01 : .55;
        clock.overrideTod(tod);clock.overrideSky(tod);
        settings.weather=night?'rain':'clear';
        moving=false;i=0;
        const stamps=[],cpu=[],sim=[],instances=[],poses=[];
        await new Promise((done,fail)=>{
          const timer=setTimeout(()=>fail(Error('WebGPU sample stalled: '+name)),90000);
          let n=-warm;
          WorldRenderer.prototype.render=function(frame) {
            const start=performance.now();
            draw.call(this,frame);
            const end=performance.now();
            if(this.device!==d || this.canvas!==c || !c.isConnected || __atc.graphicsApi!=='webgpu' ||
               c.width!==1920 || c.height!==1080 || settings.preset!=='medium' || settings.resScale!==1 ||
               this.draws.count===0 || settings.season!=='summer' || settings.traffic!==0 || settings.peds!==34 ||
               player.inCar!==car || game.mode!=='play') {
              clearTimeout(timer);
              fail(Error('Rendering conditions changed: '+[c.width,c.height,settings.preset,settings.resScale,game.mode,player.inCar===car]));
              return;
            }
            if(n>=0) {
              if(n===0 || n===count/2 || n===count)
                poses.push({x:car.x,z:car.z,camera:frame.camera.position.toArray(),rain:frame.climate.rain,night:frame.sky.nightK});
              stamps.push(end);
              if(n>0){sim.push(start-tickAt);cpu.push(end-start);instances.push(this.draws.count);}
              moving=name!=='parked';
              i=n;
            }
            if(n++===count){clearTimeout(timer);done();}
          };
        }).finally(()=>{WorldRenderer.prototype.render=draw;moving=false;i=0;});
        await d.queue.onSubmittedWorkDone();
        if(deviceForGame()!==d || __atc.graphicsApi!=='webgpu')throw Error('WebGPU lost');
        return {stamps,cpu,sim,instances,poses,origin:performance.timeOrigin};
      };
      return {api:__atc.graphicsApi,revision:T.REVISION,adapter:[d.adapterInfo.vendor,d.adapterInfo.architecture,d.adapterInfo.description],
        size:[c.width,c.height],preset:settings.preset,scale:settings.resScale,traffic:settings.traffic,peds:settings.peds,season:settings.season};
    });
    console.log('Chrome',browser.version(),setup);
    const runs={};
    for(const name of ['parked','drive','rain']){
      const s=await page.evaluate(name=>sample(name,name==='parked'?300:150,360),name);
      const dt=s.stamps.slice(1).map((v,i)=>v-s.stamps[i]).sort((a,b)=>a-b);
      const avg=a=>a.reduce((s,n)=>s+n,0)/a.length;
      const summary={fps:1000/avg(dt),ms:avg(dt),p99:dt[Math.ceil(.99*dt.length)-1],
        over30fpsBudget:dt.filter(x=>x>1000/30).length,preRender:avg(s.sim),render:avg(s.cpu),meanInstances:avg(s.instances)};
      console.log(name,summary,JSON.stringify(s.poses));
      runs[name]={...summary,...s};
      assert.equal(dt.length,360);
      assert.ok(dt.every(v=>Number.isFinite(v) && v>0));
      for (const [i,p] of s.poses.entries()) {
        const x=name==='parked'?45:45-i*36;
        assert.ok(Math.hypot(p.x-x,p.z+176.8)<.15 && p.camera.every(Number.isFinite));
        assert.ok(name==='rain'?p.rain>.9 && p.night>.7:p.rain<.1 && p.night<.3);
      }
    }
    assert.deepEqual(errors,[]);
    await writeFile(file,JSON.stringify({seed,chrome:browser.version(),setup,runs,warnings:[...warnings]}));
  }
} catch(e) {
  if(page && !page.isClosed()) console.error(await page.evaluate(()=>document.body.innerText.slice(-650)).catch(()=>{}));
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  await rm(cacheDir,{recursive:true,force:true});
}
