// Run with atc-heavy. One page, one mesher worker, no external traffic.
// PLAYWRIGHT_MODULE points to playwright-core/index.mjs when outside the repo.
// CAPTURE_DIR names a fresh folder on the project volume.
// Pass --city to exercise car, gravel and shopping gallery separately.
import { createServer } from 'vite';
import { wavBytes } from '../dev/render-car-audio.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
if (!process.env.ATC_HEAVY_SLOT || !process.env.CAPTURE_DIR) throw Error('Use atc-heavy and set CAPTURE_DIR');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.env.CAPTURE_DIR;
const city=process.argv.includes('--city');
mkdirSync(dir);
const server=await createServer({server:{port:5466,host:'127.0.0.1',hmr:false,watch:null},logLevel:'error'});
const recorder=`
class Tap extends AudioWorkletProcessor {
 constructor() {
  super();
  this.port.onmessage=e=>{
   this.written=0; this.total=e.data; this.t=currentTime;
   this.buf=[new Float32Array(this.total),new Float32Array(this.total)];
  };
 }
 process(inputs) {
  if(this.buf) {
   const n=Math.min(128,this.total-this.written);
   for(let c=0;c<2;c++){
    const a=inputs[0][c]||inputs[0][0];
    if(a)this.buf[c].set(a.subarray(0,n),this.written);
   }
   this.written+=n;
   if(this.written===this.total){
    this.port.postMessage({t:this.t,buf:this.buf},this.buf.map(x=>x.buffer));
    this.buf=null;
   }
  }
  return true;
 }
}
registerProcessor('step-observer',Tap);`;
let browser,page;
const wait=ms=>page.waitForTimeout(ms);
const errors=[];
try {
 await server.listen();
 const url=server.resolvedUrls.local[0];
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
 page=await browser.newPage({serviceWorkers:'block',viewport:{width:960,height:600}});
 page.setDefaultTimeout(75000);
 page.on('pageerror',e=>{errors.push(e.message); if(errors.length<4)console.error('error',e.stack?.slice(0,480))});
 page.on('response',r=>{if(r.status()>=400 && r.url().includes('/js/'))console.log('response',r.status(),r.url())});
 await page.route('**/*',r=>{
  const link=r.request().url();
  if(!link.startsWith(url)||/\/assets\/(loading|music|radio|club-music)\//.test(link))return r.abort();
  return r.continue();
 });
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
  localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',volume:.8,season:'summer',weather:'clear',mouseLook:false,v:2}));
  localStorage.setItem('atc-look','1-m06-m06');
  HTMLMediaElement.prototype.play=()=>Promise.resolve();
  window.AudioContext=class extends window.AudioContext { constructor(opts) {super({...opts,sampleRate:48000})} };
  const connect=AudioNode.prototype.connect;
  window.mixers=new WeakMap();
  AudioNode.prototype.connect=function(node,...args){
   const ctx=this.context;
   if(node!==ctx.destination) return connect.call(this,node,...args);
   if(!mixers.has(ctx)) {
    const mix=ctx.createGain(), silence=ctx.createGain();
    silence.gain.value=0;
    connect.call(mix,silence); connect.call(silence,node);
    mixers.set(ctx,{mix,silence});
   }
   connect.call(this,mixers.get(ctx).mix,...args);
   return node;
  };
 });
 await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
 await page.locator('.atc-mode.free').click();
 if(city)await page.locator('.atc-cities input').check();
 await page.getByRole('button',{name:'Pardubice',exact:true}).click();
 console.log('loading');
 await page.waitForFunction(()=>window.__atc?.game?.mode==='play',null,{timeout:165000});
 await wait(1400);
 console.log('ready',await page.evaluate(async script=>{
  window.a=__atc;
  const {footsteps,BANK,ROWS}=await import('/js/footsteps/index.js');
  const au=await import('/js/audio.js');
  const {CarRadio}=await import('/js/carradio.js'); CarRadio.prototype.enter=function(){this.stop()};
  const clock=await import('/js/worldclock.js');clock.overrideTod(.5);
  window.cl=(await import('/js/climate.js')).climate;
  window.ctx=au.audioGraph().ctx;
  window.shoes=footsteps;
  window.bank=()=>au.cachedSound(BANK);
  const {mix,silence}=mixers.get(ctx);
  const src=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
  await ctx.audioWorklet.addModule(src); URL.revokeObjectURL(src);
  window.tap=new AudioWorkletNode(ctx,'step-observer',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit'});
  mix.connect(tap); tap.connect(silence);
  tap.port.onmessage=e=>window.saved=e.data;
  window.events=[];window.real=[];
  const match=footsteps.ground.at;
  footsteps.ground.at=function(...args) {
    const start=performance.now();
    const material=match.apply(this,args);
    const p=a.player;
    events.push({t:ctx.currentTime,material,phase:p._cit.gaitState.phase,lag:shoes.stride.lag.slice(),...args[2],
      room:!!args[4],id:args[4]?null:this.point.id,ground:p.grounded,landT:p.landT,ms:performance.now()-start});
    return material;
  };
  // For the control run, keep the same route, gait and ambient mix.
  const step=footsteps.update;
  footsteps.update=function(dt,p,world,climate,room,ear,enabled) {
    if(!p.grounded) window.air=true;
    return step.call(this,dt,p,world,climate,room,ear,enabled && !window.off);
  };
  const original=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...args) {
    if(this.buffer && this.buffer===bank()) {
      const slot=Math.round(args[1]/.42);
      real.push({t:ctx.currentTime,slot,row:ROWS[Math.floor(slot/7)],rate:this.playbackRate.value});
    }
    return original.apply(this,args);
  };
  window.state=()=>({pos:[a.player.pos.x,a.player.pos.z,a.player.y],vol:a.settings.volume,season:a.settings.season,time:a.tod*24,rain:cl.rain,snow:cl.snow,mode:a.game.mode,first:a.cam().armFoot,heading:a.cam().camYaw});
  window.place=(x,z,h)=>{
    const p=a.player,world=a.world;
    Object.assign(p.pos,{x,z});
    Object.assign(p,{heading:h,y:world.walkY(x,z),speed:0,vy:0,landT:-1,grounded:true});
    a.input.dragX+=(a.cam().camYaw-h)/(a.input.locked?.0026:.004);
  };
  return [ctx.state,bank()?.duration,a.player._cit.human,a.player._cit.gaitState.phase,state()];
 },recorder));
 const warp=async (x,z,h,ms)=>{
   await page.evaluate(([x,z,h])=>place(x,z,h),[x,z,h]);
   await page.waitForFunction(()=>a.world.terrain.ready(a.player.pos.x,a.player.pos.z));
   await wait(ms);
   await page.evaluate(([x,z,h])=>place(x,z,h),[x,z,h]);
   await wait(650);
   console.log('place',await page.evaluate(()=>state()));
 };
 const take=async(name,duration,runAt=0)=>{
   const initial=await page.evaluate(({name,duration})=>{
     window.off=name==='without';window.saved=null;events.length=0;real.length=0;
     tap.port.postMessage(Math.round(ctx.sampleRate*duration));
     return state();
   },{name,duration});
   await wait(260);
   await page.keyboard.down('w');
   if (runAt) {await wait(runAt*1000);await page.keyboard.down('Shift');}
   await wait((duration-runAt)*1000-1100);
   await page.keyboard.up('w');if(runAt)await page.keyboard.up('Shift');
   await page.waitForFunction(()=>window.saved);
   const {data,sr,summary}=await page.evaluate(()=>{
     window.off=false;
     const data=saved.buf.map(c=>{
       let b=new Uint8Array(c.buffer),s='';
       for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));
       return btoa(s)
     });
     return {data,sr:ctx.sampleRate,summary:{t0:saved.t,events,real,end:state()}};
   });
   const chan=data.map(s=>{const b=Buffer.from(s,'base64');return new Float32Array(b.buffer,b.byteOffset,b.byteLength/4)});
   writeFileSync(dir+'/'+name+'.wav',wavBytes(chan,sr));
   writeFileSync(dir+'/'+name+'.json',JSON.stringify({initial,...summary},null,2));
   runs[name]=summary;
   console.log(name,summary.events.map(e=>[(e.t-summary.t0).toFixed(2),e.material,e.side,e.speed.toFixed(1),e.id].join('/')).join(' '),'sources',summary.real.length);
 };
 await page.waitForFunction(()=>bank()?.duration>26);
 const runs={};
 if(city)await cityWalk(warp,take,runs);
 else await countryWalk();
 async function countryWalk() {
   await take('paving',4);
   const wood=[2314,4139,0];
   await warp(...wood,8500);
   console.log('map',await page.evaluate(()=>{
    let w=a.world, result=[], trunks=[], probe=new shoes.ground.constructor();
    for(let i=0;i<16;i++){
     const h=Math.PI*i/8, route=[];
     for(let d=0;d<23;d+=.6) {
      const x=2314-Math.sin(h)*d,z=4139-Math.cos(h)*d;
      const y=w.walkY(x,z);
      if(w.trunksNear(x,z,.51,y,trunks))break;
      route.push(probe.at(w,{y},{x,z},cl,null,.26));
     }
     result.push([h,route.length,route.filter(y=>y==='leaves').length,route.filter(y=>y==='needles').length]);
    }
    window.paths=result.sort((a,b)=>(b[1]+b[2])-(a[1]+a[2]));
    const roads=new Set();
    for(let i=18;i<=20;i++)for(let j=33;j<=35;j++)for(const r of w.city.chunkIndex.get(i+','+j)?.roads??[])if(['track','path','footway'].includes(r.t))roads.add(r);
    window.trails=[];
    for(const r of roads)for(let k=1;k<r.p.length;k++){
      const [x,z]=r.p[k-1],dx=r.p[k][0]-x,dz=r.p[k][1]-z,len=Math.hypot(dx,dz);
      if(len>=14 && Math.hypot(x-2314,z-4139)<240)trails.push([r.t,r.s,x+3*dx/len,z+3*dz/len,-Math.atan2(dx,-dz),len]);
    }
    return {paths:paths.slice(0,3),trails:trails.slice(0,6)};
   }));
   wood[2]=await page.evaluate(()=>paths[0][0]);
   await warp(...wood,120);
   await take('without',3.9);
   await warp(...wood,120);
   await take('forest',8.4,3.8);
   await warp(2454,4139,0,2900);
   await take('grass',4.6);
   await page.evaluate(()=>{window.air=false;events.length=0;real.length=0});
   await page.keyboard.down('w');await wait(300);
   await page.keyboard.down('Space');
   await page.waitForFunction(()=>window.air,null,{timeout:4000});
   await page.keyboard.up('Space');
   await page.waitForFunction(()=>a.player.grounded && a.player.landT<0);
   await wait(750);await page.keyboard.up('w');await wait(1200);
   const jump=await page.evaluate(()=>({air,events,real}));
   writeFileSync(dir+'/jump.json',JSON.stringify(jump));
   console.log('jump',jump.air,jump.real.length,jump.events.filter(e=>!e.ground||e.landT>=0).length);
   await page.evaluate(()=>{events.length=0;real.length=0});
   await wait(1000);
   const idle=await page.evaluate(()=>real.length);
   console.log('idle',idle);
   const road=await page.evaluate(()=>trails.find(r=>r[1]==='dirt')??trails.find(r=>r[0]==='track')??trails[0]);
   if(road) {
    await warp(road[2],road[3],road[4],2200);
    await take('trail',4.5);
    await page.evaluate(()=>{a.settings.weather='rain'});
    await warp(road[2],road[3],road[4],1200);
    await take('mud',4.5);
   }
   await page.evaluate(()=>{a.settings.season='winter';a.settings.weather='clear'});
   await warp(2454,4139,0,2700);
   await take('snow',4.5);
   // A surveyed shallow stream in Zlín. Choose an unobstructed section
   // based on the actual stream centre and the walk surface at each shoe.
   await page.evaluate(async()=>{
     a.settings.season='summer';
     await a.world.city.ensureTiles(136221,92153);
     a.world.terrain.ensure?.(136221,92153);
   });
   await warp(136221,92153,0,5200);
   const creek=await page.evaluate(async()=>{
    const {brookField,nearest}=await import('/js/water/brook.js');
    const w=a.world, results=[], trunks=[], probe=new shoes.ground.constructor();
    for(let i=0;i<54;i+=3) {
     const x=136218.4+i*5.7/64.7,z=92119.5+i;
     const cell=w.city.chunkIndex.get('1135,'+Math.floor(z/120));
     const field=brookField(cell,x,z);
     if(!field)continue;
     const mid=nearest(field,x,z);
     if(!mid)continue;
     const dx=-mid.tx,dz=-mid.tz;
     let count=0,length=0;
     for(let d=0;d<9;d+=.4) {
      const u=mid.cx+dx*d,v=mid.cz+dz*d,y=w.walkY(u,v);
      if(w.trunksNear(u,v,.44,y,trunks))break;
      if(probe.at(w,{y},{x:u,z:v},cl,null,.3)==='water')count++;
      length++;
     }
     results.push([mid.cx,mid.cz,-Math.atan2(dx,-dz),count,length]);
    }
    return results.sort((a,b)=>b[3]-a[3] || b[4]-a[4])[0];
   });
   console.log('creek',creek);
   if(creek?.[3]>5) {
    await warp(creek[0],creek[1],creek[2],500);
    await take('water',4.5);
   }
   console.log('errors',errors.length);
   assert.equal(idle,0); assert.ok(jump.air); assert.ok(jump.events.every(e=>e.ground && e.landT<0));
   assert.equal(runs.without.real.length,0);
   for(const [name,r] of Object.entries(runs)) {
     if(name!=='without')assert.ok(r.real.length>=3,name);
     assert.equal(r.events.length,r.real.length);
     for(const [i,e] of r.events.entries()){
       assert.ok(e.ground && e.landT<0);
       assert.equal(e.material,r.real[i].row);
       if(i)assert.ok(r.real[i].t-r.real[i-1].t>.08);
     }
   }
   assert.ok(runs.forest.events.some(e=>e.material==='leaves'));
   assert.ok(runs.forest.events.some(e=>e.speed>4.5));
   assert.ok(runs.grass.events.some(e=>e.material==='grass'));
   assert.ok(runs.snow.events.some(e=>e.material==='snow'));
   if(runs.water)assert.ok(runs.water.events.some(e=>e.material==='water'));
   if(runs.mud)assert.ok(runs.mud.events.some(e=>e.material==='mud'));
 }
 assert.deepEqual(errors,[]);
} catch(e) {
 console.error(e);
 if(page) console.log(await page.evaluate(()=>document.body.innerText.slice(-250)).catch(()=>null));
 process.exitCode=1;
} finally {
 await page?.close().catch(()=>{}); await browser?.close().catch(()=>{});await server.close();
}

