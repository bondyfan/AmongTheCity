// One offline guest. Move to surveyed doors, then exercise the normal E action.
// Run via atc-heavy with PLAYWRIGHT_MODULE and a local output directory.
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

async function visit([label,id,x,z,region='cz']) {
  console.log('Streaming',label,id);
  if(label==='hranice-dilcu') {
    const result=await page.evaluate(async({id,x,z})=>{
      if(!probe.live())throw Error('Missing GPU');
      const {city}=__atc.world;
      await city.ensureTiles(x,z);
      const f=city.buildings.find(o=>o._id===id);
      const points=city.venues.filter(v=>v.t==='butcher' && Math.hypot(v.p[0][0]-x,v.p[0][1]-z)<12);
      return {id,found:!!f,units:f?._butchers?.length||0,points:points.map(v=>v.n)};
    },{id,x,z});
    run.fenced=result;
    console.log('Fenced property',result);
    assert.deepEqual(result,{id,found:true,units:0,points:['Uzenářství']});
    return;
  }
  const rec=await page.evaluate(async({id,x,z})=>{
    if(!probe.live())throw Error('Missing GPU');
    const {world}=__atc;
    probe.view=null;
    await world.city.ensureTiles(x,z);
    const f=world.city.buildings.find(o=>o._id===id);
    if(!f?._butchers)throw Error('Missing shop '+id+' '+f?.n);
    const unit=probe.unit=f._butchers[0],{door,nx,nz}=unit.e;
    probe.place(door[0]+nx*1.35,door[1]+nz*1.35);
    return {id,name:unit.name,region:unit.region,e:unit.e,host:f.n,trade:f.u};
  },{id,x,z});
  run.entries.push(rec);log();
  assert.equal(rec.region,region);
  // A far jump can evict and reload the tile between ensureTiles and the
  // first settled frame. Match its wall, not the identity of a JS object.
  await wait(()=>probe.live() && probe.display() && probe.settled().full,null,95000);
  const frame=await page.evaluate(()=>probe.frame);
  await wait(n=>probe.frame>n+18 && probe.live() && probe.display(),frame);
  await page.evaluate(()=>{
    const {door,nx,nz}=probe.unit.e;
    probe.place(door[0]+nx*1.35,door[1]+nz*1.35);
    probe.view=true;
  });
  await wait(()=>probe.atDoor() && probe.live());
  await shot(label);
  rec.entry=await page.evaluate(()=>({
    street:probe.settled(),
    hint:document.getElementById('action-hint').textContent,at:__atc.player.pos,y:__atc.player.y,
    matches:__atc.world.city.venues.filter(v=>v.t==='butcher' &&
      Math.hypot(v.p[0][0]-probe.unit.e.door[0],v.p[0][1]-probe.unit.e.door[1])<.1).length,
  }));
  console.log(rec.name,rec.entry);log();
  assert.equal(rec.entry.matches,1);
  await page.keyboard.press('KeyE');
  await wait(()=>probe.live() && probe.visit?.startsWith('Butcher / '),null,14000);
  rec.interior=await page.evaluate(()=>probe.visit);
  assert.equal(rec.interior,'Butcher / '+rec.name);
  await shot(label+'-interier');
  const z0=await page.evaluate(()=>probe.z);
  await page.keyboard.down('KeyW');
  try {await wait(()=>probe.z<-2.58,null,15000);} finally {await page.keyboard.up('KeyW');}
  rec.moved=await page.evaluate(()=>probe.z);
  assert.ok(rec.moved<z0-1.45 && rec.moved>-2.98);
  await page.keyboard.press('Escape');
  await wait(()=>probe.live() && !probe.visit && probe.atDoor());
  rec.exited=true;
  log();
}
// Start at each location so ground, roads and the neighbouring tiles have
// the same loading window as they get when continuing a local guest save.
async function openGame(url,sample) {
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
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
  await page.addInitScript(([,,x,z,to])=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x,z,h:0}}));
    if(to)sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to,from:'cz',
      pose:{x,z,heading:0},carry:{devPlace:to,live:{name:'Test',choice:{mode:'single',freeroam:true}}}}));
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      configure.call(this,opts);
      if (this.canvas.id==='atc-webgpu') {
        window.actualGPU=opts.device;
        opts.device.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
      }
    };
  },sample);
  await page.goto(url+'?devmode&loanCar=off&region='+(sample[4]||'cz'),{waitUntil:'domcontentloaded'});
  if(!sample[4])await page.locator('.atc-mode.free:enabled,.atc-welcome:enabled').first().waitFor();
  await page.evaluate(async()=>{(await import('/js/worldclock.js')).overrideTod(.59)});
  const free=page.locator('.atc-mode.free:enabled');
  if (!sample[4] && await free.count()) {
    const dialog=await free.getAttribute('aria-haspopup')==='dialog';
    await free.click();
    if (dialog) {
      await page.locator('.atc-cities input').check();
      await page.getByRole('button',{name:'Pardubice',exact:true}).click();
    }
  } else if(!sample[4]) {
    await page.locator('.atc-welcome:enabled').click();
    await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:180000});
  }
  console.log('Loading local game');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,210000);
  run.gpu=await page.evaluate(()=>{
    const d=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    if (!(d instanceof GPUDevice) || d!==window.actualGPU || __atc.graphicsApi!=='webgpu') throw Error('Inactive renderer');
    return {api:__atc.graphicsApi,device:d.constructor.name,vendor:d.adapterInfo.vendor,architecture:d.adapterInfo.architecture};
  });
  console.log('GPU',run.gpu); log();
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film'));
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {atButcher}=await import('/js/stores/butcher/street.js');
    const {chunkKey}=await import('/js/geo.js');
    const {camera,player,world,interiors:sim}=__atc;
    const p=window.probe={frame:0};
    p.settled=()=>{
      const {x,z}=player.pos;
      const key=chunkKey(x,z);
      return {ready:world.ready(player.pos),full:world._detail.get(key)==='full',stale:world._stale.has(key)};
    };
    p.display=()=>{
      if(!sim.butchers)return;
      for(const [u,model] of sim.butchers)
        if(u.e.x===p.unit.e.x && u.e.z===p.unit.e.z && u.name===p.unit.name)return model;
    };
    p.place=(x,z)=>{
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),vy:0,speed:0,grounded:true});
    };
    p.live=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===actualGPU &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected;
    p.atDoor=()=>atButcher(sim,player)?.name===p.unit?.name;
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      p.visit=frame.scene.userData?.interiorVisit?.pickup?.group?.name;
      p.z=frame.camera.position.z;
      const visible=player.mesh.visible;
      if(p.view && frame.camera===camera && !p.visit) {
        const {x,z,nx,nz}=p.unit.e;
        const y=p.display()?.group.position.y??player.y;
        player.mesh.visible=false;
        camera.position.set(x+nx*5.25+nz*.72,y+1.62,z+nz*5.25-nx*.72);
        camera.lookAt(x,y+1.61,z);
        camera.fov=52;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
      }
      try {return render.call(this,frame);}
      finally { p.frame++;player.mesh.visible=visible; }
    };
  });
  await wait(()=>probe.live());
}
try {
  const samples=[
    ['pardubice-rabbit',141558660,1263,-320],
    ['pardubice-francouz',141558297,1012,-429],
    ['kolin-novakovi',155195961,-38942,813],
    ['praha-cibulka',91228146,-95675,-5791],
    ['brno-hovezaci',3164603033,60008,92019],
    ['hranice-dilcu',1224738994,-94786,-19189],
    ['lutych-leblanc',7342978,2619.1,-145825,'be-liege'],
    ['mahe-fresh-cuts',10486685,410,-99986.4,'mahe'],
  ];
  const requested=process.argv.slice(3);
  for(const label of requested)assert.ok(samples.some(s=>s[0]===label),label);
  server=await createServer({server:{host:'127.0.0.1',port:54823,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  for(const sample of samples) {
    if(requested.length && !requested.includes(sample[0]))continue;
    await openGame(server.resolvedUrls.local[0],sample);
    await visit(sample);
    await page.close();
  }
  assert.deepEqual(run.errors,[]);
  run.complete=true;
} catch(e) {
  run.failure=String(e);
  if(page && !page.isClosed())run.last=await page.evaluate(()=>({
    api:window.__atc?.graphicsApi,mode:window.__atc?.game?.mode,canvas:!!window.actualGPU,
    at:window.__atc?.player?.pos,id:window.probe?.unit?.name,visit:window.probe?.visit,
    ui:document.body.innerText.slice(0,320),
  })).catch(()=>null);
  console.error(run.last);
  throw e;
} finally {
  log();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
