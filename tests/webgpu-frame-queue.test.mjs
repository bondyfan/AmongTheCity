import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { runInNewContext } from 'node:vm';
import { GraphicsApi } from '../js/graphics-api.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { WorldRenderer }=await import('../js/webgpu/renderer.js');

// Run the game's actual fallback timer, clock slicing and scheduling logic.
// Simulate the scene and GPU completion, without a browser or wall-clock sleeps.
const source=readFileSync(new URL('../js/main.js',import.meta.url),'utf8');
const first=source.indexOf('let _lastRaf = 0;');
const timer=source.slice(first,source.indexOf('}, 66);',first)+7);
const tick=source.slice(source.indexOf('function tick(src) {'),source.indexOf('wetlands?.update(camera.position',first));
const loop=tick.slice(0,tick.lastIndexOf('if (game.mode'))+'submit(); } finally {restoreOpeningCamera?.();} }';
const photoStart=source.indexOf('const photoRenderer =',source.indexOf('function updateHorizon('));
const pumpEnd='orthoMgr?.pump?.(photoRenderer);';
const pump=source.slice(photoStart,source.indexOf(pumpEnd,photoStart)+pumpEnd.length);

function harness(t,{nativeDisplay=null,mobile=false,hidden=false,race=false,covered=false}={}) {
  const callbacks=[], requests=[], writes=[], steps=[], meter=[];
  let now=0, previous=0, interval, photos=0, submitted=0;
  const prior=globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame=fn=>callbacks.push(fn);
  t.after(()=>{
    if(prior) globalThis.requestAnimationFrame=prior;
    else delete globalThis.requestAnimationFrame;
  });
  const oldUsage=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={UNIFORM:64,STORAGE:128,COPY_DST:8};
  t.after(()=>{
    if(oldUsage) globalThis.GPUBufferUsage=oldUsage;
    else delete globalThis.GPUBufferUsage;
  });
  const queue={
    writeBuffer(buffer,offset,data){writes.push(data.byteLength);},
    onSubmittedWorkDone(){return new Promise((resolve,reject)=>requests.push({resolve,reject}));},
  };
  const backend=Object.assign(Object.create(WorldRenderer.prototype),{
    pending:[],device:{queue},textures:{stagePhoto(){photos++;return true;}},
    frame:new Float32Array(512),uniforms:{size:2048},instances:{size:1<<20},bones:{size:1<<20},
    draws:{count:3550,instances:new Float32Array(3550*40),boneCount:16384,bones:new Float32Array(16384)},
  });
  const graphics=new GraphicsApi({},()=>{});
  Object.assign(graphics,{backend,active:'webgpu',inWorld:true});
  const no=()=>false;
  const env={
    ignitionKey:{check:no},raceLeaving:false,raceChoice:null,needsLandscape:false,
    failureLocked:no,failureSpeed:()=>1,failureFrame:()=>1,showFailureMotion(){},
    heistHost:{},soloPoliceOff:false,
    nativeDisplay,graphics,performance:{now:()=>now},document:{hidden,body:{classList:{contains:no}}},
    clock:{getDelta(){const dt=(now-previous)/1000;previous=now;return dt;}},
    setInterval(fn,ms){assert.equal(ms,66);interval=fn;},
    orthoMgr:{pump(renderer){renderer.stagePhoto({});}},
    record(dt,visible){steps.push([dt,visible]);},
    submit(){backend.updateBuffers();backend.trackSubmission();submitted++;},
    net:{},game:{mode:'play'},MOBILE:mobile,graphicsLost:false,raceSession:race?{}:null,
    policeRadio:{},streetDispatch:{active:true,stop(){this.active=false;}},police:null,placement:null,world:null,spaceflight:null,roomCars:null,
    pickupVisit:null,antiStrike:null,playerHit:null,hospitalExit:null,welcome:null,raceArrival:null,
    revealWorld:covered,mobileStart:null,career:{welcomeReady:()=>true},loading:{phase(){}},
    lawnSpray:{stop(){}},cropRustle:{stop(){}},shopping:no,visiting:no,shadowPressure:no,getSettings:()=>({}),
    fistsBusy:no,fistsTaken:no,anyPanelOpen:no,shopFillsView:no,$id:id=>covered && id==='enter-overlay',
    phone:null,dealer:null,traders:null,quality:{frame(){}},
    display:{frame(stamp,show,sampling){meter.push([stamp,sampling]);}},
  };
  const step='function stepGame(dt,visible,deferUploads){record(dt,visible);'+pump+'}';
  const start=runInNewContext(timer+'\n'+step+'\n'+loop+'\ntick',env);
  return {
    env,requests,callbacks,steps,meter,writes,backend,document:env.document,streetDispatch:env.streetDispatch,
    soloPortrait(value){env.net=null;env.needsLandscape=value;},
    get photos(){return photos;},get submitted(){return submitted;},
    get timerInstalled(){return !!interval;},
    begin(){start();},
    raf(ms){now+=ms;assert.equal(callbacks.length,1);callbacks.shift()(now);},
    timer(ms){now+=ms;interval();},
  };
}