async function cityWalk(warp,take,runs) {
 const press=key=>page.keyboard.press(key,{delay:100});
 const until=fn=>page.waitForFunction(fn,null,{timeout:25000});
 await until(()=>window.loan=a.parked.find(c=>c.parkOrigin==='loan' && c.color===0x2061aa &&
   Math.hypot(c.x-a.player.pos.x,c.z-a.player.pos.z)<50));
 await page.evaluate(()=>{
   const {player,world,bikes}=a;
   for(const side of [-1,1]) {
     const x=loan.x+side*1.6*Math.cos(loan.heading), z=loan.z-side*1.6*Math.sin(loan.heading);
     Object.assign(player.pos,{x,z});
     player.y=world.walkY(x,z);
     if(!bikes?.nearest())return;
   }
 });
 await press('e');
 await until(()=>a.game.car===loan && !a.player.boarding && !a.player.doorAnim);
 if(await page.evaluate(()=>loan.ignition==='off')) await page.keyboard.press('f',{delay:700});
 await until(()=>loan.ignition==='running');
 await page.evaluate(()=>{events.length=0;real.length=0});
 await page.keyboard.down('w');
 await until(()=>loan.speed>1);
 const drive=await page.evaluate(()=>({speed:loan.speed,events,real}));
 await page.keyboard.up('w');
 await page.keyboard.down('Space');
 await until(()=>Math.abs(loan.speed)<.2);
 await page.keyboard.up('Space');
 console.log('drive',drive);
 writeFileSync(dir+'/car.json',JSON.stringify(drive));
 assert.equal(drive.real.length,0);
 await press('e');
 await until(()=>!a.game.car && !a.player.inCar && !a.player.exiting && !a.player.doorAnim);
 const lane=await page.evaluate(()=>{
   const routes=[];
   const seen=new Set();
   for(let i=-12;i<12;i++)for(let j=-12;j<12;j++) {
    for(const road of a.world.city.chunkIndex.get(i+','+j)?.roads??[]) {
     if(seen.has(road) || !(road.s==='gravel' || road.t==='path' && !road.s))continue;
     seen.add(road);
     for(let k=1;k<road.p.length;k++){
       const [x,z]=road.p[k-1], dx=road.p[k][0]-x,dz=road.p[k][1]-z,len=Math.hypot(dx,dz);
       if(len>=19)routes.push([x+4*dx/len,z+4*dz/len,-Math.atan2(dx,-dz),Math.hypot(x,z)+(road.s?0:1000)]);
     }
    }
   }
   return routes.sort((a,b)=>a[3]-b[3])[0];
 });
 console.log('gravel route',lane);
 await warp(lane[0],lane[1],lane[2],4200);
 await take('gravel',4.5);
 const hall=await page.evaluate(async()=>{
   const {worldAt,C,S}=await import('/js/palac/plan.js');
   return {...worldAt(104,18.7),h:Math.atan2(-C,S)};
 });
 await warp(hall.x,hall.z,hall.h,5500);
 await take('gallery',4.5);
 for(const [name,r] of Object.entries(runs)) {
   assert.ok(r.events.length>=3,name);
   assert.equal(r.events.length,r.real.length);
   for(const [i,e] of r.events.entries())assert.equal(e.material,r.real[i].row);
 }
 assert.ok(runs.gravel.events.some(e=>e.material==='gravel'));
 assert.ok(runs.gallery.events.every(e=>e.room && e.material==='hard'));
}
