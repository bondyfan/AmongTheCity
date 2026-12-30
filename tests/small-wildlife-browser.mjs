// One offline guest. Move only the observer to a loaded natural territory.
// Use atc-heavy, PLAYWRIGHT_MODULE and a directory on the capture volume.
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir=process.argv[2];
if(!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Use atc-heavy with an output directory');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE??'playwright-core');
const pond=process.argv.includes('--pond');
const walk=process.argv.includes('--walk');
const town=walk || process.argv.includes('--town');
const city=process.argv.includes('--city');
const start=pond?[-7969,-6136]:city?[2453,293]:walk?[1107,3333]:town?[1129,3363]:[92805,62101];
const errors=[],samples=[];
let server,browser,page,api;
mkdirSync(dir,{recursive:true});
try {
  server=await createServer({server:{host:'127.0.0.1',port:56918,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1088,height:612},serviceWorkers:'block'});
  page.setDefaultTimeout(28000);
  const error=s=>{if(errors.length<6) {errors.push(s.slice(0,500));console.error(errors.at(-1));}};
  page.on('pageerror',e=>error(e.stack??e.message));
  page.on('response',r=>{
    if(r.status()>=500 && r.url().startsWith(url+'js/')) {
      error('Failed module '+r.url());
      page.close().catch(()=>{});
    }
  });
  page.on('console',m=>{if(/GPUValidation|Invalid ShaderModule|WGSL reader|GPUError|error while parsing/i.test(m.text())) error(m.text());});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(url)||r.request().method()!=='GET'||u.startsWith(url+'local-assets/')) return r.abort();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    return r.continue();
  });
  await page.addInitScript(([x,z])=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts) {
      configure.call(this,opts);
      if(this.canvas.id==='atc-webgpu') {
        window.device=opts.device;
        device.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
      }
    };
    localStorage.setItem('atc-settings',JSON.stringify({preset:'high',v:2,graphicsApi:'webgpu',mouseLook:false,
      season:'summer',weather:'clear',volume:0,resScale:1,showFps:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',pose:{x,z,heading:0},
      carry:{devPlace:'Fauna',live:{name:'Test',choice:{mode:'single',freeroam:true}}}}));
  },start);
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.game.mode==='play',null,{timeout:210000});
  api=await page.evaluate(async()=>{
    const canvas=document.getElementById('atc-webgpu');
    if(__atc.graphicsApi!=='webgpu' || !canvas?.isConnected || !(window.device instanceof GPUDevice) ||
       canvas.getContext('webgpu').getConfiguration().device!==device) throw Error('Active WebGPU required');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const render=WorldRenderer.prototype.render;
    const {streetShot}=await import('/js/room-combat.js');
    window.probe={frames:0,streetShot};
    WorldRenderer.prototype.render=function(...args) {
      if(this.device!==device || this.canvas!==canvas || !canvas.isConnected || __atc.graphicsApi!=='webgpu')
        throw Error('Renderer changed');
      probe.frames++;
      return render.apply(this,args);
    };
    const {MarshAnimals}=await import('/js/water/marsh-animals/index.js');
    const update=MarshAnimals.prototype.update;
    MarshAnimals.prototype.update=function(...args) {probe.wet=this;return update.apply(this,args);};
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.54);clock.overrideSky(.54);
    const {world,player,camera}=__atc;
    const {groundRay}=await import('/js/shot-ground.js');
    probe.level=a=>{
      const {x,y,z}=a;
      const hit=groundRay(world,{x,y:y+.43,z},{x:0,y:-1,z:0},1);
      return {walk:world.walkY(x,z),wheel:world.surfaceY(x,z).y,floor:y+.43-hit?.distance,feet:y};
    };
    const fauna=world.smallWildlife,step=fauna.update;
    fauna.update=function(...args) {
      if(probe.hold) args[0]=0;
      if(probe.record) args[0]=probe.advance?1/25:0;
      step.apply(this,args);
      const a=probe.a;
      if(probe.record) {
        probe.advance=false;
        const {x,y,z}=a,t=a.path.yaw-1.29;
        probe.view=[x+.99*Math.cos(t),y+.28,z-.99*Math.sin(t),x,y+.17,z];
      }
      if(probe.jump && a.at>=a.path.d-1.17) {
        probe.jump=false;
        probe.hold=true;
        const {x,y,z}=a,t=a.path.yaw+1.24;
        probe.view=[x+2.6*Math.cos(t),y+.78,z-2.6*Math.sin(t),x,y-.55,z];
      }
      if(probe.view) {
        const [x,y,z,tx,ty,tz]=probe.view;
        camera.position.set(x,y,z);camera.near=.04;camera.updateProjectionMatrix();
        camera.lookAt(tx,ty,tz);camera.updateMatrixWorld(true);
      }
    };
    probe.animals=()=>[...fauna.live.values()].map(a=>[a.kind,a.state,a.path.end.type,a.x,a.y,a.z]);
    probe.place=(x,z)=>{
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,landT:-1,grounded:true});
      probe.view=null;
    };
    return [__atc.graphicsApi,device.adapterInfo.vendor,device.adapterInfo.architecture,__atc.settings.preset];
  });
  console.log('API',api);
  await page.waitForFunction(()=>probe.frames>15 && probe.wet);
  if(town || city) await page.waitForFunction(()=>__atc.world.smallWildlife.places()?.length>0);
  await page.addStyleTag({content:'body * {visibility:hidden!important} #atc-webgpu {visibility:visible!important}'});
  if(city) {
    await page.waitForFunction(()=>probe.frames>48 && !__atc.world.smallWildlife.job);
    const check=await page.evaluate(async()=>{
      const {world,player}=__atc;
      const {candidates,territory}=await import('/js/wildlife/small/habitat.js');
      const {chunkKey}=await import('/js/geo.js');
      const fauna=world.smallWildlife,places=fauna.places();
      const sites=candidates(player.pos,130).filter(a=>world.built.has(chunkKey(a.x,a.z)));
      return {district:'Pardubice',examined:sites.length,
        eligible:sites.filter(a=>territory(world,a.x,a.z,.01,places)==='cat').length,
        live:probe.animals().filter(a=>a[0]==='cat').length};
    });
    console.log(check);samples.push(check);
    assert.ok(check.examined>100 && !check.eligible && !check.live);
  } else {
    const kind=pond?'frog':town?'cat':'squirrel';
    const site=await page.evaluate(async ([kind,walk])=>{
      const {world,player,waterPlay}=__atc;
      if(kind==='frog') {
        const {pondSites}=await import('/js/water/pond-life.js');
        const {survey}=await import('/js/water/marsh-animals/sites.js');
        const {waters,boats}=waterPlay;
        const b=waters.bank(player.pos.x,player.pos.z,150);
        const {layer}=probe.wet;
        for(let i=0;i<32;i++) {
          const d=(i%2?1:-1)*i*3.1;
          const p=waters.bank(b.x-d*b.nz,b.z+d*b.nx,42);
          if(!p) continue;
          const x=p.x-3*p.nx,z=p.z-3*p.nz,y=world.walkY(x,z);
          const sites=pondSites(waters,{x,z},y);
          if(!sites || !Number.isFinite(y)) continue;
          const scan=survey(layer,{x,y:y+1.6,z},25,2,{}, {world,waters,boats,pond:{sites}});
          let found;
          do found=scan.next();while(!found.done);
          if(found.value.frogs.some(f=>f.pool)) {
            probe.place(x,z);
            return [x,z];
          }
        }
        return null;
      }
      const {candidates,territory,active}=await import('/js/wildlife/small/habitat.js');
      const {refuge}=await import('/js/wildlife/small/refuges.js');
      const {clearGround}=await import('/js/wildlife/habitat.js');
      const live=world.smallWildlife.live;
      const options=candidates(player.pos,kind==='cat'?245:135);
      options.sort((a,b)=>Number(live.has(b.id))-Number(live.has(a.id)));
      for(const a of options) {
        const {x,z,choice,seed}=a;
        if(!active(kind,seed,0,{rain:0}) || territory(world,x,z,choice,world.smallWildlife.places())!==kind) continue;
        a.y=world.surfaceY(x,z).y;
        a.kind=kind;
        let result;
        const gen=refuge(world,a,world.smallWildlife.grass,true);
        do result=gen.next(); while(!result.done);
        const path=live.get(a.id)?.path??result.value;
        if(walk ? !(path?.approach>3.7) : !['tree','fence','bench'].includes(path?.end.type)) continue;
        for(let i=0;i<8;i++) {
          const angle=walk?Math.PI-path.yaw+.7854*i:.7854*i;
          const u=x+6.6*Math.cos(angle),v=z+6.6*Math.sin(angle);
          if(kind==='cat' && [...live.values()].some(p=>p.kind==='cat' && p.id!==a.id && Math.hypot(u-p.x,v-p.z)<30)) continue;
          if(!clearGround(world,u,v,world.walkY(u,v),.52)) continue;
          probe.place(u,v);
          probe.id=a.id;
          return [x,z,a.id,path.end.type];
        }
      }
    },[kind,walk]);
    console.log(kind,'site',site);
    assert.ok(site);
    await page.waitForFunction(kind=>kind==='frog'?probe.wet.actors.some(f=>f?.site?.pool && f.mesh.visible && f.step===0 && !f.air):
      __atc.world.smallWildlife.live.has(probe.id),kind);
    if(walk) await checkWalk();
    else await checkEscape(kind);
  }
  assert.deepEqual(errors,[]);
} catch(e) {
  console.error(await page?.evaluate(()=>window.probe && {frames:probe.frames,animals:probe.animals(),
    pos:__atc.player.pos,pond:__atc.waterPlay.pond.sites?.edge,wet:probe.wet?.sites?.frogs.length}).catch(()=>null));
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  writeFileSync(join(dir,'report.json'),JSON.stringify({api,samples,errors},null,2));
}

