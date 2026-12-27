// One local game page, with its normal WebGPU renderer. The stills compare
// two paints at the same stop. The moving service uses the traffic graph.
import { createServer } from 'vite';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const dir=process.argv[2];
if(!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Use atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
mkdirSync(dir,{recursive:true});
let server,browser,page;
const report={shots:[],errors:[]};
const log=()=>writeFileSync(join(dir,'run.json'),JSON.stringify(report,null,2));
const wait=(fn,arg,timeout=90000)=>page.waitForFunction(fn,arg,{timeout});
try {
  server=await createServer({server:{host:'127.0.0.1',port:54973,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:810}});
  page.setDefaultTimeout(75000);
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.stack?.slice(0,320));});
  page.on('console',m=>{if(/Invalid ShaderModule|GPUValidation|WebGPU:/.test(m.text())) report.errors.push(m.text().slice(0,230));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',resScale:1,mouseLook:false,
      season:'summer',weather:'clear',graphicsApi:'webgpu',volume:0,chatter:false,chatVoice:false,v:2}));
    window.gpu=()=>{
      const el=document.querySelector('#atc-webgpu');
      const device=el?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !el?.clientWidth || !el.height || !(device instanceof GPUDevice))
        throw Error('No active WebGPU device');
      return device;
    };
    window.counts={calls:0,tris:0};
    for(const key of ['draw','drawIndexed']){
      const proto=GPURenderPassEncoder.prototype, fn=proto[key];
      proto[key]=function(...args){
        counts.calls++;counts.tris+=Math.floor(args[0]/3)*(args[1]??1);
        return fn.apply(this,args);
      };
    }
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click();
  await wait(()=>document.querySelector('.fp-go:enabled,.welcome-film') || window.__atc?.game.mode==='play');
  if(await page.locator('.fp-go').count()) await page.getByRole('button',{name:'Začít v Pardubicích',exact:true}).click();
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && document.querySelector('#atc-webgpu')?.width &&
    (__atc.game.mode==='play' || document.querySelector('.welcome-film')) && !document.getElementById('enter-overlay'),null,240000);
  report.gpu=await page.evaluate(()=>{
    const {vendor,architecture,description}=gpu().adapterInfo;
    return {api:__atc.graphicsApi,vendor,architecture,description,preset:__atc.settings.preset};
  });
  console.log(report.gpu);log();
  if(await page.evaluate(()=>__atc.career.welcome()?.phase==='film' || !!document.querySelector('.welcome-film'))){
    await page.locator('.welcome-film').waitFor();
    await page.keyboard.press('Escape');
  }
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film') && __atc.traffic && !document.body.classList.contains('story-cinema'));
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  await page.evaluate(async()=>{
    gpu();
    const {world,player,traffic,vehicles,camera}=__atc;
    const time=await import('/js/worldclock.js');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {RealLines}=await import('/js/realtransit.js');
    const {DestSigns}=await import('/js/destsign.js');
    const {fleetIndex,livery}=await import('/js/transit/fleet.js');
    const {bodySurface,setCarLod}=await import('/js/vehicles.js');
    const probe=window.probe={frames:0,samples:[],visits:[],time,vehicles,traffic,world};
    const signs=new DestSigns();
    probe.light=t=>{time.overrideTod(t);time.overrideSky(t);signs.update(t<.2?1:0);};
    probe.light(.565);
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame){
      if(this.device!==gpu()) throw Error('Unexpected game renderer');
      probe.renderer=this;
      const car=probe.trip?.car || probe.still;
      if(car && probe.angle){
        const {x,y,z,heading:h}=car,c=Math.cos(h),s=Math.sin(h);
        const point=(u,v,w)=>[x+c*u+s*w,y+v,z-s*u+c*w];
        const [u,v,w,tx,ty,tz,fov]=probe.angle;
        camera.position.set(...point(u,v,w));
        camera.lookAt(...point(tx,ty,tz));
        camera.fov=fov;
        camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
        if(probe.force) setCarLod(car.mesh,probe.force==='far');
      }
      counts.calls=counts.tris=0;
      const result=render.call(this,frame);
      probe.frames++;
      if(probe.record) probe.samples.push([performance.now(),counts.calls,counts.tris]);
      if(car && probe.trip?.car){
        if(!probe.last || performance.now()-probe.last>350) {
          probe.last=performance.now();
          probe.visits.push([car.x,car.z,car.speed,car.ai.atStop]);
        }
      }
      return result;
    };
    probe.site=async(x,z)=>{
      await world.city.ensureTiles(x,z);world.terrain.ensure?.(x,z);
      Object.assign(player.pos,{x,z});
      player.y=world.walkY(x,z);
    };
    await probe.site(977,-625);
    const model=new RealLines(world.city,traffic);
    for(const u of world.city.routeFilesNear(974,-637,1900)) model.addFile(u,await model.load(u));
    const line=probe.line=model.lines.find(l=>l.id===3839845);
    probe.model=model;
    probe.pick=(fmt,id)=>{
      if(fmt==='before') return {color:0xb5271f};
      for(let k=1;k<500;k++){
        const spec=model._spec(line,k,3);
        if(!spec) throw Error('No mapped stop for line 16');
        const l=livery(fleetIndex('bus',spec.color));
        if(l?.format===fmt && l.id===id) return spec;
      }
      throw Error('No matching campaign');
    };
    probe.place=(format,id)=>{
      if(probe.still) vehicles.remove(probe.still);
      probe.force=null;
      model._budget=2;model._match(line);
      const spec=probe.pick(format,id);
      const car=probe.still=vehicles.add('bus',973.52,-631.52,.2223,spec.color,1);
      car.ai={sg:0};
      car.y=world.surfaceY(car.x,car.z).y;
      signs.attach(car.mesh.userData.body,'bus',bodySurface('bus'),line);
    };
    probe.info=()=>{
      const car=probe.trip?.car || probe.still;
      if(!car || probe.renderer.device!==gpu()) throw Error('Lost car or device');
      const u=car.mesh.userData;
      const p=car.mesh.getObjectByName('Transit print');
      const crew=probe.renderer.draws.seats.crew.active.get(u.carState.body);
      const body=u.carState.body.geometry;
      return {x:car.x,y:car.y,z:car.z,cam:camera.position.toArray(),preset:__atc.settings.preset,
        line:line.ref,dest:line.dest,standing:car.ai.atStop,speed:car.speed,
        livery:p?.userData.livery,far:u.lod.far_,crew:!!crew?.shown,riders:crew?.riders?.length,
        body:body.index.count/3,print:p?.geometry.index.count/3 || 0,
        night:__atc.sky?.nightK,draws:counts.calls};
    };
  });
  await wait(()=>probe.frames>20 && probe.world.terrain.ready(974,-632) && probe.world._detail.get('8,-6')==='full');
  const settle=n=>page.evaluate(async n=>{
    const f=probe.frames+n;
    while(probe.frames<f) await new Promise(requestAnimationFrame);
  },n);
  const place=(format,id='cinema')=>page.evaluate(([f,i])=>probe.place(f,i),[format,id]);
  const shot=async(name,angle,n=6)=>{
    await page.evaluate(a=>{probe.angle=a;},angle);
    await settle(n);
    const state=await page.evaluate(()=>probe.info());
    console.log(name,JSON.stringify(state));
    report.shots.push({name,...state});log();
    await page.screenshot({path:join(dir,name+'.jpg'),quality:94});
  };
  const front=[-6.2,1.52,-10.4,0,1.46,-1.7,32];
  const side=[-9.85,1.78,-1.33,0,1.52,-.18,41];
  const door=[6.32,1.64,-5.27,0,1.48,-1.98,46];
  await place('before');await shot('pred',front,16);await shot('pred-bok',side);
  await place('wide');await shot('po',front,12);await shot('po-bok',side);
  await shot('celo',[-1.45,1.98,-10.55,0,1.52,-5.1,39]);
  await shot('dvere',door);await shot('zadni',[-4.82,1.38,10.36,0,1.45,3.8,36]);
  await shot('detail',[-5.58,1.34,-.16,0,1.24,0,39]);
  await page.evaluate(()=>{probe.force='far';});
  await shot('lod',side);
  await page.evaluate(()=>{probe.force='near';});
  await shot('lod-zpet',side);
  await place('short','coffee');await shot('kava',door);
  await place('rear','orchard');await shot('most',[2.76,1.35,11.31,0,1.58,4.52,33]);
  await place('wide','mountains');await shot('hory',front);
  await page.evaluate(()=>probe.light(.038));
  await shot('noc',front,23);
  await shot('noc-zadni',[-4.82,1.38,10.36,0,1.45,3.8,36]);
  await page.evaluate(()=>probe.light(.565));
  await settle(14);
  await page.evaluate(async()=>{
    const {Clock}=await import('/libs/three.module.js');
    const delta=Clock.prototype.getDelta;
    Clock.prototype.getDelta=()=>0;
    probe.resume=()=>{Clock.prototype.getDelta=delta;};
  });
  report.ab=[];
  for(const name of ['before','wide','wide','before','wide','before']){
    await place(name);
    await page.evaluate(a=>{probe.angle=a;},front);
    await settle(14);
    await page.evaluate(()=>{probe.samples=[];probe.record=true;});
    await settle(44);
    const sample=await page.evaluate(()=>{
      probe.record=false;
      const rows=probe.samples;
      return {frames:rows.length,fps:1000*(rows.length-1)/(rows.at(-1)[0]-rows[0][0]),
        calls:rows.reduce((s,r)=>s+r[1],0)/rows.length,triangles:rows.reduce((s,r)=>s+r[2],0)/rows.length,info:probe.info()};
    });
    report.ab.push({name,...sample});log();
  }
  // Start outside the traffic exclusion zone. Shift the timetable origin
  // and add six seconds at the first call for the camera.
  await page.evaluate(async()=>{
    probe.resume();
    probe.vehicles.remove(probe.still);probe.still=null;
    await probe.site(1140,-393);
    const h=probe.world.walkY(1140,-393);
    const {camera}=__atc;
    camera.position.set(1140,h+1.6,-393);
    camera.lookAt(973,222,-630);
    camera.updateMatrixWorld(true);
  });
  await settle(14);
  await page.evaluate(async()=>{
    const spec=probe.pick('wide','orchard');
    const dt=probe.traffic.now()-spec.t0;
    spec.key='local-test-16';spec.t0+=dt;spec.tEnd+=dt;
    for(const s of spec.stops) s.hold+=dt;
    spec.stops[0].hold+=6;
    probe.trip=probe.traffic.addFixed(spec);
  });
  const live=await wait(()=>!!probe.trip.car,null,20000).then(()=>true,()=>false);
  if(live){
    await page.evaluate(async()=>{probe.angle=[-5,1.5,-11,0,1.5,-2,34];await probe.site(979,-634);});
    const stopped=await wait(()=>probe.trip.car?.ai?.atStop===0,null,45000).then(()=>true,()=>false);
    if(stopped) await shot('zastavka',door,2);
    const moving=await wait(()=>probe.trip.car?.speed>1.8,null,32000).then(()=>true,()=>false);
    if(moving) {
      await shot('provoz',[-5,1.51,-11.1,0,1.4,-2,35],3);
      await shot('provoz-zadni',[-3.61,1.35,12.41,0,1.44,2.1,31]);
      await shot('z-auta',[-3.48,1.23,17.4,0,1.44,1.8,46]);
    }
    await settle(12);
  }
  report.live=await page.evaluate(()=>({samples:probe.visits,first:probe.trip.stops[0].n,trip:probe.trip.fixed.key,
    present:probe.traffic.hasSlot(probe.trip.fixed.key),waiting:probe.trip.nwait,dead:probe.trip.dead,arc:probe.trip.sR}));
  console.log('service',live,report.live.samples.length);
  assert.deepEqual(report.errors,[]);
  const byName=Object.fromEntries(report.shots.map(s=>[s.name,s]));
  assert.deepEqual(byName.pred.cam,byName.po.cam);
  assert.equal(byName.po.riders,2);
  assert.ok(byName.lod.far && !byName['lod-zpet'].far);
  for(const name of ['lod','lod-zpet']) assert.deepEqual(byName[name].livery,byName.po.livery);
  assert.ok(byName.noc.night>.8 && byName.noc.livery.id==='mountains');
  assert.equal(byName.zastavka?.standing,0,'The service never called at the first stop');
  assert.ok(byName.provoz?.speed>1.8 && byName.provoz.standing===-1,'No departure');
  assert.deepEqual(byName.provoz.livery,byName.zastavka.livery);
} finally {
  log();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
