// One WebGPU page. Replay at 72 km/h with the same rear camera, time and
// exposure. Read back the presented pixels as well as the actual lamp inputs.
// Run via atc-heavy from the repo root. An optional output directory receives
// the numeric trace and small lossless crops of the daytime sequence.
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const dir=process.argv[2];
if(!process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
let browser,page;
try {
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:800,height:450},serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{ if(/WebGPU:|GPUValidation|shader error/.test(msg.text())) errors.push(msg.text().slice(0,320)); });
  const url='http://127.0.0.1:54956/';
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u===url) return r.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/libs/three.module.js"}}</script><body></body>'});
    if(!u.startsWith(url))return r.abort();
    const path=new URL(u).pathname;
    if(/^\/(js|libs)\/[\w/.-]+\.js$/.test(path))return r.fulfill({path:join(process.cwd(),path)});
    return r.abort();
  });
  await page.goto(url);
  const api=await page.evaluate(async()=>{
    const {GraphicsApi}=await import('/js/graphics-api.js');
    const api=window.app=new GraphicsApi({setApi(){}},console.error);
    api.onStatus=()=>{};
    await api.select('webgpu');
    api.world(true);
    const gpu=api.backend;
    if(!gpu || !(gpu.device instanceof GPUDevice) || gpu.context!==gpu.canvas.getContext('webgpu')) throw Error('Missing WebGPU device or context');
    const {vendor,architecture}=gpu.device.adapterInfo;
    return {vendor,architecture,device:gpu.label};
  });
  console.log('WebGPU device',api);
  const result=await page.evaluate(async capture=>{
    const T=await import('three');
    const {makeSky,updateSky,EXPOSURE_DAY}=await import('/js/sky.js');
    const {Vehicles,lampMats}=await import('/js/vehicles.js');
    const {nightLevels}=await import('/js/lightpools.js');
    const {shadowDue,shadowPressure}=await import('/js/shadowpace.js');
    const {climate}=await import('/js/climate.js');
    const {gradeFor}=await import('/js/postfx.js');
    const {windOffset}=await import('/js/webgpu/lighting.js');
    const {STRIDE}=await import('/js/webgpu/scene.js');
    const gpu=app.backend,w=800,h=450;
    const scene=new T.Scene(),sky=makeSky(scene),camera=new T.PerspectiveCamera(54,w/h,.08,1100);
    const road=new T.Mesh(new T.PlaneGeometry(185,185),new T.MeshStandardMaterial({color:0x999999,roughness:.88}));
    road.rotation.x=-Math.PI*.5; road.receiveShadow=true; scene.add(road);
    const domElement=document.createElement('canvas');
    domElement.width=w;domElement.height=h;document.body.appendChild(domElement);
    const renderer={domElement,info:{render:{frame:0}},shadowMap:{}};
    const settings={shadows:true,shadowRes:2048,preset:'medium',bloom:true,ao:true,rays:false};
    const vehicles=new Vehicles(scene),heading=2.27;
    const car=vehicles.add('octavia',0,0,heading,0x557799,0);
    const player={inCar:car,seat:0};
    const ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
    const lightPools={pools:{visible:false},beams:{visible:false}};
    const rows=[],shots=[];
    const crop=document.createElement('canvas');
    crop.width=240;crop.height=250;
    const dt=1/40,speed=20;
    const x=Math.sin(heading),z=Math.cos(heading);
    let busy;
    for(let i=0;i<24;i++) busy=shadowPressure(dt);
    if(!busy) throw Error('pressure missing');
    for(const mode of ['drive','full','off','night','braking','high']){
      const night=mode==='night'||mode==='braking',tod=night ? .001 : .693;
      settings.shadows=mode!=='off';
      settings.shadowRes=mode==='high'?4096:2048;
      sky.sun.shadow.mapSize.setScalar(settings.shadowRes);
      for(let f=-4;f<32;f++){
        const d=(f-16)*speed*dt;
        car.x=-x*d;car.z=-z*d;
        car.speed=car._pv=speed;
        car._bLive=true;car._bPitch=car._bRoll=0;
        car._serviceBrake=+(mode==='braking');
        camera.position.set(car.x+x*7.4,3.2,car.z+z*7.4);
        camera.lookAt(car.x-x,.86,car.z-z);
        updateSky(sky,tod,camera,scene,0);
        renderer.toneMappingExposure=sky.exposure=night ? 2.5 : .89;
        lampMats.night(sky.nightK);
        nightLevels(null,lampMats,sky.nightK,sky.exposure,EXPOSURE_DAY);
        lightPools._on=sky.nightK;
        vehicles.update(dt);
        renderer.shadowMap.needsUpdate=shadowDue(settings,sky.nightK,climate.cloud,mode!=='full'&&busy);
        const frame={renderer,scene,sky,settings,camera,player,climate,lightPools,grade:gradeFor(sky.warm,sky.nightK),blur:0,vertical:1,flare:0};
        if(!app.render(frame)||app.active!=='webgpu'||app.backend.device!==gpu.device||!gpu.canvas.isConnected)throw Error('WebGPU not active');
        ctx.drawImage(gpu.canvas,0,0);
        await gpu.device.queue.onSubmittedWorkDone();
        if(f<0)continue;
        if(capture && mode==='drive'){
          crop.getContext('2d').drawImage(ctx.canvas,-280,-200);
          shots.push(crop.toDataURL().split(',')[1]);
        }
        // Track the last dark row under the car, the green channel on
        // road and rear glass, and red in each rear lamp independently.
        const {data}=ctx.getImageData(0,0,w,h);
        function avg(x,y,width,height,channel=1){
          let sum=0;
          for(let q=y;q<y+height;q++)for(let p=x;p<x+width;p++)sum+=data[4*(q*w+p)+channel];
          return sum/(width*height);
        }
        const body=car.mesh.userData.carState.body;
        const draw=gpu.draws.opaque.find(a=>a.material===body.material);
        const k=draw.first*STRIDE;
        rows.push({f,mode,d,refresh:gpu.draws.refreshShadow,lit:gpu.draws.instances[k+20],brake:gpu.draws.instances[k+21],
          lamps:Array.from(gpu.frame.slice(windOffset-20,windOffset-16)),tails:gpu.draws.tails.length,exposure:sky.exposure,
          edge:Array.from({length:110},(_,i)=>avg(362,340+i,76,1)).filter(v=>v<110).length+340,
          road:avg(362,394,76,16),glass:avg(371,244,56,12),l:avg(334,287,40,14,0),r:avg(426,287,40,14,0),sun:sky.lightDir.toArray()});
      }
    }
    app.release();
    return {rows,shots};
  },!!dir);

  assert.deepEqual(errors,[]);
  if(dir){
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,'trace.json'),JSON.stringify(result.rows));
    result.shots.forEach((v,f)=>writeFileSync(join(dir,f+'.png'),Buffer.from(v,'base64')));
  }
  const run=mode=>result.rows.filter(r=>r.mode===mode);
  const meanStep=(rows,key)=>rows.slice(1).reduce((sum,r,i)=>sum+Math.abs(r[key]-rows[i][key]),0)/(rows.length-1);
  const drive=run('drive'), full=run('full'), off=run('off'), night=run('night'), brake=run('braking');
  for(const rows of [drive,full,off,night,brake,run('high')]){
    const {mode,lamps}=rows[0];
    assert.equal(rows.length,32);
    assert.ok(rows.every(r=>r.lit===1 && r.brake===+(mode==='braking')));
    assert.ok(rows.every(r=>r.lamps.every((n,i)=>n===lamps[i])));
    assert.ok(rows.every(r=>r.tails===(rows===night || rows===brake ? 2 : 0)));
    console.log(mode,'street updates',rows.filter(r=>r.refresh).length,
      'mean absolute steps',Object.fromEntries(['edge','road','glass','l','r'].map(k=>[k,+meanStep(rows,k).toFixed(2)])));
  }
  assert.equal(drive.filter(r=>r.refresh).length,16);
  assert.ok(full.every(r=>r.refresh) && run('high').every(r=>r.refresh));
  assert.ok(off.every(r=>!r.refresh));
  // A missing shadow would also be temporally stable.
  assert.ok(drive.every((r,i)=>r.edge>375 && r.edge-off[i].edge>30));
  assert.ok(meanStep(drive,'edge')<3 && meanStep(drive,'road')<8);
  assert.ok(drive.every((r,i)=>Math.abs(r.edge-full[i].edge)<=2 && Math.abs(r.glass-full[i].glass)<2));
  for(const lamp of ['l','r']){
    assert.ok(meanStep(night,lamp)<1);
    assert.ok(brake.every((r,i)=>r[lamp]>night[i][lamp]+15));
  }
}finally{await page?.close().catch(()=>{});await browser?.close();}
