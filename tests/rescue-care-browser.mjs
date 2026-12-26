// One local WebGPU scene, modelled citizens and the real game audio bus.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'vite';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const server = await createServer({server:{host:'127.0.0.1',port:5426,hmr:false,watch:null},logLevel:'error'});
const out = process.env.CAPTURE_DIR;
if (out) mkdirSync(out,{recursive:true});
let browser, page;
try {
  await server.listen();
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({viewport:{width:960,height:600},serviceWorkers:'block'});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
  const manifest = JSON.parse(readFileSync('public/assets/people/manifest.json'));
  manifest.avatars = manifest.avatars.filter(a=>['mm02','mf03','bm01'].includes(a.id));
  await page.route('**/assets/people/manifest.json',r=>r.fulfill({json:manifest}));
  await page.route('**/care-test',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0"></body>'}));
  await page.goto(server.resolvedUrls.local[0]+'care-test');
  await page.evaluate(async()=>{
    const audio = await import('/js/audio.js');
    window.addEventListener('click',audio.initAudio,{once:true});
  });
  await page.mouse.click(10,10);
  const info = await page.evaluate(async()=>{
    const T = await import('/libs/three.module.js');
    const {openRenderer} = await import('/js/webgpu/renderer.js');
    const {makeSky,updateSky} = await import('/js/sky.js');
    const {gradeFor} = await import('/js/postfx.js');
    const {climate} = await import('/js/climate.js');
    const {loadPeople} = await import('/js/characters/peopleload.js');
    const {makeCitizen} = await import('/js/citizen.js');
    const {RescueCrew} = await import('/js/rescue-crew.js');
    const {RESCUE_BANK,LINES,warmRescue} = await import('/js/rescue-voices.js');
    const {cachedSound,audioGraph,setListener} = await import('/js/audio.js');
    const renderer=new T.WebGLRenderer({antialias:true});
    const gpu=await openRenderer(error=>console.error(error.message));
    document.body.append(gpu.canvas);
    renderer.setSize(960,600);
    const scene=new T.Scene(), sky=makeSky(scene), camera=new T.PerspectiveCamera(36,1.6,.04,500);
    const frame={renderer,scene,sky,camera,climate,grade:gradeFor(0,0),
      settings:{preset:'medium',shadows:false,ao:false,bloom:false,rays:false},blur:0,vertical:0,flare:0};
    const floor = new T.Mesh(new T.PlaneGeometry(50,50),new T.MeshStandardMaterial({color:0x72787b}));
    floor.rotation.x=-Math.PI/2;
    scene.add(floor);
    if (!await loadPeople()) throw Error('Missing people');
    const cit=makeCitizen({avatar:'bm01',indoors:true},{faceDetail:true});
    cit.group.scale.setScalar(.9);
    scene.add(cit.group);
    const p={cit,mesh:cit.group,x:0,z:0,heading:0,dead:true,hp:0,free:1,state:'dead'};
    const car={x:5,z:3,y:0,heading:0,mesh:new T.Group()};
    let job,crew;
    window.beginCare=roll=>{
      crew?.dispose();
      p.resuscitation=null;
      job={p,confirmed:false,loaded:false};
      crew=new RescueCrew({scene,peds:{groundAt:()=>0},vehicles:{cars:[]},announce(){},
        rescueRoll:()=>roll},{job,car,funeral:false});
      for(let i=0;i<600 && !job.cpr;i++) crew.update(1/60);
      if(!job.cpr) throw Error(crew.phase);
    };
    warmRescue();
    const {ctx,exterior}=audioGraph();
    const meter=ctx.createAnalyser();
    meter.fftSize=8192;
    exterior.connect(meter);
    setListener(0,-2,0,1);
    const wait = ms=>new Promise(r=>setTimeout(r,ms));
    for(let i=0;i<120 && !cachedSound(RESCUE_BANK);i++) await wait(50);
    const bank=cachedSound(RESCUE_BANK);
    if(!bank) throw Error('Missing audio');
    for (const [key,[,start,ms]] of Object.entries(LINES)) {
      const samples=bank.getChannelData(0).subarray(start*bank.sampleRate/1000,(start+ms)*bank.sampleRate/1000);
      if(!samples.some(x=>Math.abs(x)>.15)) throw Error('Silent '+key);
    }
    camera.position.set(1,1.6,-2);
    camera.lookAt(0,.5,0);
    updateSky(sky,.5,camera,scene);
    gpu.render(frame);
    await gpu.device.queue.onSubmittedWorkDone();
    window.beginCare(.5);
    const pt=v=>v.toArray().map(x=>+x.toFixed(3));
    window.view=async(t,angle)=>{
      for (let i=0;i<3200 && !job.cpr.done && job.cpr.elapsed<t-.00001;i++)
        crew.update(Math.min(1/60,t-job.cpr.elapsed));
      camera.position.fromArray(angle);
      camera.lookAt(0,t>=29 ? .79 : angle[1]>2 ? .34 : .53,.19);
      updateSky(sky,.5,camera,scene);
      renderer.toneMappingExposure=sky.exposure;
      const samples=new Float32Array(meter.fftSize);
      let peak=0;
      for(let i=0;i<4;i++) {
        gpu.render(frame);
        await gpu.device.queue.onSubmittedWorkDone();
        await wait(90);
        meter.getFloatTimeDomainData(samples);
        peak=Math.max(peak,...samples);
      }
      const m = crew.actors[0].body.joints(), f = crew.actors[1].body.joints(), c = cit.joints();
      return { t,stage:job.cpr.stage, dead:p.dead, hp:p.hp, chest:pt(c.chest), head:pt(c.head), left:pt(m.handL),right:pt(m.handR),
        knee:pt(m.lowerLegR),shoulder:pt(m.upperArmR), neck:pt(f.handL), phone:pt(f.handR),ear:pt(f.head),
        caption:document.body.innerText, peak, bones:gpu.draws.boneCount };
    };
    window.cleanup=()=>{ crew.dispose();cit.dispose();gpu.dispose();renderer.dispose();meter.disconnect();return ctx.close(); };
    return {gpu:gpu.label,voices:bank.duration,models:[...crew.actors.map(a=>a.body.avatar.id),cit.avatar.id]};
  });
  console.log(info);
  const samples = [];
  for (const [name,t,angle] of [
    ['start',.12,[1.1,1.6,-2]],['up',2.643,[.65,1.15,-1.92]],['down',2.918,[.65,1.15,-1.92]],
    ['check',8.8,[.65,1.15,-1.92]],['retry',15.35,[-.5,2.4,-1.2]],['phone',32,[-2.2,1.65,-2.2]],
    ['gps',41.4,[-.6,1.45,-3.15]],['hangup',49.25,[1.55,1.25,2.9]],
    ['before',22.2,[.65,1.15,-1.92]],['pulse',22.85,[.65,1.15,-1.92]]]) {
    if (name==='before') await page.evaluate(()=>window.beginCare(0));
    const sample=await page.evaluate(([t,angle])=>window.view(t,angle),[t,angle]);
    console.log(JSON.stringify(sample));
    samples.push(sample);
    if (out) await page.screenshot({path:out+'/'+name+'.png'});
  }
  await page.evaluate(()=>window.cleanup());
  assert.deepEqual(errors,[]);
  assert.deepEqual(info.models,['mm02','mf03','bm01']);
  const [start,up,down,check,retry,phone,gps,hangup,before,pulse]=samples;
  assert.ok(up.shoulder[1]-down.shoulder[1]>.04 && up.chest[1]-down.chest[1]>.012);
  assert.ok(up.right[1]-down.right[1]>.03 && up.bones>0);
  for (const pose of [up,down]) for (const hand of [pose.left,pose.right])
    assert.ok(Math.hypot(hand[0]-pose.chest[0],hand[2]-pose.chest[2])<.11);
  assert.equal(retry.stage,'retry');
  assert.match(gps.caption,/GPS/);
  assert.equal(hangup.caption,'');
  assert.ok(hangup.dead && before.dead && !pulse.dead && pulse.hp>0);
  assert.ok(pulse.chest[1]-before.chest[1]>.012);
  assert.match(pulse.caption,/Mám puls|tep je zpátky/);
  for(const s of [start,check,phone,pulse]) assert.ok(s.peak>.01,'Voice on the game bus at '+s.t);
} finally {
  await page?.close();
  await browser?.close();
  await server.close();
}