test('portrait suspends solo play without accumulating elapsed time or losing the frame callback',t=>{
  const h=harness(t,{mobile:true});
  h.begin();
  h.soloPortrait(true);
  h.raf(1400);
  h.raf(30000);
  assert.equal(h.submitted,1);
  assert.deepEqual(h.steps,[]);
  h.soloPortrait(false);
  h.raf(17);
  assert.equal(h.submitted,2);
  assert.deepEqual(h.steps,[[.017,.017]]);
});

for(const fail of [false,true]) test('GPU wait bounds timer uploads and resumes once on '+(fail?'rejection':'completion'),async t=>{
  const h=harness(t);
  h.begin();h.raf(17);h.raf(17);
  assert.equal(h.backend.pending.length,3);
  assert.equal(h.callbacks.length,0);
  const photos=h.photos;
  for(let i=0;i<40;i++) h.timer(66);
  assert.ok(h.steps.some(([,visible])=>visible===0));
  assert.ok(h.steps.every(([dt])=>dt>0 && dt<=.05));
  assert.ok(Math.abs(h.steps.reduce((n,[dt])=>n+dt,0)-2.674)<1e-8);
  assert.equal(h.photos,photos);
  assert.equal(h.submitted,3);
  assert.equal(h.writes.length,9);
  assert.equal(h.callbacks.length,0);
  assert.equal(h.meter.filter(([,sample])=>sample).length,3);
  h.requests[0][fail?'reject':'resolve']();
  await Promise.resolve();
  h.raf(16);
  assert.equal(h.submitted,4);
  assert.equal(h.backend.pending.length,3);
  assert.ok(h.photos>photos);
  for(const request of h.requests.slice(1)) request.resolve();
  await Promise.resolve();
  assert.equal(h.backend.pending.length,0);
  h.raf(17);
  assert.equal(h.submitted,5);
  assert.equal(h.callbacks.length,1);
});

test('a covered mobile frame keeps simulation live without duplicate submissions or texture uploads',async t=>{
  const h=harness(t,{mobile:true,covered:true});
  h.begin();
  for(let i=0;i<30;i++) h.raf(17);
  assert.equal(h.steps.length,30);
  assert.equal(h.submitted,1);
  assert.equal(h.backend.pending.length,1);
  assert.equal(h.photos,0);
  assert.ok(h.meter.every(([,sample])=>!sample));
  h.requests[0].resolve();
  await Promise.resolve();
  h.raf(17);
  assert.equal(h.submitted,2);
  assert.ok(h.photos>0);
});

test('opening uploads share UV windows, respect rotation and never confirm a picture',async t=>{
  const h=harness(t,{mobile:true,covered:true});
  const atlas={isTexture:true}, sign={isTexture:true}, uploads=[];
  const tile=()=>({material:{map:{isTexture:true,sharedAtlas:atlas}}});
  const {backend}=h;
  backend.cache={items:new Map()};
  Object.assign(backend.draws,{
    prepare(){ assert.ok(this.openingGeometry instanceof Set); },
    opaque:[tile(),tile()],blended:[{material:{map:sign}}],afterRain:[tile()],
  });
  backend.textures.map=(cache,map)=>{
    uploads.push(map);
    cache.items.set(map,{texture:{width:2048,height:2048}});
  };
  assert.equal(backend.stageOpening({}),true);
  assert.equal(backend.draws.openingGeometry,null);
  h.soloPortrait(true);
  h.begin();h.raf(250);
  h.soloPortrait(false);
  h.document.hidden=true;
  h.raf(500);
  h.document.hidden=false;
  h.timer(500);
  assert.deepEqual(uploads,[]);
  h.raf(17);h.raf(17);
  assert.deepEqual(uploads,[atlas]);
  assert.equal(backend.pending.length,0);
  h.requests[0].resolve();
  await Promise.resolve();
  h.raf(17);
  assert.deepEqual(uploads,[atlas,sign]);
  h.requests[1].resolve();
  await Promise.resolve();
  h.raf(17);
  assert.equal(backend.openingUploads,null);
  assert.equal(backend.stageOpening({}),false);
  assert.equal(h.submitted,0);
  assert.deepEqual(h.steps,[]);
  h.raf(17);
  assert.equal(h.submitted,1);
  assert.deepEqual(h.steps,[[.017,.017]]);
});

test('the first station upload copies the largest atlas before meshes without painting deferred signs',t=>{
  const {backend}=harness(t,{mobile:true,covered:true});
  const mesh={isBufferGeometry:true};
  const sign={isTexture:true,source:{get data(){assert.fail('premature raster');}}};
  const map=width=>({isTexture:true,source:{data:{width,height:1024}}});
  const small=map(1024), large=map(4096);
  const tile={isTexture:true,sharedAtlas:large};
  Object.assign(backend.draws,{
    prepare(){ this.openingGeometry.add(mesh); },
    opaque:[sign,small,tile,large].map(map=>({material:{map}})),
    blended:[],afterRain:[],
  });
  assert.ok(backend.stageOpening({}));
  assert.deepEqual([...backend.openingUploads.sources],[large,small,sign,mesh]);
});

