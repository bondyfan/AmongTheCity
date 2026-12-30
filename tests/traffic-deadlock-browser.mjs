// Run through atc-heavy. One offline guest in the real WebGPU game.
// Stage the poses once, then let the ordinary game loop drive both vehicles.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:960,height:540},serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.message);});
  page.on('console',m=>{if (/GPUValidation|Invalid ShaderModule/.test(m.text())) errors.push(m.text());});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',v:2,resScale:1,graphicsApi:'webgpu',
      season:'summer',weather:'clear',traffic:0,peds:0,police:0,volume:0,mouseLook:false,chatter:false}));
    localStorage.setItem('atc-look','1-m01-m01');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:611,z:-258.8,heading:-Math.PI/2},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.gameDevice=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && gameDevice() &&
    __atc.game.mode==='play' && __atc.world.ready(__atc.player.pos),null,{timeout:145000});
  const device=await page.evaluate(async()=>{
    const d=gameDevice();
    await d.queue.onSubmittedWorkDone();
    return {api:__atc.graphicsApi,vendor:d.adapterInfo?.vendor,chip:d.adapterInfo?.architecture,online:!!__atc.net};
  });
  console.log(device);
  assert.ok(device.api==='webgpu' && device.vendor && !device.online);
  const result=await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {laneAt}=await import('/js/ailane.js');
    const {bodyGap}=await import('/js/traffic-clearance.js');
    const {kindOf}=await import('/js/vehicles.js');
    const {traffic:t,player,vehicles,camera}=__atc;
    const d=gameDevice();
    const at=(e,s)=>laneAt([{e,base:0}],0,0,s,0,{});
    const edge=t.edges.filter(e=>!e.mw && e.twin && !e.road.br && !t.kerbOf?.(e.road) && e.road.w>=6.9 &&
      e.len>117 && Math.hypot(e.mx-player.pos.x,e.mz-player.pos.z)<190 &&
      Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z)>e.len*.996)
      .sort((a,b)=>Math.hypot(a.mx-621,a.mz+252.7,a.len-129)-Math.hypot(b.mx-621,b.mz+252.7,b.len-129))
      .find(e=>{
        const q=at(e,e.len/2);
        return Math.abs((player.pos.x-q.x)*q.dz-(player.pos.z-q.z)*q.dx)>4 &&
          ![...(t.parkedHulls ?? []),...t.cars].some(c=>Math.hypot(c.x-q.x,c.z-q.z)<32 &&
            Math.abs((c.x-q.x)*q.dz-(c.z-q.z)*q.dx)<e.road.w/2+.5);
      });
    if (!edge) throw Error('No clear two-way approach');
    const now=t.now(), q=at(edge,edge.len/2);
    function put(e,key,kind,seed) {
      const startS=e.len/2-kindOf(kind).len/2-.2;
      const p=t._fixed({key,seed,kind,t0:now,tEnd:now+120,vK:1,
        route:[{e,base:-startS,turnIn:0,turnOut:0}],startS,len:e.len-startS,stops:[],
        color:seed===1 ? 0x225488 : 0xe9a456});
      p.stops=null;
      t._nomTo(p,now);
      p.nwait=1;
      t._attach(p,now,t._nomPose(p,now));
      p.nwait=0;
      if (!p.car) throw Error('Admission failed '+key);
      const pt=at(e,startS);
      p.sx=p.px=p.body.x=p.car.x=pt.x;
      p.sz=p.pz=p.body.z=p.car.z=pt.z;
      p.car.mesh.position.set(pt.x,p.sy,pt.z);
      p.body.speed=p.car.speed=0;
      return p;
    }
    const a=put(edge,'fixture-car','octavia',1), b=put(edge.twin,'fixture-bus','bus',2);
    const along=c=>(c.x-q.x)*q.dx+(c.z-q.z)*q.dz;
    const startA=along(a.car),startB=along(b.car);
    const render=WorldRenderer.prototype.render;
    const stats={road:edge.road.n,x:q.x,z:q.z,width:edge.road.w,frames:0,reverse:0,minGap:Infinity};
    // Count actual fixed steps. After a hitch the world clock can jump
    // ahead without the matching number of physical vehicle steps.
    const step=t._step;
    stats.elapsed=0;
    t._step=function(dt,time) {
      step.call(this,dt,time);
      stats.elapsed+=dt;
    };
    let backing=false;
    return await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Timeout '+JSON.stringify(stats))),95000);
      WorldRenderer.prototype.render=function(frame) {
        try {
          if (this.device!==d || gameDevice()!==d || __atc.graphicsApi!=='webgpu') throw Error('Device changed');
          camera.position.set(q.x-17*q.dz,a.sy+23,q.z+17*q.dx);
          camera.lookAt(q.x,a.sy+.7,q.z);
          camera.fov=52; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
          const r=render.call(this,frame);
          const u=a.car,v=b.car;
          for (const c of [u,v]) {
            if (!vehicles.cars.has(c) || !t.cars.has(c) || c.mesh.parent!==frame.scene ||
                Math.hypot(c.mesh.position.x-c.x,c.mesh.position.z-c.z)>.001) throw Error('Car pose lost');
          }
          stats.frames++;
          stats.minGap=Math.min(stats.minGap,bodyGap(u.x,u.z,u.heading,u.len,u.wid,v.x,v.z,v.heading,v.len,v.wid));
          if (u.speed<-.05 && !backing) stats.reverse++;
          backing=u.speed<-.05;
          if (v.speed<-.05) throw Error('Bus backed up');
          if (a.meet) stats.start??=stats.elapsed;
          if (!a.meet && stats.start) stats.clear??=stats.elapsed;
          stats.travel=[along(u)-startA,startB-along(v)];
          stats.backed=Math.max(stats.backed ?? 0,-stats.travel[0]);
          stats.left=a.meet?.left;
          if (stats.travel.every(x=>x>10) || stats.elapsed>45) {
            clearTimeout(timer);
            t._step=step;
            WorldRenderer.prototype.render=render;
            resolve(stats);
          }
          return r;
        } catch(e) {clearTimeout(timer); WorldRenderer.prototype.render=render; reject(e);}
      };
    });
  });
  console.log(result);
  assert.equal(result.reverse,1);
  assert.ok(result.minGap>.08 && result.backed>1 && result.clear>result.start && result.travel.every(x=>x>10));
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
