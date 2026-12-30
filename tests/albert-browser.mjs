// Offline guest. Only the screenshot camera is detached. Walk through the doorway
// on W with a fixed bearing, then use the game's shelves, receipt and wallet.
// Run via atc-heavy with PLAYWRIGHT_MODULE and a fresh output directory.
import { createServer } from 'vite';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir=process.argv[2];
if(!dir || !process.env.ATC_HEAVY_SLOT)throw Error('Use atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
let server,browser,page;
mkdirSync(dir,{recursive:true});
const run={entries:[],errors:[]};
const log=()=>writeFileSync(join(dir,'webgpu.json'),JSON.stringify(run,null,2));
const wait=(fn,arg,timeout=50000)=>page.waitForFunction(fn,arg,{timeout});
async function shot(name) {
  const count=await page.evaluate(()=>probe.frame);
  await wait(n=>probe.live() && probe.frame>n+6,count);
  await page.screenshot({path:join(dir,name+'.jpg'),quality:92,timeout:18000});
}
async function openGame(url) {
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:810}});
  page.setDefaultTimeout(75000);
  const error=s=>{if (run.errors.length<10) {run.errors.push(s);console.error(s);log();}};
  page.on('pageerror',e=>error(e.stack?.slice(0,480)));
  page.on('console',m=>{if (/GPUValidation|WebGPU:|Invalid ShaderModule|WGSL reader|shader error/i.test(m.text())) error(m.text().slice(0,550));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:3497,z:-1369,h:0}}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:3497,z:-1369,heading:0},carry:{devPlace:'Pardubice',
        live:{name:'Test',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      configure.call(this,opts);
      if (this.canvas.id==='atc-webgpu') {
        window.actualGPU=opts.device;
        opts.device.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
      }
    };
  });
  page.on('response',r=>{if(r.status()>=400 && r.url().endsWith('.js'))console.warn(r.status(),r.url());});
  await page.goto(url+'?devmode&loanCar=off&region=cz',{waitUntil:'domcontentloaded'});
  console.log('Loading local game');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,135000);
  run.gpu=await page.evaluate(()=>{
    const d=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    if (__atc.net || !(d instanceof GPUDevice) || d!==window.actualGPU || __atc.graphicsApi!=='webgpu') throw Error('Inactive renderer');
    return {api:__atc.graphicsApi,device:d.constructor.name,vendor:d.adapterInfo.vendor,architecture:d.adapterInfo.architecture};
  });
  console.log('GPU',run.gpu); log();
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film'));
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {camera,player,world}=__atc;
    const p=window.probe={frame:0};
    p.place=(x,z)=>{
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),vy:0,speed:0,grounded:true});
    };
    p.live=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===actualGPU &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected;
    p.shop=()=>world.stores.list.find(r=>r.chain.id==='albert' && r.full &&
      Math.hypot(r.doorX-p.x,r.doorZ-p.z)<95);
    p.loc=()=>p.shop().full.layout.room.from(player.pos.x,player.pos.z);
    const step=player.update;
    player.update=function(dt,args) {
      if(p.goal) {
        const [tx,tz]=p.goal;
        p.bearing=Math.atan2(this.pos.x-tx,this.pos.z-tz);
      }
      return step.call(this,dt,p.bearing==null?args:{...args,camYaw:p.bearing});
    };
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      const visible=player.mesh.visible;
      if(p.view && frame.camera===camera) {
        const [x,y,z,tx,ty,tz,fov]=p.view;
        player.mesh.visible=false;
        camera.position.set(x,y,z);
        camera.lookAt(tx,ty,tz);
        camera.fov=fov;
        camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      try {return render.call(this,frame);}
      finally { p.frame++;player.mesh.visible=visible; }
    };
  });
  await wait(()=>probe.live());
  await page.addStyleTag({content:'body > :not(canvas){visibility:hidden !important} #atc-webgpu{visibility:visible !important}'})
    .then(s=>s.evaluate(n=>n.id='shot-style'));
}

