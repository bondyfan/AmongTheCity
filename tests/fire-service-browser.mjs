// One WebGPU surface with the game's renderer, audio, Traffic and real
// incident coordinator. Synthetic street and damage site, no game boot.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const server=await createServer({server:{host:'127.0.0.1',port:5497,hmr:false,watch:null},logLevel:'error'});
const out=process.env.CAPTURE_DIR;
if (out) mkdirSync(out,{recursive:true});
let browser,page;
try {
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1040,height:620},serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if (m.type()==='error' || m.text().includes('[incidents]')) errors.push(m.text()); });
  await page.route('**/engine-check',r=>r.fulfill({contentType:'text/html',
    body:'<!doctype html><link rel="icon" href="data:,"><body style="margin:0"></body>'}));
  await page.goto(server.resolvedUrls.local[0]+'engine-check');
  await page.evaluate(async()=>{
    const audio=await import('/js/audio.js');
    window.addEventListener('click',audio.initAudio,{once:true});
  });
  await page.mouse.click(10,10);
  const api=await page.evaluate(async()=>{
    const T=await import('/libs/three.module.js');
    const {openRenderer}=await import('/js/webgpu/renderer.js');
    const {makeSky,updateSky}=await import('/js/sky.js');
    const {gradeFor}=await import('/js/postfx.js');
    const {climate}=await import('/js/climate.js');
    const gpu=await openRenderer(error=>console.error(error.message));
    document.body.append(gpu.canvas);
    if (!gpu.device || gpu.canvas.getContext('webgpu')!==gpu.context) throw Error('Missing active WebGPU context');
    const renderer={info:{render:{frame:0}},shadowMap:{needsUpdate:true},domElement:{width:1040,height:620}};
    const scene=new T.Scene(),sky=makeSky(scene),camera=new T.PerspectiveCamera(42,1040/620,.04,600);
    const frame={renderer,scene,sky,camera,climate,grade:gradeFor(0,0),
      settings:{preset:'medium',shadows:true,shadowRes:1024,ao:false,bloom:false,rays:false},blur:0,vertical:0,flare:0};
    function box(x,y,z,w,h,d,color) {
      const o=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));
      o.position.set(x,y,z);
      o.castShadow=o.receiveShadow=true;
      scene.add(o);
    }
    box(0,-.165,0,500,.3,200,0x93918a);
    box(0,-.06,0,500,.12,7,0x484b50);
    for (let i=-32;i<32;i++) box(i*6,.009,0,3,.01,.1,0xf4f5ee);
    const render=async(eye,look)=>{
      camera.position.fromArray(eye);
      camera.lookAt(...look);
      updateSky(sky,.48,camera,scene);
      renderer.toneMappingExposure=sky.exposure;
      gpu.render(frame);
      await gpu.device.queue.onSubmittedWorkDone();
    };
    await render([14,3,7],[6,2,18]);
    window.fixture={scene,camera,render,gpu,climate};
    return {api:gpu.canvas.getContext('webgpu')===gpu.context?'WebGPU':'unknown',adapter:gpu.label};
  });
  assert.equal(api.api,'WebGPU');
  console.log(api);
  await page.evaluate(async()=>{
    const {scene,camera,render,gpu,climate}=window.fixture;
    const {Traffic}=await import('/js/traffic.js');
    const {createIncidents}=await import('/js/incidents/index.js');
    const {BuildingModel,Debris}=await import('/js/destructible.js');
    const {buildingPlan}=await import('/js/interiors.js');
    const {buildingWallHex}=await import('/js/meshes.js');
    const {audioGraph,setListener}=await import('/js/audio.js');
    const vehicles={scene,cars:new Set()},world={heightAt:()=>0};
    const roads=[{t:'primary',w:7,d:1,v:50,ow:1,p:[[-325,0],[325,0]]}];
    const traffic=new Traffic({roads,signals:[]},vehicles,world);
    if (!traffic.edges.length) throw Error('Empty street');
    const house={_id:1,t:'residential',lv:3,h:10,o:[[-6,18],[18,18],[18,27],[-6,27]]};
    const plan=buildingPlan(house,[],[],0),debris=new Debris(scene,()=>0);
    plan.facades=false;
    plan.wallHex=buildingWallHex(house);
    const model=new BuildingModel(scene,house,plan,{debris},{shellOnly:true});
    model.bb={minX:-6,maxX:18,minZ:18,maxZ:27};
    model.addShell();
    model.blast(6,1.4,18,5);
    world.interiors={models:new Map([[1,model]])};
    world.solidAt=(x,y,z)=>model.occupied(x,y,z,.12);
    const incidents=createIncidents({scene,camera,world,traffic,vehicles,climate},{
      './fire-service.js':()=>import('/js/incidents/fire-service.js'),
      './flames.js':()=>import('/js/incidents/flames.js'),
    });
    await incidents.ready;
    if (incidents.layers.length!==2) throw Error('Missing layers '+incidents.layers);
    incidents.ignite({buildingId:1,x:6,y:1.4,z:18,groundY:0,radius:5});
    const {ctx,exterior}=audioGraph();
    const meter=ctx.createAnalyser();
    exterior.connect(meter);
    setListener(0,6,0,1);
    const f=incidents.active[0],engine=()=>scene.getObjectByName('HZS');
    function step(n) {
      for (let i=0;i<n;i++) {
        model.update(1/30);
        debris.update(1/30);
        incidents.update(1/30);
      }
    }
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    window.shot=async(stage,extra,eye,look)=>{
      for (let i=0;i<1400 && engine()?.userData.phase!==stage;i++) step(1);
      const u=engine();
      if (!u || u.userData.phase!==stage) throw Error('Missing phase '+stage+' at '+f.age);
      step(extra);
      await wait(115);
      const a=new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(a);
      const peak=Math.max(...a);
      const x=u.children[0].position.x;
      for (let i=0;i<3;i++) await render([eye[0]+x,eye[1],eye[2]],[look[0]+x,look[1],look[2]]);
      return {phase:u.userData.phase,x,peak,age:f.age,intensity:f.intensity,wetness:f.wetness,bones:gpu.draws.boneCount};
    };
    window.finish=async()=>{
      step(2400);
      const ended=!engine() && !incidents.active.length;
      incidents.dispose();
      model.dispose();
      meter.disconnect();
      gpu.dispose();
      await ctx.close();
      return ended;
    };
  });
  for (const [phase,delay,eye,look] of [
    ['approach',361,[9,3.8,11],[0,1.5,2]],
    ['deploy',40,[-6,2.7,11],[1,1.3,2]],
    ['water',25,[18,5,8],[0,2.15,9.1]],
    ['water',34,[-4,2.2,12],[0,1.1,11.4]],
    ['inspect',25,[10,3,11],[0,1,7]],
    ['leave',55,[9,3,9],[0,1,2]],
  ]) {
    const data=await page.evaluate(args=>window.shot(...args),[phase,delay,eye,look]);
    console.log(data);
    assert.deepEqual(errors,[]);
    assert.equal(data.phase,phase);
    if (phase==='approach') assert.ok(data.peak>.0001);
    if (phase==='water') assert.ok(data.wetness>0 && data.intensity<1 && data.peak<.0001 && data.bones>0);
    if (phase==='inspect') assert.equal(data.intensity,0);
    if (out) await page.screenshot({path:out+'/'+phase+'-'+delay+'.png'});
  }
  assert.ok(await page.evaluate(()=>window.finish()));
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server.close();
}