async function checkWalk() {
  // Sample the local animation in fixed steps, keeping the real rig,
  // movement code, surface, spawning and active renderer.
  await page.waitForFunction(()=>{
    const a=__atc.world.smallWildlife.live.get(probe.id);
    if(a?.state!=='forage'||a.target-a.at<2.1||a.turning) return false;
    probe.a=a;
    probe.record=true;
    probe.first=probe.frames;
    return true;
  });
  await page.waitForFunction(()=>probe.frames>probe.first+55);
  for(let i=0;i<75;i++) {
    await page.evaluate(()=>{probe.advance=true;});
    await page.waitForFunction(()=>!probe.advance);
    await page.screenshot({path:join(dir,'walk-'+String(i).padStart(3,'0')+'.jpg'),quality:96});
    const sample=await page.evaluate(()=>{
      const a=probe.a;
      return {state:a.state,at:a.at,speed:a.pace,phase:a.phase,frame:probe.frames,
        cats:probe.animals().filter(p=>p[0]==='cat').length};
    });
    samples.push(sample);
    assert.ok(sample.cats===1 && sample.state==='forage');
  }
  const travelled=samples.at(-1).at-samples[0].at;
  console.log('Walk',samples.length,'frames',travelled,'metres');
  assert.ok(travelled>1.5);
}

