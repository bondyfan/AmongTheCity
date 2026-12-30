// One temporary, offline WebGPU game. The guest already owns the two tools.
// Test the actual streamed patrols and controls. Schedule one civilian trip
// so the check also works at times of day with no spontaneous traffic.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const tmp=await mkdtemp(join(tmpdir(),'atc-police-parking-'));
let server,browser,page;
const errors=[];
const wait=(fn,arg,timeout=30000)=>page.waitForFunction(fn,arg,{timeout});
const use=()=>page.keyboard.press('e');
const state=()=>page.evaluate(()=>window.checkParking?.state() ?? [window.__atc?.graphicsApi,document.body.innerText.slice(0,200)]);

try {
  server=await createServer({configFile:false,root:process.cwd(),cacheDir:tmp,logLevel:'error',
    resolve:{alias:{three:resolve('libs/three.module.js')}},worker:{format:'es'},
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,300));});
  page.on('console',m=>{if(/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text())) errors.push(m.text().slice(0,240));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>r.request().url().startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort());
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,season:'summer',
      weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false,traffic:30,peds:0}));
    localStorage.setItem('atc-look','1-m01-m01');
    localStorage.setItem('atc-bag-free',JSON.stringify({trunkFinds:['theft:1:240:5:100:100:100:100']}));
    const live={name:'Local',choice:{mode:'single',freeroam:true,realistic:true,start:null}};
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:1292,z:294,heading:0},carry:{devPlace:'Pardubice',live}}));
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play',null,180000);
  console.log('GPU',await page.evaluate(async()=>{
    function active() {
      const device=document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || device.adapterInfo.isFallbackAdapter!==false)
        throw Error('Hardware WebGPU is required');
      return device;
    }
    const device=active();
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {player,game,world,parked,traffic}=__atc;
    if (__atc.net || (await import('/js/playrules.js')).relaxed) throw Error('Expected offline realistic game');
    const {isLocked}=await import('/js/carlocks.js');
    const {bodyGap,occupied}=await import('/js/traffic-clearance.js');
    const {sameLevel}=await import('/js/levelsep.js');
    const p=window.checkParking={frames:0,active,isLocked,occupied,closest:null,neighbours:new Set()};
    const draw=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if (this.device===device && frame.camera===__atc.camera) {
        p.frames++;
        for (const c of p.cars()) for (const npc of traffic.cars) {
          if (Math.hypot(npc.x-c.x,npc.z-c.z)>10 || !sameLevel(c.y,npc.y)) continue;
          p.neighbours.add(npc);
          const gap=bodyGap(c.x,c.z,c.heading,c.len,c.wid,npc.x,npc.z,npc.heading,npc.len,npc.wid);
          p.closest=Math.min(p.closest ?? Infinity,gap);
        }
      }
      return draw.call(this,frame);
    };
    const ids=new Set(['u:station:13004:3170','u:station:13137:3172','u:station:12918:3115']);
    p.cars=()=>parked.filter(c=>c.stationPatrol && ids.has(c.cid));
    p.state=()=>({frames:p.frames,api:__atc.graphicsApi,mode:game.mode,pos:player.pos,boarding:player.boarding?.phase,
      neighbours:p.neighbours.size,closest:p.closest,
      stations:[...world.stationParking.sites.values()].filter(s=>Math.abs(s.x-1292)<50 && Math.abs(s.z-317)<50)
        .map(s=>[s.id,s.spots?.filter(st=>st.clear).map(st=>st.x),s.taken,s.car?.x]),
      cars:p.cars().map(c=>[c.cid,c.x,c.z,isLocked(c),c.mesh.userData.carState.lit,c._cop?.power,
        traffic.parkedHulls?.includes(c),traffic.blockers?.some(b=>b.hull===c)]),
      driver:p.c && [game.car===p.c,p.c.ignition,p.c.theftAccess,p.c.speed,p.c.x,p.c.z],
      tools:Array.from(world.stores.bag.store.finds).filter(v=>v.startsWith('theft:')),
      hint:document.querySelector('#action-hint')?.textContent,
      screen:document.querySelector('.atc-pn-back.atc-open')?.innerText.slice(0,160)});
    p.place=(x,z)=>{
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,grounded:true});
    };
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
  }));
  await wait(()=>checkParking.frames>=10 && __atc.world.ready(__atc.player.pos) &&
    checkParking.cars().length===3,null,35000);
  const initial=await state();
  console.log('Parked',initial);
  for (const [, , , , lit,power,hull,block] of initial.cars) assert.deepEqual([lit,power,hull,block],[false,0,true,true]);
  await page.evaluate(()=>{
    const p=checkParking, t=__atc.traffic, now=t.now();
    p.active();
    const options=[];
    for (const e of t.edges) {
      if (e.road.n!=='Na Spravedlnosti' || Math.abs(e.fdx)<.97) continue;
      for (const c of p.cars()) {
        const dx=c.x-e.a.x,dz=c.z-e.a.z;
        const s=dx*e.fdx+dz*e.fdz;
        if (Math.abs(dx*e.fdz-dz*e.fdx)>6 || s<13 || s>e.len-10) continue;
        options.push({e,s,c});
      }
    }
    options.sort((a,b)=>Math.min(b.s,b.e.len-b.s)-Math.min(a.s,a.e.len-a.s));
    for (const {e,s,c} of options) {
      const startS=Math.max(2,s-23);
      const trip=t._fixed({key:'parking-pass',seed:44,kind:'octavia',t0:now,tEnd:now+120,vK:1,
        route:[{e,base:-startS,turnIn:0,turnOut:0}],startS,len:e.len-startS,stops:[],color:0x225488});
      trip.stops=null;
      t._nomTo(trip,now);
      t._attach(trip,now,t._nomPose(trip,now));
      if (!trip.car) continue;
      const npc=trip.car;
      p.pass=()=>({id:c.cid,along:(npc.x-c.x)*e.fdx+(npc.z-c.z)*e.fdz,
        seen:p.neighbours.has(npc),gap:p.closest});
      if (p.pass().along>=-6) throw Error('Expected the driver to approach the parked patrol');
      return;
    }
    throw Error('No clear approach to a patrol on Na Spravedlnosti');
  });
  await wait(()=>checkParking.pass().along>6 && checkParking.pass().seen);
  const pass=await page.evaluate(()=>checkParking.pass());
  console.log('Civilian pass',pass);
  assert.ok(pass.gap>0);
  const peaks=await page.evaluate(async()=>{
    const p=checkParking, {world,traffic}=__atc;
    const {Lock}=await import('/js/theft/lock/mechanism.js');
    const {puzzleSeed,theftTarget,tierOf}=await import('/js/theft/access.js');
    const cars=p.cars();
    for (const c of cars) {
      if (world.carHulls(c).filter(h=>h===c).length!==1 || c.mesh.userData.carState.driver!==null ||
          traffic.patrols.has(c) || !c.mesh.visible) throw Error('Unexpected patrol hull or crew');
      if (!world.collide({x:c.x,z:c.z+.4},.42,{remoteProbe:true,y:c.y}) ||
          !p.occupied(traffic,{route:[{}],ri:0,edge:{}},c.x,c.z,c.heading,4,2,c.y))
        throw Error('Missing pedestrian or vehicle collision');
    }
    // Approach the easternmost locked car to leave the departure lane free.
    const c=p.c=cars.sort((a,b)=>b.x-a.x).find(theftTarget);
    if (!c || tierOf(c)!==3) throw Error('No locked Octavia by the station');
    p.place(c.x-1.6*Math.cos(c.heading),c.z+1.6*Math.sin(c.heading));
    return new Lock({tier:3,tool:'pro',skill:1,seed:puzzleSeed(c,'lock')}).steps.map(v=>v.peak);
  });
  await wait(()=>__atc.player.grounded);
  await use();
  await wait(()=>checkParking.c._lockTried && !__atc.player.boarding);
  assert.ok(await page.evaluate(()=>__atc.traffic.parkedHulls.includes(checkParking.c) && checkParking.isLocked(checkParking.c)));
  await use();
  await wait(()=>document.querySelector('.atc-lock.atc-open'));
  await page.keyboard.press('Escape');
  await wait(()=>!document.body.dataset.panelOpen && !checkParking.c.unlocked);
  await use();
  await wait(()=>document.querySelector('.atc-lock.atc-open'));
  for (const [i,peak] of peaks.entries()) {
    await wait(i=>document.querySelector('.alk-step b')?.textContent.startsWith((i+1)+'/'),i);
    const rail=await page.locator('.alk-rail').boundingBox();
    await page.mouse.click(rail.x+rail.width*(peak+72)/144,rail.y+rail.height/2);
    await wait(()=>document.querySelector('.atc-lock')?.dataset.tone==='good');
    const b=await page.locator('.alk-action').boundingBox();
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await page.mouse.down();
    try { await wait(()=>document.querySelector('.atc-lock')?.dataset.zone==='true'); }
    finally { await page.mouse.up(); }
  }
  await wait(()=>checkParking.c.theftAccess==='open' && !document.body.dataset.panelOpen);
  await use();
  await wait(()=>__atc.game.car===checkParking.c && !__atc.player.doorAnim);
  assert.equal((await state()).driver[1],'off');
  await page.keyboard.press('f',{delay:850});
  await wait(()=>document.querySelector('.atc-start'));
  for(let i=0;i<6;i++) {
    await wait(i=>document.querySelector('.atc-start')?.dataset.zone==='true' &&
      document.querySelectorAll('.ats-ok').length===i,i);
    const pad=await page.locator('.ats-pad.ats-aim').getAttribute('data-pad');
    await page.keyboard.press(pad==='0'?'ArrowLeft':'ArrowRight');
  }
  await wait(()=>checkParking.c.ignition==='running' && checkParking.c.theftAccess==='started');
  await page.keyboard.down('w');
  try { await wait(()=>checkParking.c.speed>1.2 && checkParking.c.mesh.userData.carState.lit); }
  finally { await page.keyboard.up('w'); }
  console.log('Driving',await state());
  await page.keyboard.down('Space');
  try { await wait(()=>Math.abs(checkParking.c.speed)<.035); }
  finally { await page.keyboard.up('Space'); }
  await use();
  await wait(()=>!__atc.game.car && !__atc.player.exiting && !__atc.player.doorAnim);
  await wait(()=>__atc.parked.includes(checkParking.c) && __atc.traffic.parkedHulls.includes(checkParking.c));
  await page.evaluate(()=>checkParking.place(680,280));
  await wait(()=>checkParking.cars().length===1 && __atc.world.ready(__atc.player.pos),null,65000);
  await page.evaluate(()=>checkParking.place(1292,294));
  await wait(()=>checkParking.cars().length===3 && __atc.world.ready(__atc.player.pos),null,65000);
  assert.ok(await page.evaluate(()=>{
    const p=checkParking;
    p.active();
    return new Set(p.cars().map(c=>c.cid)).size===3 && p.cars().includes(p.c) &&
      [...__atc.vehicles.cars].filter(c=>c.cid===p.c.cid).length===1;
  }));
  const returned=await state();
  console.log('Returned',returned);
  assert.ok(returned.closest===null || returned.closest>=0);
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error(error,errors.slice(0,3));
  if (page) console.error(await state().catch(()=>null));
  process.exitCode=1;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close();
  await server?.close();
  await rm(tmp,{recursive:true,force:true});
}
