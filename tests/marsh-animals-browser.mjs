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
let clearance;
let device;
let browser,page,server;
const start=[-6645.57,-7275.70];
try {
  server=await createServer({server:{host:'127.0.0.1',port:55967,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1408,height:792},deviceScaleFactor:1,serviceWorkers:'block'});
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
    clock.overrideTod(.62);clock.overrideSky(.62);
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
        __atc.camera.near=.04;
        __atc.camera.updateProjectionMatrix();
        __atc.camera.lookAt(tx,ty,tz);
        __atc.camera.updateMatrixWorld(true);
      }
      update.call(this,eye,...args);
    };
    const {MarshAnimals}=await import('/js/water/marsh-animals/index.js');
    const animate=MarshAnimals.prototype.update;
    MarshAnimals.prototype.update=function(eye,climate,night,dt,player) {
      state.animals=this;
      animate.call(this,eye,climate,night,state.hold?0:state.seek?Math.min(dt,.035):dt,player);
      const frog=this.actors[state.frog];
      if(frog?.mesh.visible && state.seek && (frog.air || frog.step===1)) {
        const m=frog.mesh,v=m.position.clone();
        m.updateMatrixWorld(true);
        state.clearance??={air:1,bank:1};
        const key=frog.air?'air':'bank';
        for(let i=0;i<m.geometry.attributes.position.count;i+=9) {
          m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld);
          const ground=this.layer.marsh.at(v.x,v.z);
          if(ground) state.clearance[key]=Math.min(state.clearance[key],v.y-ground.y);
        }
      }
      if(frog && state.seek && state.seek(frog)) {state.hold=true;state.seek=null;}
    };
    state.read=()=>({
      frames:state.frames,gpu:state.correct,blocks:state.layer?.marsh?.cells.size,
      season:state.layer?.season,preset:state.layer?.preset,animals:state.animals?.actors.map(a=>a&&({
        name:a.mesh.name,visible:a.mesh.visible,position:a.mesh.position.toArray(),air:a.air,step:a.step,
        ripples:a.contact.visible,water:state.layer.marsh?.at(a.mesh.position.x,a.mesh.position.z)?.water,
      })),
    });
  });
  assert.equal(device.at(-1),'ultra');
  await page.waitForFunction(()=>wet.correct && wet.layer?.marsh?.cells.size && wet.frames>20);
  async function stable() {
    await page.waitForFunction(start=>wet.correct && wet.frames>start+6 && !wet.layer.job &&
      !wet.layer.marsh?.queue.length && !wet.layer.marsh?.current && !wet.animals?.job,await page.evaluate(()=>wet.frames));
  }
  async function shot(name,position) {
    await page.evaluate(p=>{wet.pose=p;},position);
    await stable();
    const data=await page.evaluate(()=>wet.read());
    console.log(name,JSON.stringify(data));
    assert.ok(data.gpu && data.blocks>0 && data.preset==='ultra');
    shots.push({name,...data});
    await page.screenshot({path:join(dir,name+'.jpg'),quality:95});
    return data;
  }
  await stable();
  await page.addStyleTag({content:'body * {visibility:hidden!important} #atc-webgpu {visibility:visible!important}'});
  const sites=await page.evaluate(()=>{
    wet.hold=true;
    __atc.player.mesh.visible=false;
    return wet.animals.sites;
  });
  console.log('sites',JSON.stringify(sites));
  assert.ok(sites.pond && sites.frogs.length>0);
  const close=async(i,r,h,side)=>page.evaluate(([i,r,h,side])=>{
    const mesh=wet.animals.actors[i].mesh,{x,y,z}=mesh.position;
    const a=mesh.rotation.y+side;
    return [x+r*Math.cos(a),y+h,z-r*Math.sin(a),x,y+(i<2?.112:.029),z];
  },[i,r,h,side]);
  const pair=await page.evaluate(()=>{
    const [a,b]=wet.animals.actors.map(m=>m?.mesh.position);
    const x=(a.x+b.x)/2,z=(a.z+b.z)/2,y=(a.y+b.y)/2;
    const dx=b.x-a.x,dz=b.z-a.z;
    return [x-1.08*dz,y+.6,z+1.08*dx,x,y+.095,z];
  });
  const scene=await shot('kachny',pair);
  for(const bird of scene.animals.slice(0,2)) assert.ok(bird.visible && Math.abs(bird.position[1]-bird.water)<.005);
  await shot('kacer',await close(0,.71,.26,1.14));
  await shot('kachna',await close(1,.73,.32,-1.23));
  const index=await page.evaluate(()=>{
    const p=__atc.player.pos;
    const i=wet.animals.sites.frogs.findIndex(f=>Math.hypot(f.x-p.x,f.z-p.z)>2.3);
    return wet.frog=2+Math.max(i,0);
  });
  async function phase(name) {
    await page.evaluate(name=>{
      wet.seek=a=>name==='bank'?a.step===1 && a.age>.48 && !a.air:
        name==='air'?a.step===1 && a.air>.147:a.step===2 && a.splash>.65;
      wet.hold=false;
    },name);
    await page.waitForFunction(()=>wet.hold);
  }
  await phase('bank');
  const shore=await shot('zaba',await close(index,.25,.112,1.23));
  assert.ok(shore.animals[index].visible && !shore.animals[index].air && shore.animals[index].step===1);
  await phase('air');
  const jump=await shot('skok',await close(index,.39,.148,-1.15));
  assert.ok(jump.animals[index].air && jump.animals[index].position[1]>jump.animals[index].water+.06);
  await phase('water');
  const splash=await shot('ponor',await close(index,.44,.28,1.21));
  assert.ok(splash.animals[index].ripples);
  clearance=await page.evaluate(()=>wet.clearance);
  console.log('frog clearance (m)',clearance);
  await page.evaluate(()=>{
    wet.hold=false;
    const select=document.querySelector('select[name="season"]');
    select.value='winter';select.dispatchEvent(new Event('change'));
  });
  await page.waitForFunction(()=>wet.layer?.season==='winter' && !wet.animals.actors.length);
  assert.equal(errors.length,0);
  console.log('winter clear, no WebGPU errors');
} finally {
  if(page) console.log('last',await page.evaluate(()=>window.wet?.read?.()).catch(()=>null));
  try {await page?.close().catch(()=>{});await browser?.close();}
  finally {await server?.close();}
  writeFileSync(join(dir,'report.json'),JSON.stringify({device,shots,clearance,errors},null,2));
}