test('a later covered cut stages one view while time runs and can end mid-upload',async t=>{
  const h=harness(t,{mobile:true});
  const {backend,env}=h;
  h.soloPortrait(false);
  const events=[];
  Object.assign(env,{renderer:{},scene:{},camera:{},sky:{},climate:{},lightPools:{},player:{}});
  env.welcome={filming:true,coversWorld:true,primeCut(){
    events.push('stage');
    return ()=>events.push('restore');
  }};
  backend.openingStaged=true;
  Object.assign(backend.draws,{
    prepare(){},opaque:[{material:{map:{isTexture:true}}}],blended:[],afterRain:[],
  });
  backend.textures.map=()=>events.push('map');
  backend.cache={items:new Map()};
  h.begin();
  h.raf(17);h.raf(17);
  assert.deepEqual(events,['stage','restore','map']);
  assert.equal(h.steps.length,2);
  assert.equal(h.submitted,0);
  h.soloPortrait(true);
  h.raf(500);
  assert.equal(h.steps.length,2);
  h.soloPortrait(false);
  env.welcome.coversWorld=false;
  h.raf(17);
  assert.equal(backend.openingUploads,null);
  assert.equal(h.submitted,1);
  h.requests[0].resolve();
  await Promise.resolve();
  assert.equal(backend.pending.length,1);
});

test('failed opening uploads reach the mobile GPU error handler without a draw',async t=>{
  const h=harness(t,{mobile:true,covered:true});
  const failure=Error('lost');
  let issue;
  h.soloPortrait(false);
  h.env.graphics.fail=error=>{ issue=error; };
  h.backend.openingUploads={sources:[{isTexture:true}].values()};
  h.backend.textures.map=()=>{};
  h.backend.cache={items:new Map()};
  h.begin();
  h.requests[0].reject(failure);
  await Promise.resolve();
  h.raf(17);
  assert.equal(issue,failure);
  assert.equal(h.submitted,0);
  assert.equal(h.backend.pending.length,0);
});

test('mobile uses one confirmed opening view and resumes rendering at the first live cut',async t=>{
  const h=harness(t,{mobile:true,covered:true});
  const events=[];
  h.env.welcome={filming:true,coversWorld:false,primeOpening(){
    events.push('station');
    return ()=>events.push('restore');
  }};
  h.env.mobileStart={frame:{done:false},canReveal(){
    events.push('confirmed');
    this.opening=h.backend;
    h.env.welcome.coversWorld=true;
  }};
  h.begin();
  assert.deepEqual(events,['station','restore']);
  h.requests[0].resolve();
  await Promise.resolve();
  h.env.mobileStart.frame.done=true;
  for(let i=0;i<60;i++) h.raf(17);
  assert.deepEqual(events,['station','restore','confirmed']);
  assert.equal(h.steps.length,60);
  assert.equal(h.submitted,1);
  assert.equal(h.photos,0);
  h.env.revealWorld=false;
  h.env.welcome.coversWorld=false;
  h.raf(17);
  assert.equal(h.submitted,2);
  assert.ok(h.photos>0);
});

for(const mobile of [false,true]) test('hidden multiplayer timer retains simulation on '+(mobile?'mobile':'desktop'),async t=>{
  const h=harness(t,{mobile});
  h.begin();h.document.hidden=true;
  h.timer(1000);h.timer(1000);
  assert.equal(h.streetDispatch.active,false);
  assert.equal(h.submitted,1);
  assert.equal(h.photos,0);
  assert.ok(Math.abs(h.steps.reduce((n,[dt])=>n+dt,0)-2)<1e-8);
  assert.ok(h.steps.every(([dt,visible])=>dt<=.05 && visible===0));
  h.requests[0].resolve();
  await Promise.resolve();
  h.timer(1000);
  assert.equal(h.submitted,mobile ? 1 : 2);
  assert.equal(h.callbacks.length,1);
});

test('visible race timer still limits stale steering to one 50 ms step',t=>{
  const h=harness(t,{race:true});
  h.begin();h.timer(600);
  assert.deepEqual(h.steps,[[.05,0]]);
  assert.equal(h.submitted,1);
});

test('a later rejection does not retire the older submission or start a second RAF chain',async t=>{
  const h=harness(t);
  h.begin();h.raf(17);h.raf(17);
  const oldest=h.backend.pending[0];
  h.requests[1].reject();
  await Promise.resolve();
  assert.equal(h.backend.pending[0],oldest);
  assert.equal(h.backend.pending.length,2);
  h.timer(600);
  assert.equal(h.callbacks.length,0);
  assert.equal(h.submitted,3);
  h.requests[0].resolve();
  await Promise.resolve();
  h.raf(17);
  assert.equal(h.submitted,4);
  assert.equal(h.callbacks.length,1);
});

test('a native surface advances only when its host requests a frame',t=>{
  const h=harness(t,{nativeDisplay:{}});
  assert.equal(h.timerInstalled,false);
  h.begin();
  h.raf(17);
  assert.equal(h.submitted,2);
  assert.equal(h.callbacks.length,1);
});
