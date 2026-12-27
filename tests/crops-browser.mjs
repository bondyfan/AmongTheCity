// One local game page, with a private save and all off-site traffic blocked.
// atc-heavy -- node --max-old-space-size=3072 tests/crops-browser.mjs <dir>
import { measureWorldPass } from './crops-timing.mjs';
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir=process.argv[2];
if (!process.env.ATC_HEAVY_SLOT || !dir) throw Error('Run inside atc-heavy and supply an output directory');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
mkdirSync(dir,{recursive:true});
const result={views:[],errors:[],timings:[]};
let server,browser,page;
const save=()=>writeFileSync(join(dir,'crops.json'),JSON.stringify(result,null,2));
const wait=(fn,arg,timeout=90000)=>page.waitForFunction(fn,arg,{timeout});
try {
  server=await createServer({server:{host:'127.0.0.1',port:54887,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648},deviceScaleFactor:1});
  page.setDefaultTimeout(95000);
  page.on('pageerror',err=>{result.errors.push(err.message); console.error(err.stack?.slice(0,480))});
  page.on('console',m=>{if (/GPUValidation|WebGPU:|Invalid ShaderModule/i.test(m.text())) console.log('VALIDATION',m.text().slice(0,1000)),result.errors.push(m.text().slice(0,300))});
  await page.routeWebSocket('**/*',ws=>ws.close());
  const manifest=JSON.parse((await import('node:fs')).readFileSync('public/assets/people/manifest.json'));
  manifest.avatars=manifest.avatars.filter(a=>['m01','m07','m11','m06','f01','f03','f05','pm03'].includes(a.id));
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.endsWith('/assets/people/manifest.json'))return r.fulfill({json:manifest});
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || u.startsWith(url+'local-assets/') || r.request().method()!=='GET') return r.abort();
    return r.continue();
  });
  await page.addInitScript(measureWorldPass);
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-look-free','1-m06-m06');
    // Start near the fields south of Pardubice, with an isolated local save.
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:2380,z:5150,h:0}}));
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    const original=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      original.call(this,opts);
      if (this.canvas.id==='atc-webgpu') window.activeDevice=opts.device;
    };
  });
  page.on('console',m=>{if(/Invalid|Shader|error while parsing|GPUError/.test(m.text()))console.log(m.text().slice(0,550))});
  page.on('response',m=>{if(m.url().includes('/crops-2026/'))console.log('LPIS',m.url(),m.status());if(m.status()>=400 && m.url().includes('/js/'))console.log('failed',m.url(),m.status())});
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});


  await page.locator('.atc-mode.free:enabled,.atc-welcome:enabled').first().waitFor();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);
    clock.overrideSky(.60);
  });

  const free=page.locator('.atc-mode.free:enabled');
  if (await free.count()) {
    const picker=await free.getAttribute('aria-haspopup')==='dialog';
    await free.click();
    if (picker) {
      await page.locator('.atc-cities input').check();
      await page.getByRole('button',{name:'Pardubice',exact:true}).click();
    }
  } else {
    await page.locator('.atc-welcome:enabled').click();
    await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:120000});
  }
  console.log('starting');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && window.activeDevice instanceof GPUDevice &&
    (__atc.game.mode==='play' || document.querySelector('.welcome-film')) &&
    !document.getElementById('enter-overlay'),null,330000);
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film') && __atc.footCombat);

  console.log('WebGPU canvas ready',await page.evaluate(()=>[__atc.graphicsApi,__atc.player.pos,document.querySelector('#atc-webgpu')?.isConnected]));
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {sampleClimate}=await import('/js/climate.js');
    const {region}=await import('/js/regions.js');
    const {world,camera,player}=__atc;
    const p=window.probe={frame:0};
    const render=WorldRenderer.prototype.render;
    const {Stands}=await import('/js/webgpu/crops/stands.js');
    const update=Stands.prototype.update;
    Stands.prototype.update=function(renderer,frame,atlas,format){
      if(p.off) {
        this.count=0;this.total=0;atlas.header.fill(0);
        atlas.device.queue.writeBuffer(atlas.buffer,0,atlas.header);
        return;
      }
      const start=performance.now();
      update.call(this,renderer,frame,atlas,format);
      if(p.frame>16)p.costs?.push(performance.now()-start);
    };
    p.active=()=>{
      if(__atc.graphicsApi!=='webgpu')throw Error('WebGPU lost');
      return p.backend?.device===activeDevice &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected && __atc.game.mode==='play';
    };
    p.set=([name,x,z,day,h,delta,angle=0])=>{
      p.name=name;p.view={x,z,h,delta,angle};p.frame=0;p.times=[];p.costs=[];
      p.climate=sampleClimate(Date.UTC(2026,0,day,10),region(),{weather:'clear',season:'auto'});
    };
    p.report=()=>{const {crops:c,stands:s}=p.backend;const {x,z}=p.view;
      return {api:p.active(),name:p.name,frame:p.frame,kind:(c.read(x,z)&255)>>3,instances:s.count,tiles:c.survey.tiles.size,
        day:c.day,ready:world.terrain.ready(x,z),cache:s.cache.size,mean:p.times.length?(p.times.reduce((a,b)=>a+b)/p.times.length).toFixed(2):0};};
    WorldRenderer.prototype.render=function(frame){
      p.backend=this;
      const visible=player.mesh.visible;
      if(p.view){
        const {x,z,h,delta,angle}=p.view;
        const y=world.terrain.heightAt(x,z)+h;
        player.mesh.visible=false;
        camera.position.set(x,y,z);camera.lookAt(x+Math.sin(angle)*4,y+delta,z-Math.cos(angle)*4);
        camera.fov=65;camera.updateProjectionMatrix();camera.updateMatrixWorld();
        Object.assign(frame.climate,p.climate);
      }
      const now=performance.now();
      if(p.frame>16)p.times.push(now-p.last);
      p.last=now;
      const r=render.call(this,frame);
      player.mesh.visible=visible;
      p.frame++;
      return r;
    };
    const style=document.createElement('style');style.textContent='body > *:not(#atc-webgpu):not(script):not(style){visibility:hidden!important}#atc-webgpu{visibility:visible!important}';document.head.append(style);
  });
  await wait(()=>probe.active()&&probe.frame>=4,null,40000);
  const views=[['wheat',2380,5150,196,1.36,-.9],['tracks',2380,5150,196,2.1,-1.95],
    ['maize',2280,5420,208,1.75,-.38],['rape',2380,5710,121,1.55,-.77],
    ['poppy',2100,5110,167,1.22,-.8],['sun',1610,4200,205,1.89,-.94],['sky',2340,5910,121,155,-2.6],
    ['cut',2380,5150,232,1.55,-1.15],['jun',2377,5150,166,1.22,-1.13],
    ['spring',2380,5150,105,1.36,-1.2],['soil',2380,5150,272,1.4,-1.24],['snow',2380,5150,10,1.55,-1.1]];
  for(const view of views){
    if(view[0]==='tracks')await page.evaluate(async()=>{
      const {publishWheels}=await import('/js/offroad-contact.js');
      const c=probe.backend.crops;
      const vehicle={x:2380,y:0,heading:0};
      for(let z=5151;z>5132;z-=.12){
        vehicle.z=z;
        const wheels=[-.8,.8].flatMap(a=>[-1.2,1.2].map(b=>({x:2380+a,z:z+b,grounded:true})));
        publishWheels(vehicle,{wheels});
        c.tracks.update(vehicle,c.read,c.tread);
      }
    });
    await page.evaluate(v=>probe.set(v),view);
    await wait(()=>probe.active()&&probe.frame>30&&probe.backend.crops.survey.revision>0,null,65000);
    const info=await page.evaluate(()=>probe.report());
    console.log(info);assert(info.api);
    if(['snow','sky','soil'].includes(view[0]))assert.equal(info.instances,0);
    else assert(info.instances>0 && info.kind>0);
    result.views.push(info);save();
    await page.screenshot({path:join(dir,view[0]+'.jpg'),quality:90});
  }
  for (const disabled of [false,true,true,false,false,true,true,false]){
    await page.evaluate(({view,disabled})=>{probe.gpu=[];probe.off=disabled;probe.set(view);},{view:views[0],disabled});
    await wait(()=>probe.active()&&probe.frame>=84,null,60000);
    const sample=await page.evaluate(()=>{
      const values=probe.times.slice(-60).sort((a,b)=>a-b);
      const costs=probe.costs.slice(-60).sort((a,b)=>a-b);
      const gpu=probe.gpu.slice(-60).sort((a,b)=>a-b);
      return {enabled:!probe.off,worldPassMedian:gpu[gpu.length>>1],samples:gpu.length,mean:values.reduce((a,b)=>a+b)/values.length,
        p50:values[30],p95:values[56],updateMedian:costs[30],instances:probe.backend.stands.count,
        resolution:[probe.backend.canvas.width,probe.backend.canvas.height]};
    });
    result.timings.push(sample);console.log(sample);save();
  }
  assert.deepEqual(result.errors,[]);
} catch(err){
  console.log('diag',await page?.evaluate(()=>[window.__atc?.graphicsApi,window.__atc?.game?.mode,window.probe?.frame,window.probe?.view&&probe.report(),document.body.innerText.slice(0,245)]).catch(()=>null));throw err;
} finally {
  save();await page?.close().catch(()=>{});await browser?.close().catch(()=>{});await server?.close();
}
