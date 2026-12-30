// One offline guest, a normal walk and then a fixed camera for direct comparison.
import { createServer } from 'vite';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const dir=process.argv[2];
if(!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run under atc-heavy with an output folder');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
let server,browser,page;
mkdirSync(dir,{recursive:true});
const run={views:[],errors:[]};
const log=()=>writeFileSync(join(dir,'webgpu.json'),JSON.stringify(run,null,2));
const wait=(fn,arg,timeout=90000)=>page.waitForFunction(fn,arg,{timeout});
async function openGame(url) {
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:810}});
  page.setDefaultTimeout(75000);
  const error=s=>{if(run.errors.length<8) {run.errors.push(s);console.error(s);log();}};
  page.on('pageerror',e=>error(e.stack?.slice(0,600)));
  page.on('console',m=>{if(/GPUValidation|WebGPU:|Invalid ShaderModule|WGSL reader|shader error/i.test(m.text())) {
    error(m.text().slice(0,1000));
    if(/WebGPU:|Invalid ShaderModule/.test(m.text())) void page.close().catch(()=>{});
  }});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if(!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,freeCharacter:{name:'Průzkum'},look:'1-m06-m06',
      money:2500,played:130,savedAt:10,pos:{x:1494.72,z:1322,h:0}}));
    const module=GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule=function(desc) {
      const shader=module.call(this,desc);
      shader.getCompilationInfo().then(info=>{
        for(const m of info.messages) if(m.type==='error') console.error('GPUValidation',m.lineNum,m.message);
      });
      return shader;
    };
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      configure.call(this,opts);
      if(this.canvas.id==='atc-webgpu') {
        window.actualGPU=opts.device;
        opts.device.lost.then(e=>console.error('GPUValidation',e.reason,e.message));
        opts.device.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
      }
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  const adapter=await page.evaluate(async()=>{
    const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
    return a && [a.info.vendor,a.info.architecture];
  });
  if(!adapter) throw Error('No WebGPU adapter before starting game');
  console.log('Adapter',adapter);
  await page.locator('.atc-welcome:enabled').click();
  await page.getByRole('button',{name:'Pokračovat, kde jsem skončil',exact:true}).click();
  console.log('Loading local game');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,210000);
  run.gpu=await page.evaluate(()=>{
    const d=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    if(!(d instanceof GPUDevice) || d!==window.actualGPU || __atc.graphicsApi!=='webgpu') throw Error('Inactive renderer');
    return {api:__atc.graphicsApi,device:d.constructor.name,vendor:d.adapterInfo.vendor,architecture:d.adapterInfo.architecture};
  });
  console.log('GPU',run.gpu); log();
  if(await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film'));
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {camera,player,world}=__atc;
    const p=window.probe={frame:0,time:await import('/js/worldclock.js')};
    p.place=(x,z)=>{
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),vy:0,speed:0,grounded:true});
    };
    p.live=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===actualGPU &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected;
    p.clock=t=>{p.time.overrideTod(t);p.time.overrideSky(t);};
    p.rows=()=>Array.from(world.cemeteries?.blocks.values() ?? []).flatMap(b=>b.rows);
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      const visible=player.mesh.visible;
      if(p.view && frame.camera===camera) {
        player.mesh.visible=false;
        camera.position.set(...p.view.eye);
        camera.lookAt(...p.view.aim);
        camera.fov=p.view.fov;
        camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      try {const result=render.call(this,frame);p.night=frame.sky.nightK; p.frame++;return result;}
      finally {player.mesh.visible=visible;}
    };
    p.clock(.61);
  });
  await wait(()=>probe.live());
}

async function shot(name,t) {
  const count=await page.evaluate(t=>{if(!probe.live())throw Error('Missing GPU');probe.clock(t);return probe.frame;},t);
  await wait(([n,t])=>probe.live() && probe.frame>n+5 && (t<.1 ? probe.night>.7 : probe.night<.2),[count,t]);
  const data=await page.evaluate(()=>{
    const {world,player}=__atc,c=world.cemeteries;
    const rows=probe.rows().filter(g=>g.form!==9);
    return {api:__atc.graphicsApi,device:probe.live(),night:probe.night,player:{...player.pos},view:probe.view,
      placed:rows.length,unique:new Set(rows.map(g=>[g.x,g.z].join())).size,lit:rows.filter(g=>g.lit).length,
      gates:probe.rows().length-rows.length,batches:c.meshes.length,instances:c.meshes.reduce((n,m)=>n+m.count,0),
      triangles:c.meshes.reduce((n,m)=>n+m.count*m.geometry.index.count/3,0)};
  });
  assert.equal(data.unique,data.placed);
  assert.ok(data.device && data.instances>0);
  run.views.push({name,...data});log();
  console.log(name,data.instances,data.batches,data.triangles,data.night);
  await page.screenshot({path:join(dir,name+'.jpg'),quality:95,timeout:24000});
}