async function checkEscape(kind) {
  const view=await page.evaluate(kind=>{
    const a=kind==='frog'?probe.wet.actors.find(f=>f?.site?.pool && f.mesh.visible && f.step===0 && !f.air):
      __atc.world.smallWildlife.live.get(probe.id);
    probe.a=a;
    const {x,y,z}=a.mesh?.position??a;
    const r=kind==='cat'?1.5:kind==='frog'?.53:.91;
    const t=kind==='frog'?a.yaw+1.05:a.path.yaw+1.12;
    probe.view=[x+r*Math.cos(t),y+r*.44,z-r*Math.sin(t),x,y+r*.11,z];
    return probe.frames;
  },kind);
  await page.waitForFunction(n=>probe.frames>n+3,view);
  await page.screenshot({path:join(dir,kind+'.jpg'),quality:93});
  const state=await page.evaluate(kind=>{
    const a=probe.a,{x,y,z}=a.mesh?.position??a;
    const before=probe.animals();
    const prior=a.alarm??a.site.alertUntil??0;
    probe.jump=a.path?.end.type==='fence' && a.at<a.path.d-1.17;
    const start=[x-2*(a.path?.dx??1),y+1.4,z-2*(a.path?.dz??0)];
    probe.streetShot({slot:2,start,end:[x,y+6,z]},__atc.footCombat);
    return {kind,before,prior,alarm:a.alarm??a.site.alertUntil,frames:probe.frames,jump:probe.jump,
      bank:kind==='frog'?[x,y,z,a.step,a.mesh.visible]:null,
      level:kind==='cat'?probe.level(a):null};
  },kind);
  console.log(state);samples.push(state);
  assert.ok(state.alarm>state.prior);
  if(state.jump) {
    await page.waitForFunction(()=>probe.hold);
    await page.screenshot({path:join(dir,'vault.jpg'),quality:93});
    assert.equal(await page.evaluate(()=>{probe.hold=false;return probe.a.y>probe.a.path.end.top;}),true);
  }
  await page.waitForFunction(kind=>kind==='frog'?probe.a.step===2 && !probe.a.mesh.visible:probe.a.state==='hide',kind);
  const escaped=await page.evaluate(kind=>{
    const a=probe.a;
    if(kind==='frog') {
      const {x,y,z}=a.mesh.position;
      probe.view=[x+.64,y+.4,z,x,y,z];
      return {submerged:!a.mesh.visible,frames:probe.frames,landing:[x,y,z],water:a.site.pool.at().water};
    }
    const {x,y,z,path}=a;
    const r=kind==='cat'?1.6:.93,t=path.yaw+(kind==='cat'?1.23:2.33);
    probe.view=[x+r*Math.cos(t),y+r*.29,z-r*Math.sin(t),x,y+r*.1,z];
    return {height:a.height,at:a.at,d:path.d,end:path.end.type,frames:probe.frames};
  },kind);
  console.log('escape',escaped);samples.push(escaped);
  if(kind==='squirrel') assert.ok(escaped.height>1);
  if(kind==='cat') assert.ok(['bench','fence'].includes(escaped.end) && escaped.at===escaped.d);
  if(kind==='frog') assert.ok(state.bank[4] && state.bank[1]>escaped.water && escaped.landing[1]<escaped.water);
  if(state.level) assert.ok(Math.abs(state.level.floor-state.level.feet)<.02);
  await page.waitForFunction(n=>probe.frames>n+2,escaped.frames);
  await page.screenshot({path:join(dir,kind+'-safe.jpg'),quality:93});
}
