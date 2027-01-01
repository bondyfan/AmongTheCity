// One offline guest. CAPTURE_DIR points outside the checkout. Run under atc-heavy.
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Use atc-heavy and CAPTURE_DIR');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const views = {
  sukova: [949,-799,1.72,952,-888,9.3,43],
  chodnik: [948.5,-844,1.65,953,-882,5.6,54],
  socha: [950,-846,1.66,955,-857,2.2,54],
  hodiny: [949,-829,1.69,946,-851,2.86,53],
  pokladny: [977,-874,1.7,954,-885,2.4,57],
  rampa: [919,-883,1.7,944,-884,2,54],
  zapad: [912,-914,1.7,914,-937,5.6,64],
  odMostu: [892,-983,1.75,919,-946,6.8,51],
  malaHala: [1049,-846,1.72,986,-887,5.4,55],
  parkoviste: [1063,-940,1.65,995,-954,5,50],
  vjezd: [1131,-938,1.65,1118,-914,3.8,58],
  dum: [1065,-848,1.8,1109,-875,6.3,50],
  odBistra: [1074,-908,1.75,1090,-875,4.8,58],
  osvetleni: [1070,-844,1.8,1109,-875,6.3,50],
  garaz: [1103,-898,1.53,1120,-923,1.73,61],
  prehled: [1041,-790,142,1005,-928,0,57],
  vecer: [970,-848,1.67,952,-879,5.1,56],
};
let server, browser, page;
const report = { shots: {}, errors: [] };
const wait = (fn,arg,timeout=60000) => page.waitForFunction(fn,arg,{timeout});
try {
  await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:810}});
  page.on('pageerror',e=>{ console.error(e.message);report.errors.push(e.message); });
  page.on('console',m=>{ if(/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader|could not be built/.test(m.text())){
    console.error(m.text()); report.errors.push(m.text().slice(0,300)); } });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'ultra',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      car:{kind:'fabia',color:0x374458,x:1037,z:-947,h:0,fuel:19,damage:0},
      freeCharacter:{name:'Test Sukova',realistic:true,initial:false},pos:{x:949,z:-850,h:0}}));
  });
  await page.goto(url+'hra?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:45000});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,160000);
  report.api=await page.evaluate(async () => {
    const {world,camera,player}=__atc;
    function check() {
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net ||
        !device.adapterInfo.vendor || device.adapterInfo.isFallbackAdapter ||
        /swiftshader|llvmpipe|software/i.test(device.adapterInfo.description)) throw Error('Need offline hardware WebGPU');
      return device;
    }
    const device=check(), clock=await import('/js/worldclock.js');
    const p=window.plaza={frames:0,check,time:t=>{clock.overrideTod(t);clock.overrideSky(t);}};
    p.time(.46);
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if(this.device!==device || frame.camera!==camera) return render.call(this,frame);
      p.frames++;
      if(!p.view) return render.call(this,frame);
      const pos=camera.position.clone(),q=camera.quaternion.clone(),fov=camera.fov,visible=player.mesh.visible;
      const [x,z,y,a,b,h,angle]=p.view;
      camera.position.set(x,world.walkY(x,z)+y,z);
      camera.lookAt(a,world.terrain.heightAt(a,b)+h,b);
      camera.fov=angle;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      p.pose=[...camera.position.toArray(),...camera.quaternion.toArray(),angle];
      player.mesh.visible=false;
      try {return render.call(this,frame);}
      finally {
        player.mesh.visible=visible;
        camera.position.copy(pos);camera.quaternion.copy(q);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
    };
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor,device.adapterInfo.architecture];
  });
  console.log('Active',report.api);
  await wait(()=>plaza.frames>55 && ['7,-8','8,-8','9,-8'].every(key=>__atc.world.built.has(key)),null,120000);
  report.site = await page.evaluate(async()=>{
    plaza.check();
    const {world,player} = __atc, {arenaPoint}=await import('/js/pardubice-arena/placement.js');
    const bases={},heights={};
    for (const key of ['7,-8','7,-7','8,-8','9,-8']) {
      const buildings=world.city.chunkIndex.get(key).buildings;
      bases[key]=buildings.filter(f=>f.n==='enteria arena'||f.n==='arena parking'||f.o.length===52)
        .map(f=>[f.n,f._lm,world._base(f)]);
    }
    for (const u of [-12,0,6,16,24,30]) heights[u]=[60,62,64,66,72,80,95].map(v=>
      world.walkY(...arenaPoint(u,v)).toFixed(2));
    const {preset,viewChunks,season,weather,traffic}=__atc.settings;
    return {start:player.pos,bases,heights,preset,viewChunks,season,weather,traffic};
  });
  console.log(JSON.stringify(report.site));
  assert.equal(report.site.preset,'ultra');
  report.access=await page.evaluate(async()=>{
    plaza.check();
    const {world,traffic,peds}=__atc;
    const {arenaPoint,arenaLocal}=await import('/js/pardubice-arena/placement.js');
    function check(path,car=false) {
      let prev=world.walkY(...arenaPoint(...path[0])),maxStep=0,hits=0,steps=0,first,occupied=0;
      for (let j=1;j<path.length;j++) {
        const [u,v]=path[j-1],du=path[j][0]-u,dv=path[j][1]-v,len=Math.hypot(du,dv);
        const n=Math.ceil(len/.2);
        for(let i=0;i<=n;i++) {
          const a=u+du*i/n,b=v+dv*i/n;
          const [x,z]=arenaPoint(a,b);
          const y=car?world.walkY(x,z):world.supportY(x,z,prev+.55);
          maxStep=Math.max(maxStep,Math.abs(y-prev));
          // Both long edges and the centre of a 1.8 m wide car. Sweeping
          // along the segment covers the forward and rear corners as well.
          for(const d of car?[-.8,0,.8]:[0]) {
            let model;
            const [px,pz]=arenaPoint(a+dv*d/len,b-du*d/len);
            const opts=car?{y:y+.3,wholeCarBarriers:true}:{interior:true,yLo:prev+.49,yHi:prev+1.72,aboveY:prev+.3,waterEntry:true};
            opts.facadeProbe=f=>model=f._lm;
            const p={x:px,z:pz};
            if(world.collide(p,car?.5:.38,opts)) {
              // A moving car can be using a public lane at capture time.
              // Separate this from scenery and parked cars, as driveStep
              // does in its wall pass. Keep the occupied samples visible.
              if(car && !world.collide({x:px,z:pz},.5,{...opts,vehiclePairs:traffic.cars})) occupied++;
              else {
                first??={at:[px,pz],local:[a,b],model,delta:[p.x-px,p.z-pz]};
                hits++;
              }
            }
            steps++;
          }
          prev=y;
        }
      }
      return {steps,hits,occupied,first,maxStep,end:prev};
    }
    const stop=arenaLocal(915.9,-921.7);
    const walk={
      left:check([[.1,120],[.1,72],[-.85,66],[-.85,60.9]]),
      right:check([[6.1,72],[5.85,60.9]]),
      tickets:check([[82,70.25],[25.5,70],[22.06,66.1],[22.06,60.5]]),
      shop:check([[-24,65],[-10,66.5],[-10,60.9]]),
      ramp:check([[-21,61.29],[-10,61.29]]),
      stop:check([stop,[-39.5,30],[-39.5,37],[-32,51],[-24,65],[-5,68],[-.85,66],[-.85,60.9]]),
      east:check([[121.5,66],[121.5,11.4],[47.4,11.3],[44.2,2.4]]),
    };
    const drive={
      aisle:check([[201,1.34],[49.5,1.5],[49.4,-14.2],[177.8,-14.2]],true),
      garage:check([[170.69,1.4],[170.69,31.7],[158.03,31.7],[158.03,1.4]],true),
      gate2:check([[166.67,1.4],[166.67,31.7],[162.06,31.7],[162.06,1.4]],true),
      west:check([arenaLocal(929,-819),arenaLocal(898.3,-955.7)],true),
    };
    const rows=[...traffic.cars].map(c=>[c.x,c.z,c.ai?.fixed,c.speed]);
    const buses=peds.busPassengers?.buses;
    const lines=buses?.real.callsAt(915.9,-921.7)?.map(call=>call.line.ref);
    const next=buses?.eta(915.9,-921.7,buses.now())??peds.busEta?.(915.9,-921.7,0);
    return {walk,drive,traffic:rows.length,buses:rows.filter(r=>r[2]).length,next,lines};
  });
  console.log('Access',JSON.stringify(report.access));
  for (const [name,view] of Object.entries(views)) {
    if(process.argv.length>2 && !process.argv.includes(name))continue;
    const start=await page.evaluate(({name,view})=>{
      plaza.check();
      plaza.time(['vecer','osvetleni'].includes(name)?.96:.46);
      plaza.view=view;
      return plaza.frames;
    },{name,view});
    await wait(n=>plaza.frames>n+8,start);
    report.shots[name]=await page.evaluate(()=>(plaza.check(),plaza.pose));
    await page.screenshot({path:join(dir,name+'.jpg'),quality:92,
      style:'body > :not(#atc-webgpu):not(:has(#atc-webgpu)){visibility:hidden!important}'});
    console.log('Shot',name);
  }
  if(process.env.CHECK_ROUTES) {
    report.motion=await page.evaluate(async()=>{
      plaza.check();
      const {world,player,vehicles,parked}=__atc;
      const {arenaPoint:point,ENTRANCES}=await import('/js/pardubice-arena/placement.js');
      const {driveStep}=await import('/js/vehicles.js');
      // Real walking integrator, starting where the guest spawned. Only
      // the stick is steered. The last 80 cm to the door are left clear.
      const input={keys:new Set(),moveX:0,moveZ:-1};
      const walk={distance:0,maxStep:0,arrived:false};
      const [x,z]=ENTRANCES.doors[0];
      for(let i=0;i<1400;i++){
        const {x:a,z:b}=player.pos,y=player.y;
        if(Math.hypot(x-a,z-b)<.81){walk.arrived=true;break;}
        player.update(1/60,{input,world,camYaw:Math.atan2(a-x,b-z)});
        walk.distance+=Math.hypot(player.pos.x-a,player.pos.z-b);
        walk.maxStep=Math.max(walk.maxStep,Math.abs(y-player.y));
      }
      walk.end=[player.pos.x,player.pos.z,player.y];
      walk.grounded=player.grounded;
      // Same control inputs as a driver. The Octavia is removed before
      // the street simulation resumes and no live vehicle is repositioned.
      function drive(start,end){
        const [u,v]=point(...start),[a,b]=point(...end);
        const car=vehicles.add('octavia',u,v,Math.atan2(u-a,v-b),0x637c8e);
        let distance=0,impact=0;
        try {
          for(let i=0;i<2450 && Math.hypot(a-car.x,b-car.z)>.4;i++){
            const x=car.x,z=car.z;
            const error=Math.atan2(x-a,z-b)-car.heading;
            const gas=Math.min(.57,Math.max(0,(4-car.speed)*.55));
            const steer=-2.3*Math.atan2(Math.sin(error),Math.cos(error));
            driveStep(car,{gas,steer,brake:false},1/60,world,parked);
            distance+=Math.hypot(car.x-x,car.z-z);
            impact=Math.max(impact,car.impactV);
            if(impact>.03)break;
          }
          return {start,end,distance,impact,arrived:Math.hypot(a-car.x,b-car.z)<=.4};
        }finally{vehicles.remove(car);}
      }
      return {walk,drives:[drive([187,1.34],[53,1.51]),drive([170.69,1.4],[170.69,32]),
        drive([162.06,32],[162.06,1.4]),drive([166.67,1.4],[166.67,32]),drive([158.03,32],[158.03,1.4])]};
    });
    console.log('Motion',JSON.stringify(report.motion));
    // Let traffic itself assign a trip at the mapped platform. The clock
    // seam picks an active timetable entry without waiting a whole headway.
    await page.evaluate(()=>{
      plaza.check();
      const {world,player}=__atc;
      // The scheduler intentionally keeps new vehicles out of the
      // near view. First observe this trip from beyond NOTICE_R.
      plaza.stand=(x,z)=>{
        Object.assign(player.pos,{x,z});
        Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,grounded:true});
      };
      plaza.view=null;
      plaza.time(.46);
      plaza.stand(1170,-857);
    });
    await wait(()=>Math.abs(__atc.traffic._px-1170)<5);
    report.service=await page.evaluate(()=>{
      plaza.check();
      const {peds,traffic}=__atc,buses=peds.busPassengers.buses,real=buses.real;
      const {line,i}=real.callsAt(915.9,-921.7).find(c=>c.line.ref==='16');
      const k=34926,now=real.depart(line,k)+line.N[i]+.05,t=performance.now();
      if(!real.runs(line,k)) throw Error('Trip does not run');
      buses.clock=traffic.clock=()=>now+(performance.now()-t)/1000;
      const key='bus:'+line.id+':'+k;
      plaza.trip=()=>traffic._pool.get(key)?.car;
      return {key,platform:line.stops[i],ref:line.ref};
    });
    await wait(()=>!!plaza.trip(),null,40000);
    await page.evaluate(()=>{
      plaza.check();
      plaza.stand(915.6,-914.8);
      plaza.view=[904,-940,2.1,915.9,-921.7,2.7,61];
    });
    await wait(()=>plaza.pose?.[0]===904 && plaza.trip()?.ai.atStop>=0 && plaza.trip().speed<.3,null,40000);
    report.service.arrival=await page.evaluate(()=>{
      plaza.check();
      const {x,z,ai,speed}=plaza.trip();
      return {x,z,speed,wait:ai.standT,pose:plaza.pose};
    });
    console.log('Stopped',JSON.stringify(report.service));
    await page.screenshot({path:join(dir,'zastavka.jpg'),quality:92,
      style:'body > :not(#atc-webgpu):not(:has(#atc-webgpu)){visibility:hidden!important}'});
    const {arrival,platform}=report.service;
    assert.ok(Math.hypot(arrival.x-platform.x,arrival.z-platform.z)<13);
    await wait(()=>plaza.trip()?.speed>1 && plaza.trip().ai.atStop<0,null,40000);
    report.service.departed=true;
    for (const [label,r] of Object.entries({...report.access.walk,...report.access.drive}))
      assert.equal(r.hits,0,label+' '+JSON.stringify(r.first));
    for (const r of Object.values(report.access.walk)) assert.ok(r.maxStep<=.55);
    assert.ok(report.motion.walk.arrived && report.motion.walk.grounded);
    assert.ok(report.motion.drives.every(d=>d.arrived && d.impact===0));
    assert.ok(report.access.traffic>0);
    assert.ok(Number.isFinite(report.access.next));
    assert.ok(report.access.lines.length>=10);
  }
  assert.deepEqual(report.errors,[]);
} catch(e) {
  if(report.service) report.service.last=await page.evaluate(key=>{
    const p=__atc.traffic._pool.get(key),a=plaza.trip();
    return {active:!!p,stop:p?.atStop,stand:p?.stand,standing:p?.standT,vehicle:a?[a.x,a.z,a.speed]:null};
  },report.service.key).catch(()=>null);
  console.error(await page?.evaluate(()=>document.body.innerText.slice(-450)).catch(()=>null));
  throw e;
} finally {
  await browser?.close();
  await server?.close();
  await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2));
}
