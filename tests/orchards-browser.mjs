// atc-heavy -- node --max-old-space-size=3072 tests/orchards-browser.mjs <output> [slopne]
// One isolated guest and page. Region arrival starts the player in the selected orchard.
// No scenery, model matrices, weather data or streamed cells are mocked.
import { createServer } from 'vite';
import { mkdirSync,writeFileSync,mkdtempSync,rmSync } from 'node:fs';
import { join,resolve } from 'node:path';
import assert from 'node:assert/strict';
if(!process.env.ATC_HEAVY_SLOT || !process.argv[2])throw Error('Use atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const dir=resolve(process.argv[2]);
const meadowStart=process.argv[3]==='slopne';
mkdirSync(dir,{recursive:true});
const tmp=mkdtempSync(join(dir,'.orchard-vite-'));
const trace={shots:[],requests:[],errors:[]};
let server,browser,page;
async function close() {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  rmSync(tmp,{recursive:true,force:true});
}
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,async()=>{await close();process.exit(1)});
const wait=(fn,arg,timeout=50000)=>page.waitForFunction(fn,arg,{timeout});
async function arrive(x,z) {
  // Keep the player grounded during a long test jump. A drop into an
  // unloaded valley triggers a respawn before vector tiles have arrived.
  await page.evaluate(([x,z])=>__atc.world.terrain.ensure(x,z,1400),[x,z]);
  await wait(([x,z])=>__atc.world.terrain.ready(x,z),[x,z]);
  await page.evaluate(([x,z])=>{
    const {world,player}=__atc;
    probe.view=null;
    Object.assign(player.pos,{x,z});
    player.y=world.terrain.heightAt(x,z);player.vy=0;player.grounded=true;
    return world.city.ensureTiles(x,z);
  },[x,z]);
  await wait(([x,z])=>{
    const {world,player,trees}=__atc;
    const tile=Math.floor(x/4800)+','+Math.floor(z/4800);
    if(Math.hypot(player.pos.x-x,player.pos.z-z)>20)throw Error('Player left '+tile);
    return world.ready(player.pos) && trees.landscape.orchards.survey.owners.get(tile)?.ready &&
      probe.read().near>0 && probe.read().collision;
  },[x,z],90000);
}
async function shot(name,view) {
  await page.evaluate(v=>{probe.view=v;probe.frames=0},view);
  await wait(()=>probe.frames>=10);
  const info=await page.evaluate(()=>probe.read());
  console.log(name,info);
  assert(info.webgpu && info.trees>50);
  trace.shots.push({name,info});
  await page.screenshot({path:join(dir,name+'.jpg'),quality:93,timeout:35000});
  if(['jaro','leto','podzim','zima'].includes(name))
    await page.screenshot({path:join(dir,name+'-preview.jpg'),quality:52,timeout:35000});
  return info;
}
try {
  server=await createServer({cacheDir:tmp,server:{host:'127.0.0.1',port:54983,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1360,height:765},deviceScaleFactor:1});
  page.on('pageerror',err=>{trace.errors.push(err.message);console.error(err.stack?.slice(0,480))});
  page.on('console',m=>{if(/GPUValidation|WebGPU:|Invalid ShaderModule|worker chunk .*failed/i.test(m.text())){
    console.log(m.text().slice(0,400));trace.errors.push(m.text().slice(0,250));
  }});
  page.on('response',m=>{if(m.url().includes('/orchards/') && m.url().includes('/data/')){
    trace.requests.push([m.url().split('/').pop(),m.status()]);
    console.log('orchard',trace.requests.at(-1));
  }});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/'))return r.fulfill({json:{}});
    if(u.includes('/dubina-v1/'))return r.fulfill({json:{top:[],best:null}});
    if(!u.startsWith(url)||u.startsWith(url+'local-assets/')||!['GET','HEAD'].includes(r.request().method()))return r.abort();
    return r.continue();
  });
  await page.addInitScript(meadow=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    const config=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      config.call(this,opts);
      if(this.canvas.id==='atc-webgpu'){window.cityDevice=opts.device;window.cityContext=this}
    };
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'ultra',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look','1-m01-m01');
    const live={name:'Local',choice:{mode:'single',freeroam:true,realistic:true,start:null}};
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:meadow?{x:149931,z:97077,heading:.306}:{x:4477.18,z:4576.54,heading:-1.507},
      carry:{devPlace:meadow?'Slopné':'Ostřešany',live}}));
  },meadowStart);
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded',timeout:85000});
  await wait(()=>window.__atc?.game.mode==='play' && __atc.graphicsApi==='webgpu' &&
    window.cityDevice instanceof GPUDevice && __atc.world.ready(__atc.player.pos) &&
    !document.getElementById('enter-overlay'),null,230000);
  trace.device=await page.evaluate(()=>{
    const canvas=document.getElementById('atc-webgpu');
    if(__atc.graphicsApi!=='webgpu'||canvas.getContext('webgpu')!==cityContext ||
        cityContext.getConfiguration().device!==cityDevice)throw Error('WebGPU device mismatch');
    const {vendor,architecture,description}=cityDevice.adapterInfo;
    return {api:__atc.graphicsApi,vendor,architecture,description};
  });
  console.log(trace.device);
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
    const {trees,world,player}=__atc;
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const layer=trees.landscape.orchards;
    const p=window.probe={frames:0};
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame){
      if(this.device!==cityDevice || this.canvas!==cityContext.canvas)throw Error('Lost WebGPU device');
      const visible=player.mesh.visible;
      player.mesh.visible=false;
      try{const r=render.call(this,frame);p.frames++;p.renderer=this;return r}
      finally{player.mesh.visible=visible}
    };
    const update=trees.update;
    trees.update=function(camera,...args){
      if(p.drive) {
        const x=p.drive.x=Math.min(4484,p.drive.x+args[0]*15);
        p.view=[x,4576.54+(x-4477.18)*.0644,1.48,.064,.03,72];
      }
      if(p.view) {
        const [x,z,h,angle,tilt,fov]=p.view;
        const y=world.terrain.heightAt(x,z)+h;
        camera.position.set(x,y,z);
        camera.lookAt(x+Math.cos(angle)*4,y+tilt,z+Math.sin(angle)*4);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      const result=update.call(this,camera,...args);
      if(p.drive) {
        const {x,z}=camera.position;
        const n=world.trunks.near(x,z,10,undefined,[]);
        p.drive.samples.push([x,layer.count,n]);
        if(x>=4484){p.samples=p.drive.samples;p.drive=null}
      }
      return result;
    };
    p.read=()=>{
      const list=[];
      let trees=0;
      for(const group of world.built.values())for(const m of group?.children??[]) {
        if(m.userData.orchard)trees+=Object.keys(m.userData.orchard).length;
      }
      for(const m of layer.batches.values())list.push([m.name,m.count]);
      const near=[],n=world.trunks.near(player.pos.x,player.pos.z,10,undefined,near);
      const q={x:near[0],z:near[1]};
      return {webgpu:__atc.graphicsApi==='webgpu'&&cityContext.getConfiguration().device===cityDevice &&
        p.renderer?.device===cityDevice&&p.renderer.canvas.isConnected,quality:__atc.settings.preset,
        pos:[player.pos.x,player.pos.z],season:__atc.settings.season,day:layer.day,
        trees,near:layer.count,batches:list,solids:n,collision:n>0&&world.trunks.collide(q,.35),
        workerFailures:world._poolFails,frames:p.frames};
    };
    const style=document.createElement('style');
    style.textContent='body > *:not(#atc-webgpu):not(script):not(style){visibility:hidden!important}#atc-webgpu{visibility:visible!important}';
    document.head.append(style);
  });
  await wait(()=>probe.frames>15 && probe.read().near>0 && probe.read().collision,null,80000);
  if(meadowStart) {
    await wait(()=>probe.frames>=85);
    await meadowShots();
  } else await rowShots();
  assert.deepEqual(trace.errors,[]);
} catch(err) {
  console.error(await page?.evaluate(()=>({api:window.__atc?.graphicsApi,mode:window.__atc?.game.mode,
    label:document.querySelector('#enter-label')?.textContent,
    position:window.__atc?.player?.pos,probe:window.probe?.read?.()})).catch(()=>null));
  throw err;
} finally {
  await close();
  writeFileSync(join(dir,meadowStart?'slopne.json':'overeni.json'),JSON.stringify(trace,null,2));
}