async function visit(label,x,z) {
  await page.evaluate(async([x,z])=>{
    if(!probe.live())throw Error('Missing GPU');
    probe.view=null;
    probe.x=x; probe.z=z;
    await __atc.world.city.ensureTiles(x,z);
    probe.place(x,z);
    const clock=await import('/js/worldclock.js');clock.overrideTod(.53);clock.overrideSky(.53);
  },[x,z]);
  await wait(()=>probe.live() && probe.shop() && __atc.world.ready(__atc.player.pos),null,120000);
  const start=await page.evaluate(()=>probe.frame);
  await wait(n=>probe.live() && probe.frame>n+45,start);
  const rec=await page.evaluate(()=>{
    const r=probe.shop(), {site:s,full:{layout:l}}=r;
    return {door:s.door,normal:[s.nx,s.nz],base:r.base,W:l.room.W,D:l.room.D,open:r.open,
      meshes:r.fx.group.children.length,fixtures:l.fixtures.length,
      detail:r.fx.group.children.filter(m=>m.name.startsWith('Albert')).map(m=>[m.name,m.geometry.index.count/3])};
  });
  rec.label=label;
  console.log(rec);run.entries.push(rec);log();
  const views=await page.evaluate(broad=>{
    const {site:s,base,full:{layout:l}}=probe.shop(), {room, lane:{c}}=l;
    const y=base+s.floor, bk=l.fixtures.find(f=>f.t==='bakery');
    const view=([x,z],h,[a,b],k,fov)=>[x,y+h,z,a,y+k,b,fov];
    const shot=(a,b,h,ta,tb,k,fov)=>view(room.at(a,b),h,room.at(ta,tb),k,fov);
    return {
      venku:broad?view(s.dw(-4.3,7.17),2.59,s.dw(-1.1,.15),3.19,82)
        :view(s.dw(-4,14),2.35,s.dw(.3,0),3,55),
      vstup:view(s.dw(2.4,6.6),1.68,s.dw(0,0),2.28,62),
      uvnitr:shot(1,c,1.66,11,c,1.87,69),
      trznice:shot(7.42,c-1.5,1.66,13,c+.38,1.62,65),
      pecivo:shot(bk.a-3.85,bk.b+(bk.b<room.W/2?2.45:-2.45),1.59,bk.a-.35,bk.b,1.58,62),
      pokladny:shot(8.7,c+1.1,1.69,4.2,c-2,1.42,69)
    };
  },label==='podebradska');
  rec.views=views;
  for (const [k,v] of Object.entries(views)) {
    await page.evaluate(v=>{probe.view=v;probe.place(v[0],v[2]);},v);
    if(k==='venku'||k==='vstup') {
      const first=await page.evaluate(()=>probe.frame);
      await wait(n=>probe.frame>n+26,first);
    }
    await shot(label+'-'+k);
  }
  await page.evaluate(async v=>{probe.view=v;probe.place(v[0],v[2]);
    const clock=await import('/js/worldclock.js');clock.overrideTod(.965);clock.overrideSky(.965);},views.venku);
  const last=await page.evaluate(()=>probe.frame);
  await wait(n=>probe.frame>n+40 && !probe.shop()?.open,last);
  await shot(label+'-noc');
  log();
}
async function purchase() {
  await page.evaluate(async()=>{
    document.getElementById('shot-style').remove();
    const clock=await import('/js/worldclock.js');clock.overrideTod(.53);clock.overrideSky(.53);
    const {site:s}=probe.shop();
    probe.view=null;probe.bearing=Math.atan2(s.nx,s.nz);
    probe.place(...s.dw(0,2.4));
  });
  await wait(()=>probe.live() && probe.shop().doorK>.95);
  run.outside=await page.evaluate(()=>probe.loc());
  await page.keyboard.down('KeyW');
  try {await wait(()=>probe.loc()[0]>10.42,null,23000);} finally {await page.keyboard.up('KeyW');}
  run.inside=await page.evaluate(()=>probe.loc());
  console.log('Walk',run.outside,run.inside);log();
  assert.ok(run.outside[0]<0 && run.inside[0]>7);
  const use=async kind=>{
    await wait(kind=>probe.live() && (kind==='shelf'?/zboží/:/pokladna|nákup/).test(__atc.world.stores.hint()),kind,12000);
    await page.keyboard.press('KeyE');
  };
  await use('shelf');
  await page.getByRole('button',{name:'Vzít',exact:true}).first().click({timeout:8000});
  await page.keyboard.press('Escape');
  const state=()=>page.evaluate(()=>{
    const w=__atc.world.stores;
    return {bag:w.bag.count(),cart:w.cart.count(),price:w.cart.total(),money:w.d.wallet.money(),items:w.cart.list().map(i=>i.name)};
  });
  run.taken=await state();
  log();
  assert.equal(run.taken.cart,1);
  // Return to the cross aisle, turn and walk down a checkout lane.
  const route=await page.evaluate(()=>{
    const {crossA,lane,selfs}=probe.shop().full.layout;
    const [left,right]=selfs;
    const b=(left.b+right.b)/2;
    return [[crossA,lane.c],[crossA,b],[left.a,left.b+.1]];
  });
  run.walk=[];
  for(const target of route) {
    await wait(()=>__atc.player.speed<.01);
    await page.evaluate(([a,b])=>{probe.goal=probe.shop().full.layout.room.at(a,b);},target);
    await page.keyboard.down('KeyW');
    try {await wait(([a,b])=>{
      const [x,y]=probe.loc();
      return probe.live() && Math.hypot(a-x,b-y)<.48;
    },target,9500);} finally {await page.keyboard.up('KeyW');}
    await page.evaluate(()=>{probe.goal=null;});
    await wait(()=>__atc.player.speed<.01);
    run.walk.push(await page.evaluate(()=>probe.loc()));
    log();
  }
  await use('self');
  run.checkout=await page.evaluate(()=>__atc.world.stores.hint());
  const pay=page.getByRole('button',{name:/^(Zaplatit|Převzít)$/});
  await wait(()=>[...document.querySelectorAll('.atc-btn')].some(b=>!b.disabled && /^(Zaplatit|Převzít)$/.test(b.innerText)),null,10000);
  await shot('uctenka');
  await pay.click({timeout:8000});
  run.paid=await state();
  console.log('Purchase',run.taken,run.paid);log();
  assert.equal(run.paid.cart,0);assert.equal(run.paid.bag,run.taken.bag+1);
  assert.ok(Math.abs(run.taken.money-run.paid.money-run.taken.price)<.01);
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:54936,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  await openGame(server.resolvedUrls.local[0]);
  await visit('dubina',3497,-1369);
  await visit('podebradska',456,-2697);
  if(!process.argv.includes('--views-only'))await purchase();
  assert.deepEqual(run.errors,[]);
  run.complete=true;
} catch(e) {
  run.failure=String(e);
  run.last=await page?.evaluate(()=>({api:window.__atc?.graphicsApi,mode:window.__atc?.game?.mode,
    at:window.__atc?.player?.pos,hint:window.__atc?.world?.stores?.hint(),ui:document.body.innerText.slice(0,320)})).catch(()=>null);
  console.error(run.last);
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  log();
}
