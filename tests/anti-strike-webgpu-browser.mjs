// One game page, local assets and synthetic match snapshots only.
// Run through atc-heavy with a capture directory as the first argument.
import assert from 'node:assert/strict';
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { lifecycle } from './anti-strike-gpu-lifecycle.mjs';

const out=process.argv[2];
if(!process.env.ATC_HEAVY_SLOT || !out)throw Error('Use atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
mkdirSync(out,{recursive:true});
const errors=[],checks={errors,frames:[]};
let server,browser,page;
try {
  server=await createServer({server:{host:'127.0.0.1',port:5443,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block'});
  page.on('console',m=>{if(['warning','error'].includes(m.type()))console.log(m.text().slice(0,600));if(m.type()==='error')errors.push(m.text());});
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message);});
  const base=server.resolvedUrls.local[0];
  const manifest=JSON.parse(readFileSync('public/assets/people/manifest.json'));
  manifest.avatars=manifest.avatars.filter(a=>['m01','m07','m11','f01','f03','f05','pm03'].includes(a.id));
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.route('**/assets/people/manifest.json',r=>r.fulfill({json:manifest}));
  await page.route('**/strike-view',r=>r.fulfill({contentType:'text/html',body:
    '<!doctype html><link rel="stylesheet" href="/css/anti-strike-match.css"><body style="margin:0;overflow:hidden"></body>'}));
  await page.goto(base+'strike-view');
  // Sample the browser compositor as well as the GPU attachments. A hidden
  // canvas or an opaque overlay could otherwise pass a pixel readback.
  const composite=async png=>page.evaluate(async base64=>{
    const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
    const c=new OffscreenCanvas(80,45).getContext('2d');
    c.drawImage(bitmap,0,0,80,45);bitmap.close();
    const data=c.getImageData(0,0,80,45).data;
    let sum=0,sq=0;
    for(let i=0;i<data.length;i+=4){
      const light=(data[i]+data[i+1]+data[i+2])/3;
      sum+=light;sq+=light*light;
    }
    const mean=sum/3600;
    return [Math.round(mean),Math.round(Math.sqrt(sq/3600-mean*mean))];
  },png.toString('base64'));
  const capture=async (name,...args)=>{
    const info=await page.evaluate(args=>window.draw(...args),args);
    assert.ok(info.context && info.device && info.frames && info.luminance>8 && info.spread>10,JSON.stringify(info));
    info.composite=await composite(await page.screenshot({path:join(out,name+'.png')}));
    assert.ok(info.composite[0]>8 && info.composite[1]>10);
    checks.frames.push({name,...info});
    console.log(name,JSON.stringify(info));
  };
  checks.prepared=await page.evaluate(async()=>{
    const T=await import('/libs/three.module.js');
    const {openRenderer}=await import('/js/webgpu/renderer.js');
    const {matchFrame}=await import('/js/anti-strike/match-gpu.js');
    const {createView}=await import('/js/anti-strike/match-view.js');
    const {buildHall}=await import('/js/anti-strike/hall-mesh.js');
    const {projectionCamera,hallOriginZ,entryFov,eyeHeight}=await import('/js/anti-strike/hall-camera.js');
    const {spawn}=await import('/js/anti-strike/match-route.js');
    const {DREAM_MS}=await import('/js/anti-strike/hall-party.js');
    const counts=new WeakMap();
    for(const key of ['createRenderPipeline','createRenderPipelineAsync']){
      const create=GPUDevice.prototype[key];
      GPUDevice.prototype[key]=function(desc){
        counts.set(this,(counts.get(this)??0)+1);
        return create.call(this,desc);
      };
    }
    const {loadPeople}=await import('/js/characters/peopleload.js');
    const {HALL}=await import('/js/anti-strike/hall-site.js');
    const {Round}=await import('/js/anti-strike/match-rules.js');
    const assertGPU=gpu=>{
      const context=gpu.canvas.getContext('webgpu');
      const info={context:context instanceof GPUCanvasContext && context===gpu.context,
        device:gpu.device instanceof GPUDevice && context.getConfiguration().device===gpu.device,
        format:context.getConfiguration().format,label:gpu.label};
      if(!info.context||!info.device)throw Error('WebGPU not active');
      return info;
    };
    const city=await openRenderer(reason=>console.error(reason.message));
    Object.assign(window,{assertGPU,city});
    document.body.append(city.canvas);
    const cityInfo=assertGPU(city);
    if(!await loadPeople())throw Error('No avatars');
    const session={id:'local-proof',mode:'bomb',players:['a','b','c','d'],mapId:'dead-dust'};
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(67,innerWidth/innerHeight,.04,400);
    const sun=new T.DirectionalLight(0xffecc9,2.38),hemi=new T.HemisphereLight(0xd0eeff,0xffd095,1.64);
    sun.target.position.set(HALL.x,HALL.y,HALL.z+110);
    sun.position.copy(sun.target.position).add(new T.Vector3(-42,69,32));
    sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
    Object.assign(sun.shadow.camera,{left:-70,right:70,top:70,bottom:-70,near:.2,far:190});
    sun.shadow.camera.updateProjectionMatrix();scene.add(sun,sun.target,hemi);
    const frame=matchFrame(scene,camera,{sun,hemi});
    frame.sky.sunDir.subVectors(sun.position,sun.target.position).normalize();
    Object.assign(frame.renderer.domElement,{width:innerWidth,height:innerHeight});
    const hall=buildHall(scene),group=hall.group;
    const tickets={phase:'dream',party:session,net:{uid:'a'},mode:session.mode,
      start:0,clock:()=>tickets.progress*DREAM_MS};
    const player={pos:{x:HALL.x-7,y:HALL.y,z:HALL.z+116}};
    const pitch=.115;
    const seat=spawn(0);
    camera.position.copy(group.position).add(new T.Vector3(seat.z,eyeHeight,hallOriginZ-seat.x));
    camera.rotation.set(pitch,0,0,'YXZ');
    const players=['a','b','c','d','e','f','g','h'];
    const checkSeat=(end,i)=>{
      const s=spawn(i);
      if(Math.abs(end.position.x-HALL.x-s.z)>.001 || Math.abs(end.position.z-HALL.z-hallOriginZ+s.x)>.001 ||
         Math.abs(end.position.y-HALL.y-eyeHeight)>.001 || Math.abs(end.rotation.x)>.001 ||
         Math.abs(end.rotation.y)>.001 || end.fov!==entryFov || end.near>=eyeHeight/Math.tan(end.fov*Math.PI/360))
        throw Error('Camera mismatch '+i);
    };
    players.forEach((uid,i)=>checkSeat(projectionCamera(camera,{...tickets,clock:()=>DREAM_MS,
      progress:1,party:{players},net:{uid}}),i));
    const root=document.createElement('div'),controller=new AbortController();
    root.id='anti-match';root.style.visibility='hidden';root.inert=true;
    document.body.append(root);
    const controls={},view=createView(root,controls,session,0,()=>{},controller.signal);
    view.onError=reason=>console.error(reason.message);
    if(!await view.ready)throw Error('No first frame');
    const gpu=view.renderer,matchInfo=assertGPU(gpu);
    if(city.device===gpu.device || !gpu.frames)throw Error('Arena requires its own prepared surface');
    const round=new Round(session,0);
    const sample=document.createElement('canvas');
    sample.width=80;sample.height=45;
    const c=sample.getContext('2d',{willReadFrequently:true});
    let ticks=0,now=10000;
    window.draw=async(step,angle=pitch,moving=false)=>{
      const isHall=typeof step==='number',active=isHall?city:gpu;
      const info=assertGPU(active);
      if(isHall){
        tickets.progress=step;
        hall.step(.016,player,tickets,0);
        camera.position.x=HALL.x+(moving?-7:seat.z);
        camera.rotation.set(angle,moving?.32:0,0,'YXZ');
        frame.camera=moving?projectionCamera(camera,tickets):camera;
        if(moving)view.preview(step);
        city.render(frame);ticks++;
        if(moving && step>=.87)checkSeat(frame.camera,0);
      } else {
        view.preview(1);root.style.visibility='';root.inert=false;
        const state=round.snapshot(1);
        controls.pitch=angle;
        const [p,q,r,s]=state.players;
        if(step!=='entry'){
          state.phase='live';state.until=now+80000;
          state.players.forEach((v,i)=>Object.assign(v,{armed:true,team:i%2,slot:2,mag:30,reserve:150}));
          Object.assign(p,{x:7,z:30,yaw:0});
          Object.assign(q,{x:8.45,z:25,yaw:Math.PI});
          Object.assign(r,{x:4.7,z:24,yaw:Math.PI-.4});
          Object.assign(s,{x:11,z:24,yaw:Math.PI+.4});
          controls.yaw=0;
          if(step==='market'){
            Object.assign(p,{x:0,z:13});
            Object.assign(q,{x:2,z:5});
            Object.assign(r,{x:-2,z:8});
            Object.assign(s,{x:-4,z:6});
          }
          if(step==='aim')Object.assign(p,{slot:1,zoom:.42});
          if(step==='tracer')state.effects=[[0,2,q.x,1.47,q.z,1]];
          if(step==='blast')Object.assign(state,{phase:'result',reason:'blast',winner:1,
            until:now+3700,bomb:{x:7,z:24,name:'A'}});
        }
        now+=50;
        view.apply(state,now);
        const samples=state.players.map(({x,z,pitch,yaw,speed})=>({x,z,pitch,yaw,speed}));
        if(step==='entry' && angle)Object.assign(samples[1],{x:-49,z:.69,yaw:Math.PI*.42});
        view.render(.016,now+(step==='blast'?230:2),samples);
      }
      c.drawImage(active.canvas,0,0,80,45);
      const data=c.getImageData(0,0,80,45).data;
      let sum=0,sq=0;
      for(let i=0;i<data.length;i+=4){
        const l=(data[i]+data[i+1]+data[i+2])/3;
        sum+=l;sq+=l*l;
      }
      await active.device.queue.onSubmittedWorkDone();
      const mean=sum/3600;
      return {...info,frames:isHall?ticks:gpu.frames,luminance:Math.round(mean),spread:Math.round(Math.sqrt(sq/3600-mean*mean)),
        step,angle,armed:view.equipment.slot,pipelines:counts.get(active.device),
        preview:moving?getComputedStyle(view.canvas).visibility:undefined};
    };
    window.release=()=>{
      controller.abort();view.dispose();root.remove();hall.dispose();
    };
    return {cityInfo,matchInfo,alignedSeats:players.length,hidden:root.style.visibility,frames:gpu.frames,
      pipelines:counts.get(gpu.device)};
  });
  assert.equal(checks.prepared.hidden,'hidden');
  await capture('01-hala',0);
  await capture('02-promena',.53);
  await capture('03-projekce',1);
  await capture('14-vyhled',.235,-.03,true);
  await capture('15-vysun',.67,-.03,true);
  checks.sweep=await page.evaluate(async()=>{
    const samples=[];
    for(let i=0;i<30;i++)samples.push(await window.draw(i/30,-.03,true));
    return samples.map(({luminance,spread})=>[luminance,spread]);
  });
  assert.ok(checks.sweep.every(([light,detail])=>light>8 && detail>10));
  checks.handover=[];
  for(let i=0;i<=10;i++) {
    await page.evaluate(t=>window.draw(t,-.03,true),.85+i*.015);
    checks.handover.push(await composite(await page.screenshot()));
  }
  assert.ok(checks.handover.every(([light,detail])=>light>8 && detail>10));
  await capture('11-prolinani',.93,-.03,true);
  await capture('12-pripraveno',.997,-.03,true);
  assert.equal(checks.frames.at(-1).preview,'visible');
  await capture('13-predani','entry',0);
  await capture('04-vstup','entry');
  await capture('05-dvur','live',.04);
  await capture('10-namesti','market',.14);
  await capture('06-podlaha','live',-.42);
  await capture('07-vystrel','tracer',-.09);
  await capture('08-pistole','aim',-.08);
  await capture('09-vybuch','blast',0);
  for(const step of ['tracer','blast']) {
    const index=checks.frames.findIndex(frame=>frame.step===step);
    const count=checks.frames[index].pipelines;
    assert.ok(count>0);
    assert.equal(count,checks.frames[index-1].pipelines,'Unexpected first-use pipeline '+step);
  }
  await page.evaluate(()=>window.release());
  checks.lifecycle=await page.evaluate(lifecycle);
  console.log('lifecycle',checks.lifecycle);
  await page.evaluate(()=>window.city.dispose());
  assert.deepEqual(errors,[]);
} finally {
  writeFileSync(join(out,'checks.json'),JSON.stringify(checks,null,2));
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
