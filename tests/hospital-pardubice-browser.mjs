// One private local game. No session reuse, server writes, remote assets or
// network peers. Frame the site with the running WebGPU renderer. Exercise
// the actual player and car controllers against that same streamed world.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { HOSPITAL_EXIT } from '../js/hospital-pardubice/site.js';

const dir=process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
mkdirSync(dir,{recursive:true});
const result={errors:[],shots:[]};
let server,browser,page;
const save=()=>writeFileSync(join(dir,'webgpu.json'),JSON.stringify(result,null,2));
const wait=async (fn,arg=null,timeout=120000)=>page.waitForFunction(fn,arg,{timeout});
async function shot(name,eye,target,fov) {
  const end=await page.evaluate(({eye,target,fov})=>{
    if (!active()) throw Error('Lost WebGPU');
    probe.shot={eye,target,fov};
    return probe.frame+6;
  },{eye,target,fov});
  await wait(n=>active() && probe.frame>=n,end,25000);
  await page.screenshot({path:join(dir,name+'.jpg'),quality:93,timeout:14000});
  result.shots.push({name,eye,target,fov});
  save();
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:54987,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:900},deviceScaleFactor:1});
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>{result.errors.push(e.message); console.error(e.stack?.slice(0,400));});
  page.on('console',m=>{
    if (/Invalid ShaderModule|GPUValidation|WebGPU:|worker failed|hospital-pardubice/i.test(m.text())) {
      result.errors.push(m.text().slice(0,250)); console.warn(result.errors.at(-1));
    }
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',resScale:1,graphicsApi:'webgpu',
      season:'summer',weather:'clear',mouseLook:false,volume:0,chatter:false,chatVoice:false,v:2}));
    window.active=()=>{
      const el=document.querySelector('#atc-webgpu');
      return window.__atc?.graphicsApi==='webgpu' && el?.width && el?.height &&
        el.getClientRects().length && el.getContext('webgpu') instanceof GPUCanvasContext;
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-mode.free:enabled').waitFor();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60); clock.overrideSky(.60);
  });
  await page.locator('.atc-mode.free:enabled').click();
  await wait(()=>active() && (document.querySelector('.welcome-film') || __atc.game.mode==='play') &&
    !document.getElementById('enter-overlay'),null,240000);
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await wait(()=>active() && __atc.game.mode==='play' && !document.querySelector('.welcome-film') &&
    !document.body.classList.contains('story-cinema') && __atc.career.welcomeReady());
  result.device=await page.evaluate(async({door,outside})=>{
    if (!active()) throw Error('WebGPU inactive');
    const {graphicsApi,settings,world,player,camera}=__atc;
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {driveStep}=await import('/js/vehicles.js');
    const {lotStalls}=await import('/js/parkinglots.js');
    const {point}=await import('/js/hospital-pardubice/plan.js');
    const p=window.probe={frame:0,door,outside,driveStep,lotStalls,point};
    const present=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if (p.shot) {
        const {eye,target,fov}=p.shot;
        camera.position.set(...eye); camera.lookAt(...target);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      const out=present.call(this,frame);
      p.frame++;
      return out;
    };
    await world.city.ensureTiles(door.x,door.z);
    Object.assign(player.pos,door);
    player.heading=Math.atan2(door.x-outside.x,door.z-outside.z);
    player.y=world.walkY(door.x,door.z); player.vy=0; player.grounded=true;
    const el=document.querySelector('#atc-webgpu');
    return {graphicsApi,preset:settings.preset,canvas:[el.width,el.height],at:new Date().toISOString()};
  },HOSPITAL_EXIT);
  console.log(result.device); save();
  await wait(()=>active() && probe.frame>24 && __atc.world.ready(probe.door) &&
    __atc.world.terrain.ready(probe.door.x,probe.door.z));
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  // ParkingLots ticks once per 2.5 seconds of simulated time. Wait for
  // its first sweep after the jump, independently of the 3x3 mesh gate.
  await wait(()=>active() && __atc.parked.some(c=>c._lot && Math.hypot(c.x-2364,c.z-276)<20),null,30000);
  result.site=await page.evaluate(()=>{
    if (!active()) throw Error('No active game');
    const {world,parked,player}=__atc;
    const city=world.city;
    const models=city.buildings.filter(f=>['pardubice-cup','pardubice-hospital-gate'].includes(f._lm)).map(f=>f._lm);
    const stalls=city.paved.filter(l=>l._townLot && l.o[0][1]>265 && Math.hypot(l.o[0][0]-2365,l.o[0][1]-276)<32)
      .flatMap(l=>probe.lotStalls(l)).map(({x,z})=>[x,z]);
    return {models,position:{...player.pos},y:player.y,ready:world.ready(player.pos),stalls,
      cars:parked.filter(c=>stalls.some(([x,z])=>Math.hypot(x-c.x,z-c.z)<.2)).map(c=>[c.kind,c.x,c.z])};
  });
  console.log('Site',result.site);save();
  const y=result.site.y;
  await shot('vstup',[2363.6,y+1.81,278.3],[2366.75,y+2.27,290.7],52);
  await shot('pavilon',[2341,y+8.2,246],[2367,y+13,301],55);
  await shot('parkovani',[2336.8,y+6.6,267.4],[2365,y+1.85,282.7],55);
  await shot('areal',[2322,y+71,223],[2367,y+6,303],49);
  await shot('vyjezd',[2403,y-.25,258.4],[2429,y-.36,253.4],41);
  await shot('vjezd',[2442,y-1.08,233],[2419,y-.23,242],54);
  result.walk=await page.evaluate(()=>{
    if (!active()) throw Error('WebGPU unavailable');
    const {world,player}=__atc, {door,outside}=probe;
    const dist=Math.hypot(outside.x-door.x,outside.z-door.z);
    const heading=Math.atan2(door.x-outside.x,door.z-outside.z);
    const from={...player.pos}, input={keys:new Set(),moveX:0,moveZ:-.55};
    const path=[];
    let maxError=0;
    for(let i=0;i<240;i++) {
      player.update(1/60,{input,camYaw:heading,world});
      const {x,z}=player.pos;
      const d=Math.hypot(x-door.x,z-door.z);
      maxError=Math.max(maxError,Math.abs((x-door.x)*Math.cos(heading)-(z-door.z)*Math.sin(heading)));
      if(i%12===0) path.push([x,player.y,z]);
      if(d>=dist-.025) break;
    }
    const to={...player.pos};
    return {from,to,maxError,path,grounded:player.grounded,goalError:Math.hypot(to.x-outside.x,to.z-outside.z)};
  });
  console.log('On foot',result.walk.to,result.walk.goalError);save();
  await shot('pred-vchodem',[2363.5,y+1.76,278.1],[2366.25,y+2.35,289.7],47);
  result.drives=await page.evaluate(()=>{
    if (!active()) throw Error('Lost WebGPU');
    const {vehicles,world,parked}=__atc;
    // Fixed time steps and control inputs only. No pose writes once in motion.
    function drive(route,parking=false) {
      const [x,z]=route[0];
      const car=vehicles.add('octavia',x,z,Math.atan2(x-route[1][0],z-route[1][1]),0x356fa2);
      const path=[],impacts=[];
      let distance=0,index=1;
      try {
        for(let i=0;i<1800;i++) {
          const [a,b]=route[index], d=Math.hypot(a-car.x,b-car.z);
          if(d<(index===route.length-1 ? .42 : 2.9)) {
            index++;
            if(index===route.length) break;
          }
          const target=Math.atan2(car.x-route[index][0],car.z-route[index][1]);
          const error=target-car.heading;
          const steer=-2.3*Math.atan2(Math.sin(error),Math.cos(error));
          const gas=Math.min(.59,Math.max(0,((parking?1.55:4)-car.speed)*.56));
          const bx=car.x,bz=car.z;
          probe.driveStep(car,{gas,steer,brake:false},1/60,world,parked);
          distance+=Math.hypot(car.x-bx,car.z-bz);
          if(car.impactV>.03 && impacts.length<12) impacts.push([car.x,car.z,car.impactV]);
          if (i%24===0) path.push([car.x,car.y,car.z]);
        }
        if (parking) for (let i=0;i<75;i++) {
          const bx=car.x,bz=car.z;
          probe.driveStep(car,{gas:0,steer:0,brake:true},1/60,world,parked);
          distance+=Math.hypot(car.x-bx,car.z-bz);
          if(car.impactV>.03 && impacts.length<12) impacts.push([car.x,car.z,car.impactV]);
        }
        return {distance,impacts,damage:car.damage||0,arrived:index===route.length,speed:car.speed,
          end:[car.x,car.z],waypoints:route,path};
      } finally { vehicles.remove(car); }
    }
    const bay=[15.05,17.8,20.55,12.3].find(u=>{
      const [x,z]=probe.point(u,15.1);
      return !parked.some(c=>Math.hypot(x-c.x,z-c.z)<2.6);
    });
    if (bay===undefined) throw Error('All ordinary west bays are occupied');
    return {
      parking:drive([probe.point(bay,21.2),probe.point(bay,15.1)],true),
      outbound:drive([[2351,272.1],[2384.2,265.8],[2387.7,263.2],[2400.9,260.5],[2411.1,256.3],[2444,250.8],[2448.6,250.3]]),
      inbound:drive([[2445.5,231.3],[2433.4,233.4],[2424.3,236.2],[2414.7,238],[2401.9,240],[2391.2,237.8]]),
    };
  });
  save();
  for(const [name,tr] of Object.entries(result.drives)) console.log(name,tr.arrived,tr.distance,tr.end,tr.impacts);
  assert.equal(result.site.stalls.length,12);
  assert.ok(result.site.cars.length>0);
  assert.ok(result.site.models.includes('pardubice-cup') && result.site.models.includes('pardubice-hospital-gate'));
  assert.ok(result.walk.maxError<.08 && result.walk.goalError<.08 && result.walk.grounded);
  for(const route of Object.values(result.drives)) assert.ok(route.arrived && !route.impacts.length && !route.damage);
  const {end,speed}=result.drives.parking;
  assert.ok(Math.abs(speed)<.05 && result.site.stalls.some(([x,z])=>Math.hypot(x-end[0],z-end[1])<.45));
  assert.deepEqual(result.errors,[]);
  result.passed=true;
} catch(error) {
  console.error(await page?.evaluate(()=>({api:window.__atc?.graphicsApi,active:!!window.active?.(),
    mode:window.__atc?.game?.mode,frame:window.probe?.frame,menu:document.body.innerText.slice(0,210)})).catch(()=>{}));
  throw error;
} finally {
  save();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
