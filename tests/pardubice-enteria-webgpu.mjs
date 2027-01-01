// One local guest and one active WebGPU page. Run via atc-heavy with
// CAPTURE_DIR, optionally PLAYWRIGHT_MODULE and SHOTS (comma-separated).
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { arenaPoint } from '../js/pardubice-arena/placement.js';

const dir=process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const views={
  sukova:[1.4,137,1.72,1.1,54,9.1,31],
  prichod:[.05,113,1.77,.35,53,9.6,39],
  pruceli:[2.45,94,4.2,1.5,53,10.05,44],
  celyVstup:[1.15,87,6.65,1.45,52,9.05,57],
  predprostor:[3.35,102,1.82,.7,56,9.18,36],
  pokladny:[30,73.4,1.76,18,56,6.85,52],
  vstup:[1.55,94,1.73,2,57,9.4,49],
  obchod:[-27,70,1.74,-17,56,7.43,58],
  roh:[-35,85,1.9,-6,53,8.35,47],
  dvere:[-1,70.8,1.74,2.4,60,4.75,60],
  zapad:[-56,51,2,-39,-3,8.6,42],
  most:[-71,-41,2.08,-38,-9,9,47],
  vychod:[81,-5,2.3,40,1,7.88,55],
  sever:[32,-107,2.55,9,-59,6.52,57],
  strecha:[-85,136,104,0,-6,9,52],
  hrebeny:[-85,136,104,0,-6,9,52],
  dalkovy:[-105,265,54,0,-7,7,30],
  noc:[3.35,102,1.82,.7,56,9.18,36],
};
const wanted=process.env.SHOTS?.split(',') ?? Object.keys(views);
const report={errors:[],shots:[]};
let server,browser,page;
mkdirSync(dir,{recursive:true});
const save=()=>writeFileSync(join(dir,'enteria.json'),JSON.stringify(report,null,2));
const wait=(fn,arg,timeout=90000)=>page.waitForFunction(fn,arg,{timeout});
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:864}});
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.stack?.slice(0,400));});
  page.on('console',m=>{
    if(/GPUValidation|WebGPU:|Invalid ShaderModule|worker failed|could not be built|WGSL reader/i.test(m.text())) {
      report.errors.push(m.text().slice(0,300));console.warn(report.errors.at(-1));
    }
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(([x,z])=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'ultra',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Test Arena',realistic:true,initial:false},pos:{x,z,h:0}}));
  },arenaPoint(1,79));
  await page.goto(url+'hra?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:45000});
  console.log('Loading local game');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,210000);

  report.gpu=await page.evaluate(()=>{
    window.checkArena=()=>{
      const el=document.getElementById('atc-webgpu');
      const d=el?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !el?.getClientRects().length ||
          !(d instanceof GPUDevice) || __atc.net) throw Error('Need offline WebGPU');
      const {vendor,architecture,description,isFallbackAdapter}=d.adapterInfo;
      if (!vendor || isFallbackAdapter || /swiftshader|llvmpipe|software/i.test([vendor,architecture,description].join()))
        throw Error('Hardware GPU required');
      return d;
    };
    const d=checkArena(),{vendor,architecture,description,isFallbackAdapter}=d.adapterInfo;
    return {api:__atc.graphicsApi,device:d.constructor.name,vendor,architecture,description,isFallbackAdapter,
      preset:__atc.settings.preset,viewChunks:__atc.settings.viewChunks};
  });
  console.log(report.gpu);
  save();
  assert.equal(report.gpu.preset,'ultra');
  assert.ok(report.gpu.viewChunks>=6);
  await wait(()=>checkArena() && __atc.world.ready(__atc.player.pos) &&
    __atc.world.city.buildings.some(b=>b._lm==='pardubice-enteria-arena'));
  report.site=await page.evaluate(async()=>{
    const device=checkArena(),{world,player,camera}=__atc;
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {arenaPoint:point}=await import('/js/pardubice-arena/placement.js');
    const {overrideTod,overrideSky}=await import('/js/worldclock.js');
    const hall=world.city.buildings.find(b=>b._lm==='pardubice-enteria-arena');
    const base=world._base(hall);
    const p=window.arenaCam={frames:0,view:null,time:t=>{overrideTod(t);overrideSky(t);}};
    p.time(.53);
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if(!p.view || this.device!==device || frame.camera!==camera) return render.call(this,frame);
      const [u,v,h,a,b,y,fov]=p.view;
      const pos=camera.position.clone(),q=camera.quaternion.clone(),angle=camera.fov,visible=player.mesh.visible;
      const [x,z]=point(u,v),[tx,tz]=point(a,b);
      camera.position.set(x,world.walkY(x,z)+h,z);
      camera.lookAt(tx,base+y,tz);
      camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      p.eye=camera.position.toArray();
      player.mesh.visible=false;
      try {const result=render.call(this,frame);p.frames++;return result;}
      finally {
        player.mesh.visible=visible;
        camera.position.copy(pos);camera.quaternion.copy(q);
        camera.fov=angle;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
    };
    const hit=(u,v,h)=>{
      const [x,z]=point(u,v);
      return world.buildingHitAt(x,base+h,z)?._lm || null;
    };
    const approach=u=>{
      let level=world.walkY(...point(u,66)),step=0,hits=0;
      for (let i=0;i<=54;i++) {
        const [x,z]=point(u,66-i/10);
        const y=world.supportY(x,z,level+.55);
        if(world.collide({x,z},.38,{interior:true,yLo:y+.49,yHi:y+1.72,aboveY:y+.3})) hits++;
        step=Math.max(step,Math.abs(y-level));
        level=y;
      }
      return {u,step,hits,level};
    };
    return {base,home:hall._home,player:[player.pos.x,player.pos.z],
      approaches:[-.85,5.85,-10].map(approach),
      roof:world.roofY(...point(0,0),base+30),doors:hit(-.85,59.9,4.6),
      underCanopy:hit(-.85,63,4.6),canopy:hit(-.85,63,6.82),west:hit(-39,12,4.6)};
  });
  console.log(report.site);save();
  assert.equal(report.site.doors,'pardubice-enteria-arena');
  assert.equal(report.site.canopy,report.site.doors);
  assert.equal(report.site.underCanopy,null);
  assert.equal(report.site.west,null);
  assert.ok(Math.abs(report.site.roof-report.site.base-18.75)<.05);
  await page.addStyleTag({content:'body > :not(#atc-webgpu):not(:has(#atc-webgpu)) {visibility:hidden!important}'});
  for(const name of wanted) {
    const view=views[name];
    assert.ok(view);
    const n=await page.evaluate(({name,view})=>{
      checkArena();
      arenaCam.time(name==='noc'?.04:name==='hrebeny'?.71:.53);
      arenaCam.view=view;
      return arenaCam.frames;
    },{name,view});
    await wait(({n,name})=>checkArena() && arenaCam.frames>=n+8 &&
      (name==='noc'?__atc.sky.nightK>.9:__atc.sky.nightK<.1),{n,name},40000);
    await page.screenshot({path:join(dir,name+'.jpg'),quality:94});
    report.shots.push({name,view,...await page.evaluate(()=>({eye:arenaCam.eye,night:__atc.sky.nightK}))});
    console.log(name);save();
  }
  assert.deepEqual(report.errors,[]);
  for(const a of report.site.approaches) {
    assert.ok(a.hits===0 && a.step<.22 && Math.abs(a.level-220.85)<.05,JSON.stringify(a));
  }
} catch(e) {
  console.error(e.message);
  if (page) console.log(await page.evaluate(()=>[location.pathname,window.__atc?.graphicsApi,
    window.__atc?.game?.mode,document.body.innerText.slice(0,240)]).catch(()=>null));
  throw e;
} finally {
  save();
  await page?.close().catch(()=>{});
  await browser?.close();
  await server?.close();
}
