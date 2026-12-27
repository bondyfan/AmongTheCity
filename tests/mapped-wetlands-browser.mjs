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
const errors=[],shots=[],quality=[];
let device,movement,bank;
let browser,page,server;
const start=[-6645.57,-7275.70];
try {
  server=await createServer({server:{host:'127.0.0.1',port:55932,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1360,height:768},deviceScaleFactor:1,serviceWorkers:'block'});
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
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
    const {Wetlands}=await import('/js/water/wetlands.js');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const render=WorldRenderer.prototype.render,update=Wetlands.prototype.update;
    const state=window.wet={frames:0,correct:false};
    WorldRenderer.prototype.render=function(...args) {
      state.correct=this.device===activeDevice && this.canvas===document.getElementById('atc-webgpu') &&
        this.canvas.isConnected && __atc.graphicsApi==='webgpu';
      if(state.correct) state.frames++;
      return render.apply(this,args);
    };
    Wetlands.prototype.update=function(eye,...args) {
      state.layer=this;
      if(state.pose) {
        const [x,y,z,tx,ty,tz]=state.pose;
        eye.set(x,y,z);
        __atc.camera.lookAt(tx,ty,tz);
        __atc.camera.updateMatrixWorld(true);
      }
      update.call(this,eye,...args);
      if(state.trail) {
        const {player:p,world}=__atc,{x,z}=p.pos,q=world.mappedWetlands?.at(x,z);
        state.trail.push({x,z,depth:q?.depth,delta:Math.abs(p.y-q?.y),swimming:!!p.swimming});
      }
    };
    state.read=()=>{
      const {world,player:p}=__atc,{x,z}=p.pos,q=world.mappedWetlands?.at(x,z),l=state.layer;
      return {gpu:state.correct,frames:state.frames,x,z,y:p.y,grounded:p.grounded,swimming:!!p.swimming,
        bed:q?.y,water:q?.water,depth:q?.depth,contact:world.supportY(x,z,p.y+.4),
        season:l?.season,blocks:l?.marsh?.cells.size,plants:[...(l?.pools??[])].map(([k,m])=>[k,m.count]),
        queue:l?.marsh?.queue.length,preset:l?.preset,chunk:!!world.built.get(Math.floor(x/120)+','+Math.floor(z/120))};
    };
  });
  await page.waitForFunction(()=>wet.correct && wet.layer?.marsh?.cells.size && wet.frames>20);
  async function stable() {
    await page.waitForFunction(start=>wet.correct && wet.frames>start+10 && !wet.layer.job &&
      !wet.layer.marsh?.queue.length && !wet.layer.marsh?.current,await page.evaluate(()=>wet.frames));
  }
  async function shot(name,pose) {
    await page.evaluate(p=>{wet.pose=p;},pose);
    await stable();
    const data=await page.evaluate(()=>wet.read());
    console.log(name,JSON.stringify(data));
    assert.ok(data.gpu && data.blocks>0 && data.chunk && !data.swimming);
    shots.push({name,...data});
    await page.screenshot({path:join(dir,name+'.jpg'),quality:94});
  }
  await stable();
  await page.addStyleTag({content:'body * {visibility:hidden!important} #atc-webgpu {visibility:visible!important}'});
  await shot('kontakt',null);
  bank=await page.evaluate(()=>{
    const world=__atc.world;
    const samples=[];
    for(let i=0;i<42;i++) {
      const d=.05*i,x=-6634.95+.80375*d,z=-7281.55-.59499*d;
      const y=world.naturalBanks.heightAt(x,z);
      if(Number.isFinite(y)) samples.push([d,y,world.supportY(x,z,220)]);
    }
    return samples;
  });
  console.log('bank',bank);
  assert.ok(bank.length>8 && bank[0][1]-bank.at(-1)[1]>.22);
  assert.ok(bank.every(([,height,feet])=>Math.abs(height-feet)<.008));
  const player=shots.at(-1);
  assert.ok(player.depth>.04 && Math.abs(player.contact-player.bed)<.01 && Math.abs(player.y-player.bed)<.06);
  await page.evaluate(()=>{wet.trail=[];});
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(([x,z])=>Math.hypot(__atc.player.pos.x-x,__atc.player.pos.z-z)>4,start);
  } finally {await page.keyboard.up('w');}
  await shot('brodeni',null);
  movement=await page.evaluate(()=>{
    const data=wet.trail;wet.trail=null;
    return {frames:data.length,submerged:data.filter(p=>p.depth>.025).length,swimming:data.some(p=>p.swimming),
      maxError:Math.max(...data.map(p=>p.delta))};
  });
  console.log('movement',movement);
  assert.ok(movement.submerged>0 && !movement.swimming && movement.maxError<.06);
  await page.evaluate(()=>{__atc.player.mesh.visible=false;});
  await shot('breh',[-6645.7,220.73,-7270.9,-6652,219.45,-7276.6]);
  await shot('okrehek',[-6645.27,220.56,-7275.25,-6646.3,219.35,-7276.7]);
  await shot('rakosi',[-6645.15,220.14,-7275.9,-6652,219.8,-7275.1]);
  await shot('tune',[-6655,225.9,-7257,-6644,219.3,-7282]);
  const shore=[-6629,220.38,-7279,-6635,219.08,-7283];
  await shot('svah',shore);
  await shot('prehled',[-6666,249,-7249,-6664,219,-7302]);
  await page.evaluate(()=>{
    const select=document.querySelector('select[name="season"]');
    select.value='winter';select.dispatchEvent(new Event('change'));
  });
  await page.waitForFunction(()=>wet.layer?.season==='winter');
  await shot('zima',[-6645.7,220.73,-7270.9,-6652,219.45,-7276.6]);
  await shot('svah-zima',shore);
  assert.ok(shots.at(-1).plants.every(([k,n])=>!['duckweed','pad'].includes(k)||!n));
  for(const preset of ['high','medium','low']) {
    await page.evaluate(preset=>{
      const select=document.querySelector('select[name="preset"]');
      select.value=preset;select.dispatchEvent(new Event('change'));
    },preset);
    await page.waitForFunction(v=>wet.layer.preset===v,preset);
    await stable();
    const q=await page.evaluate(()=>wet.read());
    quality.push(q);
    if(preset==='low') await shot('svah-low',shore);
    assert.ok(q.gpu && q.blocks>0 && q.preset===preset && !q.swimming);
    assert.ok(Math.abs(q.contact-q.bed)<.002 && Math.abs(q.depth-shots.at(-1).depth)<.002);
  }
  assert.equal(errors.length,0);
} finally {
  if(page) console.log('last',await page.evaluate(()=>window.wet?.read?.()).catch(()=>null));
  await page?.close().catch(()=>{});
  await browser?.close();
  await server?.close();
  writeFileSync(join(dir,'report.json'),JSON.stringify({device,movement,bank,shots,quality,errors},null,2));
}
