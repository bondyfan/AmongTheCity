// One local game page, with a temporary single-player arrival on the Labe.
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
const { CAPTURE_DIR:dir, PLAYWRIGHT_MODULE, ATC_HEAVY_SLOT }=process.env;
if (!dir || !ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const { chromium }=await import(PLAYWRIGHT_MODULE || 'playwright-core');
const report={errors:[]};
let server,browser,page;
mkdirSync(dir,{recursive:true});
try {
  server=await createServer({server:{host:'127.0.0.1',port:55329,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1360,height:816},deviceScaleFactor:1});
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.stack?.slice(0,320));});
  page.on('console',m=>{if (/GPUValidation|WebGPU:|worker failed|Invalid ShaderModule/i.test(m.text())) {
    report.errors.push(m.text().slice(0,280));console.warn(report.errors.at(-1));
  }});
  await page.routeWebSocket(u=>u.host!==new URL(url).host,ws=>ws.close());
  await page.route('**/*',r=>{
    const req=r.request(),u=req.url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    return u.startsWith(url) && ['GET','HEAD'].includes(req.method()) ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'ultra',resScale:1,v:2,graphicsApi:'webgpu',
      volume:0,season:'summer',weather:'clear',mouseLook:false,chatter:false,chatVoice:false}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      // Start a few metres beside the footpath so the free-play car
      // parks behind the walker, away from the head of the gangway.
      pose:{x:968,z:-1108,heading:-2.34},carry:{devPlace:'Pardubice, Labe',live:{name:'Host',choice:{
        mode:'single',freeroam:true,realistic:true,start:null}}}}));
    window.activeGPU=()=>{
      const el=document.getElementById('atc-webgpu');
      if (window.__atc?.graphicsApi!=='webgpu' || !el?.getClientRects().length) return false;
      const ctx=el.getContext('webgpu'), device=ctx?.getConfiguration()?.device;
      return ctx instanceof GPUCanvasContext && device instanceof GPUDevice && device;
    };
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.game.mode==='play' && !!activeGPU(),null,{timeout:160000});
  report.gpu=await page.evaluate(()=>{
    const {vendor,architecture,description}=activeGPU().adapterInfo;
    return {api:__atc.graphicsApi,preset:__atc.settings.preset,device:[vendor,architecture,description]};
  });
  console.log(report.gpu);
  await page.waitForFunction(()=>activeGPU() && __atc.world.ready(__atc.player.pos) &&
    __atc.world.piers.live.has('w1065844123'),null,{timeout:60000});
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {player,camera,world}=__atc;
    const pier=world.piers.live.get('w1065844123');
    const {bank}=pier.deck.rec;
    const t=window.probe={frames:0,steps:0,onDeck:0,error:0,
      landingStep:world.piers.floor(...bank)-world.terrain.heightAt(...bank)};
    t.y=world.piers.floor(970,-1120);
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if (this.device!==activeGPU()) throw Error('Lost WebGPU');
      if (t.shot) {
        const [x,y,z,a,b,c,fov]=t.shot;
        camera.position.set(x,y+t.y,z);camera.lookAt(a,b+t.y,c);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      t.frames++;
      return render.call(this,frame);
    };
    // Supply stick input only. Movement, step height, swimming and collision
    // are still handled by the real player and the game loop.
    const update=player.update;
    player.update=function(dt,state) {
      if (!t.goals?.length) return update.call(this,dt,state);
      const [x,z]=t.goals[0], dx=this.pos.x-x,dz=this.pos.z-z;
      const len=Math.hypot(dx,dz);
      if (len<.19) t.goals.shift();
      update.call(this,dt,{...state,camYaw:Math.atan2(dx,dz),
        input:{keys:new Set(),moveX:0,moveZ:len<.19?0:-Math.min(.78,Math.max(.24,len))}});
      t.steps++;
      const top=world.piers.floor(this.pos.x,this.pos.z);
      if (Number.isFinite(top)) {t.onDeck++;t.error=Math.max(t.error,Math.abs(top-this.y));}
    };
  });
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  const sample=async()=>page.evaluate(()=>{
    const {player:p,world,waterPlay}=__atc;
    return {x:p.pos.x,z:p.pos.z,y:p.y,swim:!!waterPlay.swim,grounded:p.grounded,
      floor:world.piers.floor(p.pos.x,p.pos.z),worker:world.pool?.answered,probe};
  });
  const shot=async(name,eye)=>{
    const start=await page.evaluate(eye=>{probe.shot=eye;return probe.frames;},eye);
    await page.waitForFunction(n=>activeGPU() && probe.frames>n+5,start);
    await page.screenshot({path:join(dir,name+'.jpg'),quality:93});
    report[name]=await sample();
    console.log(name,report[name]);
  };
  await page.waitForFunction(()=>probe.frames>36);
  const walk=async goals=>{
    await page.evaluate(goals=>probe.goals=goals,goals);
    await page.waitForFunction(()=>activeGPU() && (!probe.goals.length || __atc.player.swimming),null,{timeout:45000});
  };
  await walk([[973,-1111.66]]);
  await shot('breh',[952,7,-1124,968,.16,-1118,46]);
  assert.ok(report.breh.probe.landingStep>0 && report.breh.probe.landingStep<.35);
  await walk([[970.5,-1113.86],[966.91,-1117.02],[970,-1120]]);
  await shot('paluba',[962,2.7,-1120.9,969.5,.84,-1119,47]);
  assert.ok(report.paluba.grounded && !report.paluba.swim && report.paluba.probe.onDeck>10);
  assert.ok(Math.abs(report.paluba.floor-report.paluba.y)<.05);
  assert.ok(report.paluba.probe.error<.16,'Drop between the path and the pier');
  await walk([[975.7,-1126.9]]);
  await shot('konec',[971,1.3,-1121.8,975.9,.56,-1127.2,49]);
  assert.ok(report.konec.grounded && !report.konec.swim && Math.abs(report.konec.floor-report.konec.y)<.05);
  await walk([[978.4,-1130.5]]);
  await page.waitForFunction(()=>activeGPU() && __atc.player.swimming,null,{timeout:5000});
  report.swim=await sample();
  console.log(report.swim);
  assert.deepEqual(report.errors,[]);
} catch (error) {
  console.error(await page?.evaluate(()=>({api:window.__atc?.graphicsApi,mode:window.__atc?.game?.mode,
    pos:window.__atc?.player?.pos,probe:window.probe,swim:window.__atc?.player?.swimming,
    text:document.body.innerText.slice(0,160)})).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2));
}
