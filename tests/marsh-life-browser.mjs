// One offline guest page, one mesh worker. Use atc-heavy, PLAYWRIGHT_MODULE
// and an output directory. The arrival only supplies the camera location.
import { createServer } from 'vite';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const dir=process.argv[2];
if(!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with a capture directory');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
mkdirSync(dir,{recursive:true});
const errors=[],shots=[];
let device;
let browser,page,server;
const start=[-6645.57,-7275.70];
try {
  server=await createServer({server:{host:'127.0.0.1',port:55986,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1536,height:864},deviceScaleFactor:1,serviceWorkers:'block'});
  page.setDefaultTimeout(105000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,600));});
  page.on('console',m=>{
    if(/GPUValidation|WebGPU:|Invalid ShaderModule|error while parsing|GPUError/i.test(m.text()) && errors.length<10) {
      console.error(m.text().slice(0,650));errors.push(m.text().slice(0,350));
    }
  });
  page.on('response',m=>{if(m.url().includes('/wetlands/'))console.log(m.status(),m.url())});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if(!u.startsWith(url) || u.startsWith(url+'local-assets/') || r.request().method()!=='GET') return r.abort();
    return r.continue();
  });
  await page.addInitScript(([x,z])=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts) {
      configure.call(this,opts);
      if(this.canvas.id==='atc-webgpu') window.activeDevice=opts.device;
    };
    localStorage.setItem('atc-settings',JSON.stringify({preset:'ultra',v:2,graphicsApi:'webgpu',
      mouseLook:false,volume:0,showFps:false,season:'summer',weather:'clear',resScale:1}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',pose:{x,z,heading:0},
      carry:{devPlace:'Mokřady',live:{name:'Test',choice:{mode:'single',freeroam:true}}}}));
  },start);
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.game.mode==='play',null,{timeout:240000});
  device=await page.evaluate(()=>{
    const d=window.activeDevice;
    if(__atc.graphicsApi!=='webgpu'||!(d instanceof GPUDevice)||!document.getElementById('atc-webgpu')?.isConnected)
      throw Error('Active WebGPU required');
    return [__atc.graphicsApi,d.adapterInfo.vendor,d.adapterInfo.architecture,d.adapterInfo.description,__atc.settings.preset];
  });
  console.log('active',device);
  assert.equal(device.at(-1),'ultra');
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
    const {Wetlands}=await import('/js/water/wetlands.js');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {animalAt,clearance}=await import('/js/water/marsh-life/motion.js');
    const render=WorldRenderer.prototype.render,update=Wetlands.prototype.update;
    const s=window.lifeCheck={frames:0,correct:false};
    const play=__atc.waterPlay,life=play.pond.marsh;
    WorldRenderer.prototype.render=function(...args) {
      s.correct=this.device===activeDevice && this.canvas===document.getElementById('atc-webgpu') &&
        this.canvas.isConnected && __atc.graphicsApi==='webgpu';
      if(!s.correct) throw Error('WebGPU device changed');
      s.frames++;
      const result=render.apply(this,args);
      s.drawn=[...life.batches].filter(([,b])=>this.draws.blended.some(d=>d.material===b.mesh.material)).map(([k])=>k);
      return result;
    };
    Wetlands.prototype.update=function(eye,settings,c,...args) {
      s.layer=this;
      if(s.calm) c.wind=.16;
      s.wind=c.wind;
      if(s.pose) {
        const [x,y,z,tx,ty,tz]=s.pose;
        eye.set(x,y,z);
        const p=s.follow?s.point():null;
        if(p) eye.set(p.x+x-tx,p.y+y-ty,p.z+z-tz);
        __atc.camera.near=.04;
        __atc.camera.fov=s.fov||55;
        __atc.camera.updateProjectionMatrix();
        __atc.camera.lookAt(p?.x??tx,p?.y??ty,p?.z??tz);
        __atc.camera.updateMatrixWorld(true);
      }
      return update.call(this,eye,settings,c,...args);
    };
    s.read=()=>({
      frames:s.frames,active:s.correct,preset:s.layer?.preset,wind:s.wind,season:s.layer?.season,
      sites:life.sites.map(a=>[a.kind,a.x,a.q.water,a.z,a.q.depth,clearance(play,a),!!a.pond]),
      counts:Object.fromEntries([...life.batches].map(([k,b])=>[k,b.count])),
      drawn:s.drawn,pose:s.pose,
    });
    s.target=(kind,rank,dx,dy,dz,fov,follow=false)=>{
      const sites=life.sites.filter(a=>a.kind===kind && clearance(play,a)>.5);
      const site=sites[rank];
      if(!site) return false;
      const {x,z,q}=site,y=q.water+(kind==='mosquito'?.32:0);
      s.follow=follow;s.fov=fov;
      s.pose=[x+dx,y+dy,z+dz,x,y,z];
      s.point=()=>animalAt(site,0,kind==='mosquito'?life.time:life.swimTime,play.world.mappedWetlands);
      return true;
    };
  });
  await page.waitForFunction(()=>lifeCheck.correct && lifeCheck.layer?.marsh?.cells.size && lifeCheck.frames>20);
  async function stable() {
    await page.waitForFunction(n=>lifeCheck.frames>n+10 && !lifeCheck.layer.job &&
      !lifeCheck.layer.marsh?.queue.length && !lifeCheck.layer.marsh?.current,await page.evaluate(()=>lifeCheck.frames));
  }
  async function shot(name,kind=null) {
    await stable();
    const data=await page.evaluate(()=>lifeCheck.read());
    console.log(name,JSON.stringify({frames:data.frames,counts:data.counts,drawn:data.drawn}));
    assert.ok(data.active && data.preset==='ultra');
    if(kind) assert.ok(data.drawn.includes(kind),kind+' missing from WebGPU draws');
    shots.push({name,...data});
    await page.screenshot({path:join(dir,name+'.jpg'),quality:96});
  }
  await stable();
  await page.addStyleTag({content:'body * {visibility:hidden!important} #atc-webgpu {visibility:visible!important}'});
  await shot('bohdanec');
  await page.evaluate(()=>{
    __atc.player.mesh.visible=false;
    lifeCheck.pose=[-6645.57,220.77,-7275.35,-6646.3,219.35,-7276.7];
  });
  await shot('tune');
  await page.evaluate(()=>{lifeCheck.pose=[-6652,221.1,-7283,-6652,219.45,-7284];});
  await stable();
  const focus=async(name,kind,...pose)=>{
    const target=await page.evaluate(args=>lifeCheck.target(...args),[kind,...pose]);
    if(!target) return false;
    const a=await page.evaluate(()=>lifeCheck.point());
    await shot(name,kind);
    const b=await page.evaluate(()=>lifeCheck.point());
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>1e-6);
    return true;
  };
  if(await focus('ryby','fish',0,.19,.99,.69,46)) {
    await shot('plavani','fish');
    await focus('hejno','fish',0,.1,.83,.31,51);
    await focus('plotice','fish',0,.06,.37,.325,32,true);
  }
  await focus('pulci','tadpole',0,.06,.51,.29,53);
  await focus('pulec','tadpole',0,.08,.23,.09,36,true);
  await page.evaluate(()=>{lifeCheck.calm=true;});
  await stable();
  await focus('komari','mosquito',0,.14,.18,.49,47);
  await focus('komar','mosquito',0,.041,.013,.126,24,true);
  await page.evaluate(()=>{
    lifeCheck.follow=false;
    const select=document.querySelector('select[name="season"]');
    select.value='winter';select.dispatchEvent(new Event('change'));
  });
  await page.waitForFunction(()=>lifeCheck.layer?.season==='winter');
  const winter=await page.evaluate(()=>lifeCheck.read());
  assert.deepEqual(winter.sites,[]);
  assert.deepEqual(winter.counts,{});
  assert.ok(winter.active);
  console.log('winter',JSON.stringify(winter));
  assert.equal(errors.length,0);
  for(const name of ['ryby','pulci','komari']) assert.ok(shots.some(s=>s.name===name),'missing '+name);
} finally {
  if(page) console.log('last',await page.evaluate(()=>window.lifeCheck?.read?.()).catch(()=>null));
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  writeFileSync(join(dir,'report.json'),JSON.stringify({device,shots,errors},null,2));
}