async function visit(label,x,z) {
  console.log('Streaming',label);
  await page.evaluate(async([x,z])=>{
    if(!probe.live())throw Error('Missing GPU');
    probe.view=null;
    probe.clock(.61);
    probe.place(x,z);
    await __atc.world.city.ensureTiles(x,z);
  },[x,z]);
  await wait(([x,z])=>probe.live() && __atc.world._detail.get(Math.floor(x/120)+','+Math.floor(z/120))==='full'
    && probe.rows().some(g=>Math.hypot(g.x-x,g.z-z)<35),[x,z]);
  const frame=await page.evaluate(()=>probe.frame);
  await wait(n=>probe.live() && probe.frame>n+10 && !__atc.world.cemeteries.pending.length,frame);
  if(label==='pardubice') {
    const start=await page.evaluate(([x,z])=>{probe.place(x,z);return {...__atc.player.pos};},[x,z]);
    await page.keyboard.down('KeyW');
    try {await wait(p=>Math.hypot(__atc.player.pos.x-p.x,__atc.player.pos.z-p.z)>7,start,30000);}
    finally {await page.keyboard.up('KeyW');}
    const end=await page.evaluate(()=>({...__atc.player.pos}));
    run.walk={start,end,distance:Math.hypot(start.x-end.x,start.z-end.z)};
    console.log('walk',run.walk);log();
    await shot('chuze',.61);
    await page.addStyleTag({content:'body * {visibility:hidden!important} #atc-webgpu {visibility:visible!important}'});
  }
  await page.evaluate(([x,z,label])=>{
    const byDistance=(a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z);
    const choices=probe.rows().filter(g=>g.lit && [0,1,2,4].includes(g.form)).sort(byDistance);
    const g=probe.g=choices[0];
    if(!g)throw Error('Missing candles');
    const at=(u,v,h)=>[g.x+g.c*u-g.s*v,g.y+h,g.z+g.s*u+g.c*v];
    probe.view={eye:at(-1.36,2.38,1.69),aim:at(1.09,-2.62,.76),fov:61};
    probe.wide={eye:at(1.96,2.91,2.65),aim:at(-1.96,-3.76,.83),fov:69};
    if(label==='jezborice') {
      probe.wide={eye:[-4453,g.y+4,5520],aim:[-4476,g.y+2.6,5505],fov:73};
    }
    probe.close={eye:at(-.59,1.27,.85),aim:at(-.04,-.44,.48),fov:42};
  },[x,z,label]);
  await shot(label+'-den',.61);
  await shot(label+'-noc',.01);
  await page.evaluate(()=>probe.view=probe.wide);
  await shot(label+'-celek-noc',.01);
  await shot(label+'-celek-den',.61);
  if(label==='pardubice') {
    await page.evaluate(()=>probe.view=probe.close);
    await shot('detail-noc',.01);
    await shot('detail-plamen',.01);
    await shot('detail-den',.61);
  }
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:54974,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  await openGame(server.resolvedUrls.local[0]);
  await visit('pardubice',1494.72,1322);
  await visit('trebosice',-1638,3517);
  await visit('jezborice',-4463,5517);
  await visit('olsany',-92735,-5593);
  assert.deepEqual(run.errors,[]);
  run.complete=true;
} catch(e) {
  run.failure=String(e);
  if(page && !page.isClosed()) run.last=await page.evaluate(()=>({
    api:window.__atc?.graphicsApi,mode:window.__atc?.game?.mode,canvas:!!window.actualGPU,
    at:window.__atc?.player?.pos,night:window.probe?.night,ui:document.body.innerText.slice(0,380),
  })).catch(()=>null);
  console.error(run.last);
  throw e;
} finally {
  log();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
