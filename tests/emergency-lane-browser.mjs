// One local guest. No room traffic, account services or score submission.
// Use atc-heavy, CAPTURE_DIR and (if needed) PLAYWRIGHT_MODULE.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const dir=process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy and CAPTURE_DIR');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
const errors=[];
try {
  await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1100,height:660},serviceWorkers:'block'});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,320))});
  page.on('console',m=>{
    if (/GPUValidation|WebGPU:|Invalid ShaderModule/.test(m.text())) errors.push(m.text().slice(0,220));
    if (m.text().startsWith('[emergency]')) console.log(m.text());
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',v:2,resScale:1,graphicsApi:'webgpu',
      season:'summer',weather:'clear',traffic:0,peds:0,police:0,volume:0,mouseLook:false,chatter:false}));
    localStorage.setItem('atc-look','1-m01-m01');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:611,z:-258.8,heading:-Math.PI/2},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.deviceForGame=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && deviceForGame() &&
    __atc.game.mode==='play' && __atc.police && __atc.world.ready(__atc.player.pos),null,{timeout:145000});
  const device=await page.evaluate(async()=>{
    const d=deviceForGame();
    await d.queue.onSubmittedWorkDone();
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
    return {api:__atc.graphicsApi,gpu:d.adapterInfo?.vendor,chip:d.adapterInfo?.architecture,
      choice:__atc.career.live().choice,online:!!__atc.net};
  });
  console.log(device);
  assert.ok(device.choice.realistic && device.choice.freeroam && !device.online);
  assert.ok(device.gpu && device.chip && device.api==='webgpu');
  // Let the neighbourhood and scheduled traffic settle before dispatch.
  await page.waitForTimeout(5000);
  await page.evaluate(async()=>{
    const audio=await import('/js/audio.js');
    window.addEventListener('pointerdown',audio.initAudio,{once:true,capture:true});
  });
  await page.mouse.click(14,12);
  const data=await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {Group}=await import('/libs/three.module.js');
    const {bodyGap}=await import('/js/traffic-clearance.js');
    const {laneAt}=await import('/js/ailane.js');
    const {audioGraph}=await import('/js/audio.js');
    const {traffic:t,player,vehicles,police,ambulance:a,camera,scene}=__atc;
    const d=deviceForGame();
    const sensors=[],peak={};
    const {ctx}=audioGraph();
    // Record only the two instrumented warning voices, upstream of master
    // volume. No microphone, external audio, system sound or ambient tracks.
    const mix=ctx.createMediaStreamDestination(),gain=ctx.createGain();
    gain.gain.value=16;
    gain.connect(mix);
    const stream=document.querySelector('#atc-webgpu').captureStream(25);
    stream.addTrack(mix.stream.getAudioTracks()[0]);
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:2300000});
    const chunks=[];
    recorder.ondataavailable=event=>chunks.push(event.data);
    const movie=new Promise(resolve=>{
      recorder.onstop=()=>{
        for (const track of stream.getTracks()) track.stop();
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));
      };
    });
    const osc=ctx.createOscillator.bind(ctx);
    ctx.createOscillator=()=>{
      const s=osc(),connect=s.connect.bind(s);
      s.connect=(node,...args)=>{
        if (s.type==='triangle' && node.gain) {
          const meter=ctx.createAnalyser();
          node.connect(meter);
          meter.connect(gain);
          const voice={s,meter,buf:new Float32Array(meter.fftSize)};
          sensors.push(voice);
          s.addEventListener('ended',()=>{ voice.stopped=true; });
        }
        return connect(node,...args);
      };
      return s;
    };
    const candidates=t.edges.filter(e=>!e.mw && e.twin && !e.road.br && !e.road.tun && !t.kerbOf?.(e.road)
      && e.road.w>=6.9 && e.len>117 && Math.hypot(e.mx-player.pos.x,e.mz-player.pos.z)<290 &&
      Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z)>e.len*.996)
      .sort((a,b)=>Math.hypot(a.mx-621,a.mz+252.7,a.len-129)-Math.hypot(b.mx-621,b.mz+252.7,b.len-129));
    const at=(e,s,off=0)=>laneAt([{e,base:0}],0,0,s,off,{});
    const e=candidates.find(e=>{
      const q=at(e,e.len/2);
      return Math.abs((player.pos.x-q.x)*q.dz-(player.pos.z-q.z)*q.dx)>4 &&
        ![...(t.parkedHulls ?? []),...t.cars].some(c=>Math.hypot(c.x-q.x,c.z-q.z)<60 &&
          Math.abs((c.x-q.x)*q.dz-(c.z-q.z)*q.dx)<e.road.w/2+.5);
    });
    if(!e) throw Error('No clear two-way approach '+JSON.stringify(candidates.slice(0,5).map(e=>[e.road.n,e.mx,e.mz,e.len])));
    const mid=e.len/2, q=at(e,mid), now=t.now();
    const road={name:e.road.n,w:e.road.w,length:e.len,x:q.x,z:q.z};
    console.log('[emergency]',JSON.stringify(road));
    const cars=[];
    for (const dir of [1,-1]) for(const delta of [-7,0,7]) {
      const edge=dir===1 ? e : e.twin, startS=mid+delta;
      const p=t._fixed({key:'fixture'+cars.length,kind:'octavia',seed:300+cars.length,t0:now,tEnd:now+150,vK:1,
        route:[{e:edge,base:-startS,turnIn:0,turnOut:0}],startS,len:edge.len-startS,stops:[],
        color:[0x1e5469,0x646e77,0x9f1f0f,0x333333,0xdedfdc,0x0e2e77][cars.length]});
      p.stops=null;p.nwait=90;
      t._nomTo(p,now);t._attach(p,now,t._nomPose(p,now));
      if (!p.car) throw Error('No queue slot '+cars.length);
      cars.push(p.car);
    }
    const target=at(e,mid+48,5),patient={...target,y:cars[0].y,heading:0,mesh:new Group(),hp:18,state:'down'};
    // Isolate the staged patient from the crowd. Use the actual in-game
    // service, patrol, timetable, update loop, vehicles and WebGPU renderer.
    a.peds=Object.assign(Object.create(a.peds),{peds:[patient]});
    a._ambientAt=Infinity;
    const job={p:patient,age:0,attempt:0,confirmed:false};
    if (!a.dispatch(job,{e,s:mid-34,path:[],length:82,walk:5})) throw Error('No ambulance');
    const van=job.unit;
    const stop=mid+28,cordon={...target,route:{e,s:mid-50},next:new Map(),stops:new Map([[e,stop]]),
      speedLimit:u=>Math.sqrt(9*Math.max(0,stop-u.s)),near:u=>stop-u.s<1,heading:()=>0,
      post:r=>({x:r.x,z:r.z,speed:0}),pose(){}};
    const cop=cordon.unit=police.dispatchScene(cordon);
    if (!cop?.car) throw Error('No police dispatch');
    const all=[...cars,van.car,cop.car],photos=[],frames=[];
    const pose=c=>({x:c.x,z:c.z,h:c.heading});
    const start=cars.map(pose),prev=cars.map(pose);
    const steering=cars.map(()=>({right:0,left:0,maxSlip:0,maxOut:0,forwardAtPeak:0,forward:0,held:0,minOffset:Infinity}));
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    const detail=[];
    const render=WorldRenderer.prototype.render;
    return await new Promise((resolve,reject)=>{
      let min=Infinity,lit=[new Set(),new Set()],cleared=false,arrivedAt;
      recorder.start();
      const timer=setTimeout(()=>reject(Error('Timeout '+JSON.stringify(frames.at(-1)))),110000);
      WorldRenderer.prototype.render=function(frame) {
        try {
          if (__atc.graphicsApi!=='webgpu' || this.device!==d || deviceForGame()!==d) throw Error('Device changed');
          const along=c=>(c.x-q.x)*q.dx+(c.z-q.z)*q.dz;
          const cross=c=>(c.z-q.z)*q.dx-(c.x-q.x)*q.dz;
          const sa=along(van.car),sp=along(cop.car);
          const height=cars[0].y;
          const zoom=Math.max(0,Math.min(1,(sp+20)/45));
          camera.position.set(q.x-q.dx*4-q.dz*11,height+21+zoom*7,q.z-q.dz*4+q.dx*11);
          camera.lookAt(q.x,height+.5,q.z);
          camera.fov=49;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
          const result=render.call(this,frame);
          if (!cars.every(c=>vehicles.cars.has(c) && t.cars.has(c))) throw Error('Lost a civilian');
          for(const [i,c] of all.entries()) for(const o of all.slice(i+1))
            min=Math.min(min,bodyGap(c.x,c.z,c.heading,c.len,c.wid,o.x,o.z,o.heading,o.len,o.wid));
          for (const [i,c] of [van.car,cop.car].entries()) if (c._cop?.st) lit[i].add(c._cop.st);
          for (const voice of sensors) {
            const {s,meter,buf}=voice;
            const f=Math.round(s.frequency.value);
            if (![540,720,465,620].includes(f)) continue;
            voice.siren=true;
            meter.getFloatTimeDomainData(buf);
            peak[f]=Math.max(peak[f]??0,...buf);
          }
          const frameNo=frames.length;
          // Measure the rendered poses, not the target lanes. A car steering
          // along an arc advances tangent to its mid-step heading.
          const turn=cars.map((c,i)=>{
            const s=start[i],p=prev[i],r=steering[i];
            const yaw=wrap(s.h-c.heading)*180/Math.PI;
            const h=p.h+.5*wrap(c.heading-p.h);
            r.maxSlip=Math.max(r.maxSlip,Math.abs((c.x-p.x)*Math.cos(h)-(c.z-p.z)*Math.sin(h)));
            r.right=Math.max(r.right,yaw);
            r.left=Math.max(r.left,-yaw);
            r.forward=-(c.x-s.x)*Math.sin(s.h)-(c.z-s.z)*Math.cos(s.h);
            const out=(c.x-s.x)*Math.cos(s.h)-(c.z-s.z)*Math.sin(s.h);
            if (out>r.maxOut) { r.maxOut=out; r.forwardAtPeak=r.forward; }
            if (sa>=along(c) && sp-cop.car.len/2<along(c)+c.len/2) {
              r.held++;
              r.minOffset=Math.min(r.minOffset,Math.abs(cross(c)));
            }
            prev[i]=pose(c);
            return +yaw.toFixed(3);
          });
          const row={frameNo,sa,sp,van:van.speed,cop:cop.speed,stage:[van.mode,cop.mode],
            turn,forward:steering.map(r=>+r.forward.toFixed(3)),
            angle:Math.asin(Math.sin(cop.heading)*q.dz-Math.cos(cop.heading)*q.dx),lateral:all.map(c=>+cross(c).toFixed(3)),
            givingWay:cars.filter(c=>c.ai.refuge?.out).length,min};
          frames.push(row);
          const snap=label=>photos.push([label,this.canvas.toDataURL('image/jpeg',.91)]);
          if (!detail.length && Math.max(...turn)>8) detail.push(['turn-out',this.canvas.toDataURL('image/jpeg',.91)]);
          if (detail.length===1 && Math.min(...turn)<-8) detail.push(['turn-in',this.canvas.toDataURL('image/jpeg',.91)]);
          if (frameNo===0) snap('01-start');
          if (sa>=-2 && photos.length===1) snap('02-ambulance');
          if (sp>=-2 && photos.length===2) snap('03-police');
          if (sp>13 && !cleared) {snap('04-clear');cleared=true;}
          if (frameNo%90===0) console.log('[emergency]',JSON.stringify(row));
          if (van.mode===4 && cop.mode==='parked' && !row.givingWay && cars.every(c=>c.speed<.05))
            arrivedAt ??= ctx.currentTime;
          if (ctx.currentTime-arrivedAt>.6 || frameNo>1800) {
            const silent=sensors.filter(v=>v.siren).every(v=>v.stopped);
            snap('05-stop');clearTimeout(timer);
            WorldRenderer.prototype.render=render;
            recorder.stop();
            movie.then(video=>resolve({video,photos:photos.concat(detail),report:{road,min,steering,first:frames[0],last:row,lit:lit.map(s=>[...s]),peak,silent,frames}}));
          }
          return result;
        } catch(e) {clearTimeout(timer);reject(e);return render.call(this,frame);}
      };
    });
  });
  const {frames,...result}=data.report;
  console.log(result,errors);
  await writeFile(join(dir,'prujezd.webm'),Buffer.from(data.video.split(',')[1],'base64'));
  for (const [label,url] of data.photos) await writeFile(join(dir,label+'.jpg'),Buffer.from(url.split(',')[1],'base64'));
  await writeFile(join(dir,'webgpu.json'),JSON.stringify({device,...result,errors,frames},null,2));
  assert.deepEqual(errors,[]);
  assert.ok(result.steering.every(r=>r.forwardAtPeak>2 && r.forward>r.forwardAtPeak+2 &&
    r.maxOut>.4 && r.right>4 && r.left>4 && r.maxSlip<.01));
  assert.ok(result.min>.12 && result.lit.every(s=>s.length===2));
  assert.ok(result.last.sp>17 && result.last.sa>32 && result.last.givingWay===0 && Math.abs(result.last.angle)<.14);
  assert.ok(result.last.lateral.slice(0,6).every(x=>Math.abs(Math.abs(x)-2.1)<.05));
  assert.deepEqual(result.last.stage,[4,'parked']);
  assert.ok(result.silent && result.last.lateral[7]>1.3);
  assert.ok(frames.some(r=>r.sa>0 && r.sp<0 && r.givingWay===6));
  assert.ok(result.steering.every(r=>r.held>0 && r.minOffset>2.5));
  assert.ok([465,620,540,720].every(f=>result.peak[f]>0));
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
