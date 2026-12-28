// Run through atc-heavy. One WebGPU page, actual HG avatar, real street cadence.
// Hold the pose while moving to isolate shadow shimmer, then replay an animated
// stride at both update rates. No build, external requests or running server.
import { join } from 'node:path';
import assert from 'node:assert/strict';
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
    if(path.startsWith('/assets/people/'))return r.fulfill({path:join(process.cwd(),'public',path)});
    return r.abort();
  });
  await page.goto(url);
  const api=await page.evaluate(async()=>{
    const {GraphicsApi}=await import('/js/graphics-api.js');
    const api=window.app=new GraphicsApi({setApi(){}},console.error);
    api.onStatus=()=>{};
    api.onFailure=e=>console.warn(e.message);
    await api.select('webgpu');
    api.world(true);
    const gpu=api.backend;
    if(!gpu || !(gpu.device instanceof GPUDevice) || gpu.context!==gpu.canvas.getContext('webgpu')) throw Error('Missing WebGPU device or context');
    const {vendor,architecture}=gpu.device.adapterInfo;
    return {vendor,architecture,device:gpu.label};
  });
  console.log('WebGPU device',api);
  const result=await page.evaluate(async()=>{
    const T=await import('three');
    const {makeSky,updateSky}=await import('/js/sky.js');
    const {shadowDue}=await import('/js/shadowpace.js');
    const {climate}=await import('/js/climate.js');
    const {gradeFor}=await import('/js/postfx.js');
    const {makeHuman}=await import('/js/characters/human.js');
    const {loadHG}=await import('/js/characters/hg.js');
    const {addClipSource,setRoles}=await import('/js/characters/avatars.js');
    const {readClipFile}=await import('/js/characters/rawclips.js');
    const base='/assets/people/';
    const m=await (await fetch(base+'manifest.json')).json();
    addClipSource(readClipFile(await (await fetch(base+m.clipFile)).arrayBuffer()));
    setRoles(m.roles,m.clips);
    const hg=await (await fetch(base+'hg/manifest.json')).json();
    const meta=hg.avatars.find(a=>a.id==='hg_owen');
    const tile=await new T.TextureLoader().loadAsync(base+meta.atlas);
    tile.flipY=false;tile.colorSpace=T.SRGBColorSpace;
    const av=await loadHG(base,meta,tile,true);
    const person=makeHuman(av,{archetype:'m30',seed:7107},{near:true,seed:.3,sharp:false});
    person.group.rotation.y=1.570796;
    person.group.scale.setScalar(.9);
    const gpu=app.backend,w=800,h=450;
    const scene=new T.Scene(),sky=makeSky(scene),camera=new T.PerspectiveCamera(42,w/h,.08,1100);
    const road=new T.Mesh(new T.PlaneGeometry(185,185),new T.MeshStandardMaterial({color:0x999999,roughness:.88}));
    road.rotation.x=-Math.PI*.5; road.receiveShadow=true; scene.add(road,person.group);
    const domElement=document.createElement('canvas');
    domElement.width=w;domElement.height=h;document.body.appendChild(domElement);
    const renderer={domElement,info:{render:{frame:0}},shadowMap:{}};
    const settings={shadows:true,shadowRes:2048,preset:'medium',bloom:false,ao:true,rays:false};
    const ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
    const lightPools={pools:{visible:false},beams:{visible:false}};
    const rows=[];
    for(const mode of ['follow','high','fixed','moving','moving-full','gone','off']){
      const moving=mode.startsWith('moving');
      settings.shadows=mode!=='off';
      settings.shadowRes=mode==='high'?4096:2048;
      person.group.visible=mode!=='gone';
      sky.sun.shadow.mapSize.setScalar(settings.shadowRes);
      let prev;
      for(let f=-4;f<32;f++){
        const d=(f-16)*1.36/30;
        person.group.position.x=-d;
        person.walk(d*1.6,1,0,1.36);
        person.state.phase=moving ? (1.9+d/(.9*person.state.gait.stride))%1 : .16;
        const x=mode==='fixed'?0:-d;
        camera.position.set(x,2.1,-3.6);
        camera.lookAt(x,.72,0);
        updateSky(sky,.682,camera,scene,0);
        renderer.toneMappingExposure=sky.exposure=.89;
        lightPools._on=sky.nightK;
        renderer.shadowMap.needsUpdate=shadowDue(settings,sky.nightK,climate.cloud,mode!=='moving-full');
        const frame={renderer,scene,sky,settings,camera,player:{},climate,lightPools,
          grade:gradeFor(sky.warm,sky.nightK),blur:0,vertical:1,flare:0};
        if(!app.render(frame)||app.active!=='webgpu'||gpu.context.getConfiguration().device!==gpu.device)
          throw Error('WebGPU not active');
        ctx.drawImage(gpu.canvas,0,0);
        await gpu.device.queue.onSubmittedWorkDone();
        if(f<0)continue;
        const {data}=ctx.getImageData(0,0,w,h);
        let mass=0,changes=0;
        // The entire lower silhouette is clear of the shoes even when
        // the character crosses the frame. Use a constant neutral floor.
        for(let y=334;y<415;y++)for(let x=45;x<755;x++){
          const i=(y*w+x)*4+1;
          mass+=Math.max(0,158-data[i]);
          if(prev && Math.abs(data[i]-prev[i])>15)changes++;
        }
        rows.push({mode,mass,changes,people:gpu.draws.peopleCasters.length,refresh:gpu.draws.refreshShadow});
        prev=data;
      }
    }
    person.dispose();
    app.release();
    return rows;
  });
  assert.deepEqual(errors,[]);
  const run=mode=>result.filter(r=>r.mode===mode);
  const mean=xs=>xs.reduce((a,b)=>a+b)/xs.length;
  for(const mode of ['follow','high','fixed']){
    const rows=run(mode), avg=mean(rows.map(r=>r.mass));
    const variation=Math.sqrt(mean(rows.map(r=>(r.mass/avg-1)**2)));
    console.log(mode,'relative shadow deviation',variation);
    assert.ok(avg>100000 && variation<.04);
    assert.ok(rows.every(r=>r.people===1));
    if(mode!=='fixed')assert.ok(rows.every(r=>r.changes<10));
  }
  assert.ok(run('off').concat(run('gone')).every(r=>!r.people && r.mass<10000));
  const paced=run('moving'), full=run('moving-full');
  assert.equal(paced.filter(r=>r.refresh).length,16);
  assert.ok(full.every(r=>r.refresh));
  assert.ok(paced.some(r=>r.changes>50));
  assert.ok(paced.every((r,i)=>Math.abs(r.mass-full[i].mass)<2000));
} finally {
  await page?.close().catch(()=>{});
  await browser?.close();
}