async function rowShots() {
  const lane=[4477.18,4576.54,1.66,.08,.28,66];
  const closeup=[4475.6,4576.1,1.72,-1.05,1.18,43];
  const far=[4410,4608,18,-.33,-1.55,64];
  const first=await shot('leto',lane);
  assert(first.batches.some(([name,n])=>name==='orchard-bearing-wood'&&n>0));
  await shot('plody',closeup);
  await shot('rady',far);
  // Camera alone moves at 15 m/s in game time. Check both graphics and
  // collision data through the boundary of the two neighbouring chunks.
  await page.evaluate(()=>{probe.drive={x:4424,samples:[]}});
  await wait(()=>!!probe.samples,null,90000);
  trace.camera=await page.evaluate(()=>probe.samples);
  assert(trace.camera[0][0]<4440 && trace.camera.at(-1)[0]>4440);
  assert(trace.camera.every(([,trees,solids])=>trees>0 && solids>0));
  trace.walk=await page.evaluate(async()=>{
    const {player,input}=__atc,stick=input.touch,points=[];
    probe.view=null;
    const start=player.pos.x;
    try {
      input.keys.add('ShiftLeft');
      for(let i=0;i<120 && player.pos.x<start+11;i++) {
        const yaw=__atc.cam().camYaw;
        Object.assign(stick,{active:true,mx:Math.cos(yaw)-.064*Math.sin(yaw),mz:Math.sin(yaw)+.064*Math.cos(yaw)});
        await new Promise(requestAnimationFrame);
        points.push([player.pos.x,player.pos.z,probe.read().collision]);
      }
    } finally {input.keys.delete('ShiftLeft');Object.assign(stick,{active:false,mx:0,mz:0})}
    return points;
  });
  console.log('Walk',trace.walk[0],trace.walk.at(-1));
  for(const [season,day,name] of [['spring',105,'jaro'],['autumn',288,'podzim'],['winter',15,'zima']]){
    await page.evaluate(s=>{__atc.settings.season=s},season);
    await wait(d=>probe.read().day===d,day);
    const info=await shot(name,lane);
    if(season==='winter')assert.equal(info.batches.length,0);
    if(season==='spring')await shot('kvety',[4475.92,4575.02,1.9,-.97,.94,46]);
  }
  await page.evaluate(()=>{__atc.settings.season='summer'});
  await wait(()=>probe.read().day===196);
  await page.locator('#atc-set select[name=preset]').selectOption('low',{force:true});
  await wait(()=>__atc.settings.preset==='low' && __atc.world.ready(__atc.player.pos)
    && probe.read().near>0 && probe.read().collision,null,90000);
  const low=await shot('nizka',lane);
  assert(low.batches.every(([name])=>name!=='orchard-grass'));
  assert(low.batches.some(([name,n])=>name==='orchard-bearing-wood' && n>0));
  await page.locator('#atc-set select[name=preset]').selectOption('ultra',{force:true});
  await wait(()=>__atc.settings.preset==='ultra');
  await arrive(3704.85,4795);
  trace.seam=await page.evaluate(async()=>{
    const {player,input}=__atc,stick=input.touch,points=[];
    try {
      input.keys.add('ShiftLeft');
      for(let i=0;i<320 && player.pos.z<4805;i++){
        const yaw=__atc.cam().camYaw;
        Object.assign(stick,{active:true,mx:-Math.sin(yaw),mz:Math.cos(yaw)});
        await new Promise(requestAnimationFrame);
        const {pos,collision,near}=probe.read();
        points.push([...pos,collision,near]);
      }
    } finally {input.keys.delete('ShiftLeft');Object.assign(stick,{active:false,mx:0,mz:0})}
    return points;
  });
  console.log('Tile crossing',trace.seam[0],trace.seam.at(-1));
  assert(trace.seam[0][1]<4800 && trace.seam.at(-1)[1]>4800);
  assert(trace.seam.every(([,,collision,n])=>collision && n>0));
  // An actual meadow_orchard in a different data pack, at Slopné.
  await arrive(149931,97077);
  await page.evaluate(()=>{probe.frames=0});
  await wait(()=>probe.frames>80 && __atc.world.terrain.ready(149931,97077));
  await meadowShots();
  assert(trace.walk.at(-1)[0]-trace.walk[0][0]>4);
}

async function meadowShots() {
  const meadow=await shot('slopne',[149931,97077,3.8,-1.89,-.4,68]);
  assert(meadow.batches.filter(([name,n])=>name==='orchard-bearing-wood' && n>0).length>=2);
  await shot('slopne-svah',[149906,97055,8.5,.57,-1.18,68]);
  await shot('slopne-louka',[149941,97049,1.74,2.14,-.05,64]);
}
