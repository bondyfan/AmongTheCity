// One seeded civilian trip on a streamed street. The regular dispatch,
// traffic, police controller and WebGPU renderer run the whole stop.
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const dir=process.env.CAPTURE_DIR;
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const cacheDir=await mkdtemp(join(tmpdir(),'atc-patrol-'));
const errors=[];
let server,browser,page;
try {
  if (dir) await mkdir(dir,{recursive:true});
  server=await createServer({cacheDir,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block'});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,500));});
  page.on('console',m=>{
    if (/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL/.test(m.text())) errors.push(m.text().slice(0,250));
    if (m.text().startsWith('[crew]')) console.log(m.text());
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,preset:'medium',
      resScale:1,traffic:60,peds:0,police:.7,volume:.55,chatVoice:true,mouseLook:false,season:'summer',weather:'clear'}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:650,z:-258.8,heading:-Math.PI/2},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.deviceForGame=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded',timeout:90000});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && deviceForGame() &&
    __atc.game.mode==='play' && __atc.streetDispatch && __atc.world.ready(__atc.player.pos) &&
    !document.getElementById('enter-overlay'),null,{timeout:150000});
  const graphics=await page.evaluate(async()=>{
    const d=deviceForGame();
    if (!(d instanceof GPUDevice) || __atc.graphicsApi!=='webgpu' || __atc.net) throw Error('Offline WebGPU required');
    await d.queue.onSubmittedWorkDone();
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
    __atc.streetDispatch.delay=65;
    return {api:__atc.graphicsApi,gpu:d.adapterInfo?.vendor,chip:d.adapterInfo?.architecture};
  });
  console.log(graphics);
  await page.keyboard.press('Shift');
  // Wait for the opening camera and the dispatcher's own availability gate.
  await page.waitForFunction(()=>__atc.streetDispatch.delay<64,null,{timeout:40000});
  const result=await page.evaluate(async ({capture,tall,female})=>{
    const {audioGraph,cachedSound}=await import('/js/audio.js');
    if (audioGraph()?.ctx.state!=='running') throw Error('Audio not unlocked');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {laneAt}=await import('/js/ailane.js');
    const {makeCitizen}=await import('/js/citizen.js');
    // Load these before setViewer. Yielding after it allows the next
    // game frame to replace the seeded approach with the player camera.
    const {setCrewRole}=await import('/js/cardoor.js');
    const {driverArch}=await import('/js/driver-voice.js');
    const {camera,streetDispatch:d,player,traffic:t,wanted,police}=__atc;
    const event=d.pursuit, now=t.now(), eye=player.pos, options=[];
    for (const e of t.edges) {
      if (e.len<128 || e.mw || e.road.br || e.road.w<6 || e.speed>16 || e.speed<8) continue;
      const at=s=>laneAt([{e,base:0}],0,0,s,0,{});
      const start=at(36), end=at(36+e.speed*5);
      const dx=eye.x-start.x,dz=eye.z-start.z,along=dx*start.dx+dz*start.dz;
      const miss=Math.abs(dx*start.dz-dz*start.dx);
      if (along<28 || miss>62 || Math.hypot(dx,dz)>145 || Math.hypot(dx,dz)<45) continue;
      const score=Math.hypot(eye.x-end.x,eye.z-end.z)+Math.max(0,180-e.len)+
        100*(1-start.dx*end.dx-start.dz*end.dz);
      options.push({e,score,start});
    }
    const choice=options.sort((a,b)=>a.score-b.score)[0];
    if (!choice) throw Error('No approach on '+t.edges.length+' roads near '+JSON.stringify([eye.x,eye.z]));
    const {e,start}=choice;
    t.setViewer({x:eye.x,z:eye.z,dirX:start.dx,dirZ:start.dz,hideR:220});
    const p=t._sched('0,0/0',4321,now,1,e,36);
    p.routeM=p.routeEnd=e.len-36;
    p.kind='octavia';
    t._nomTo(p,now);
    t._attach(p,now,t._nomPose(p,now));
    if (female) {
      for (let seed=0;seed<32 && driverArch(p.car)[0]!=='f';seed++) setCrewRole(p.car,'civilian',seed);
      police.officers._bodies.push(makeCitizen({avatar:'pf01',archetype:'f30',role:'police'}));
    }
    event.random=()=>.5;
    // Optional repeat of the tall cap case, using the normal body pool.
    if (tall) {
      for (const avatar of ['pm03','pm06'])
        police.officers._bodies.push(makeCitizen({avatar,archetype:'m30',role:'police'}));
    }
    console.log('[crew] approach',e.road.n,e.len,p.car?.speed,t.patrolP);
    // Another streamed trip can outrank this one on a different clock.
    // Limit only the synchronous candidate list. Police dispatch, lane
    // clearance and the actual drive still see all surrounding traffic.
    let started;
    try {
      event.ctx.traffic=Object.create(t,{cars:{value:new Set([p.car])}});
      started=event.start();
    } finally { event.ctx.traffic=t; }
    if (!started || event.suspect!==p.car)
      throw Error('Seeded stop failed to dispatch '+JSON.stringify([event.phase,!!p.car,event.available()]));
    const suspect=event.suspect, heard=[], mouths=[0,0], peaks=[];
    const meter=audioGraph().ctx.createAnalyser();
    const signal=new Float32Array(meter.fftSize);
    const car=event.patrol, u=car.pursuit, crew=car.patrolCrew, st=car.mesh.userData.carState;
    const people=crew.members.map(r=>r.body), ids=car.crewIds.slice(), photos=[], samples=[];
    const render=WorldRenderer.prototype.render;
    const local=(x,y,z)=>new camera.position.constructor(x,y,z).applyAxisAngle(
      new camera.position.constructor(0,1,0),car.heading).add(car.mesh.position);
    return await new Promise((resolve,reject)=>{
      let parkedAt, frames=0, last='', elbowClearance=Infinity;
      const done=err=>{
        WorldRenderer.prototype.render=render;
        clearTimeout(timeout);
        if (err) reject(err);
        else resolve({photos,samples,frames,heard,mouths,peaks,elbowClearance,avatars:people.map(b=>b.avatar?.id),road:e.road.n,
          departure:{speed:car.speed,metres:parkedAt.distanceTo(car.mesh.position),siren:car.siren}});
      };
      const timeout=setTimeout(()=>done(Error('No departure at '+last)),110000);
      WorldRenderer.prototype.render=function(frame) {
        try {
          if (__atc.graphicsApi!=='webgpu' || this.device!==deviceForGame()) throw Error('WebGPU lost');
          if (wanted.stars() || car.pursuit!==u || !car.mesh.parent) throw Error('Lost patrol at '+last);
          const m=crew.motion, seat=m?.step.seat, side=seat===0 ? -1 : 1;
          const seats=crew.seats.map(Boolean).map(Number).join('');
          const atStop=u.mode==='parked', talking=event.phase==='talking';
          const checking=talking && crew.members.every(r=>r.state==='cordon') && event.event.elapsed>6;
          const moving=u.release && u.mode==='rail' && car.speed>1;
          const distance=parkedAt?.distanceTo(car.mesh.position) ?? 0;
          const wide=checking || (u.release && seats==='00' && !m);
          const close=m && (m.step.phase==='out' || m.step.phase==='enter');
          const look=(from,to,fov)=>{
            camera.position.copy(from);camera.lookAt(to);camera.fov=fov;
            camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
          };
          const check=event.event?.check;
          const detail=check?.open>.14 && !check.retreat;
          if (detail) {
            const point=(x,y,z)=>suspect.mesh.localToWorld(new camera.position.constructor(x,y,z));
            look(point(-2.87,1.53,-2.78),point(-.82,1.20,check.eye.z-.06),31);
          } else if (wide) look(local(-8.5,4,2),local(0,.9,-3.6),47);
          else if (close) look(local(side*3.75,1.58,1.85),local(side*.95,.94,-.12),39);
          else look(local(-.12,1.38,-3.85),local(0,1.04,-.05),21);
          const value=render.call(this,frame);
          const entry=this.draws.seats.crew.active.get(st.body);
          const state=[event.phase,u.mode,seats,seat,m?.step.phase,!!car._door].join('/');
          if (state!==last) {
            samples.push({state,speed:car.speed,shown:!!entry?.shown});
            console.log('[crew]',state,car.speed.toFixed(2),!!entry?.shown);
            last=state;
          }
          frames++;
          if (atStop) parkedAt ??= car.mesh.position.clone();
          if ((m || (atStop && seats!=='11')) && Math.abs(car.speed)>.01) throw Error('Moving during stop');
          for (let i=0;i<2;i++) {
            if (crew.members[i].body!==people[i] || car.crewIds[i]!==ids[i]) throw Error('Changed identity');
            if (crew.seats[i] && crew.seats[i]!==people[i]) throw Error('Swapped seats');
            if (i===1 && entry?.shown && crew.seats[i]) {
              const b=people[i], top=b.group.position.y+(b.headTop+b.parts.body.position.y)*b.group.scale.y;
              if (top>entry.cabin.userData.spec.linerY) throw Error('Passenger above headliner');
            }
            if (entry?.shown && people[i].group.parent!==(crew.seats[i] ? entry.root : frame.scene))
              throw Error('Body missing at '+state);
          }
          const snap=(name,visible=entry?.shown)=>{
            if (photos.some(([label])=>name===label) || !visible || frames<3) return;
            photos.push([name,capture ? this.canvas.toDataURL('image/jpeg',.95) : null]);
            console.log('[crew] captured',name);
          };
          if (event.phase==='chasing' && seats==='11' && event.event.age>1) snap('01-arrival');
          if (close) {
            const across=Math.abs(m.step.motion?.x);
            if (across>.71 && across<.97 && car._door?.k>.65) {
              if (m.leaving) snap(seat===0?'02-driver-out':'03-partner-out');
              else snap(seat===0?'07-driver-in':'05-partner-in');
            }
          }
          if (checking && !detail) snap('04-check');
          if (detail) {
            const cabin=this.draws.seats.crew.active.get(suspect.mesh.userData.carState.body);
            if (!cabin?.shown || !cabin.slide || cabin.check!==check) throw Error('No animated driver');
            if (check.open===1 && cabin.slide.lip.visible) throw Error('Edge left over after opening');
            if (check.weight>.01) {
              const {rig}=cabin;
              const elbow=rig.origin.x+rig.arms[0].elbow.x*rig.scale;
              elbowClearance=Math.min(elbowClearance,rig.spec.dw+elbow);
            }
            if (check.open>.38 && check.open<.85 && !check.line && cabin.slide.lip.visible) snap('window',true);
            if (check.line) {
              const {name,driver,key}=check.line;
              if (event.audio.voice?.buffer===cachedSound(name) && cachedSound(name) && heard.at(-1)!==name) {
                heard.push(name);
                peaks.push(0);
                event.audio.line.pan.connect(meter);
                console.log('[crew] playing',name);
              }
              // Sample after distance gain and pan, even with Chrome muted.
              if (heard.at(-1)===name && event.audio.elapsed()>.1) {
                meter.getFloatTimeDomainData(signal);
                peaks[peaks.length-1]=Math.max(peaks.at(-1),...signal);
              }
              mouths[+driver]=Math.max(mouths[+driver],check.mouth);
              if (key==='request' && check.time>1.3) snap('request',true);
              if (check.bend>.95 && cabin.licence?.visible) snap('licence',true);
              if (key==='bye' && check.open<.85) snap('closing',true);
            }
          }
          if (u.release && seats==='01' && !car._door) snap('06-passenger-only');
          if (moving && distance>4 && seats==='11') {
            if (car._door || car.siren || !entry?.shown || entry.rig?.cit!==people[0] ||
                police.officers.out.some(r=>r.unit===u)) throw Error('Wrong departing cabin');
            snap('08-departure');
            done();
          }
          if (u.release && !parkedAt) throw Error('Patrol released before parking');
          return value;
        } catch (err) { done(err); }
      };
    });
  },{capture:!!dir,tall:!!process.env.TALL_PASSENGER,female:!!process.env.FEMALE_STOP});
  const {photos,...report}=result;
  console.log(report.road,report.frames,report.avatars);
  if (dir) {
    for (const [label,url] of photos) await writeFile(join(dir,label+'.jpg'),Buffer.from(url.split(',')[1],'base64'));
    await writeFile(join(dir,'report.json'),JSON.stringify({graphics,...report},null,2));
  }
  assert.deepEqual(errors,[]);
  assert.equal(new Set(report.avatars).size,2);
  assert.deepEqual(report.heard.map(n=>n.slice(9,-2)),['request','show','return','bye']);
  if (process.env.FEMALE_STOP) assert.ok(report.heard.every(n=>n.endsWith('-f')));
  assert.ok(report.mouths.every(k=>k>.15));
  assert.ok(report.peaks.length===4 && report.peaks.every(k=>k>.001));
  assert.ok(Number.isFinite(report.elbowClearance) && report.elbowClearance>.05);
  assert.deepEqual(photos.map(([label])=>label).sort(),['01-arrival','02-driver-out','03-partner-out','04-check',
    '05-partner-in','06-passenger-only','07-driver-in','08-departure','closing','licence','request','window']);
} finally {
  try { await page?.close(); } finally {
    try { await browser?.close(); } finally {
      await server?.close();
      await rm(cacheDir,{recursive:true,force:true});
    }
  }
}
