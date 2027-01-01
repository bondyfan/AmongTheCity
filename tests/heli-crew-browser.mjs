// Run through atc-heavy. One WebGPU page, local Room and synthetic peers.
// PLAYWRIGHT_MODULE=<playwright-core/index.mjs> node --max-old-space-size=3072 tests/heli-crew-browser.mjs <output dir>
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { createRequire } from 'node:module';
import { Room } from '../server-city/room.js';
import { crewPacket,pilotFlight,updateGrant } from '../js/heli-crew.js';

const {WebSocketServer}=createRequire(new URL('../server-city/package.json',import.meta.url))('ws');
const dir=process.argv[2];
if(!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Use atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
mkdirSync(dir,{recursive:true});
const me='p'+'1'.repeat(32), other='sim:pilot', world='relaxed', room=new Room(world,'coop',17);
const position={x:-2270,y:223.47,z:1661,h:Math.PI,rg:'cz',at:Date.now()};
const account={uid:me,devModeMs:3600000,saves:{},positions:{relaxed:position},position,character:{name:'Dana',look:'1-m01-m01',version:1}};
const report={checks:[],errors:[],shots:[]};
const record=(what,data)=>{report.checks.push({what,data}); console.log(what,JSON.stringify(data));};
const save=()=>writeFileSync(join(dir,'run.json'),JSON.stringify(report,null,2));
const bot=(uid,nm)=>room.add(uid,{readyState:1,bufferedAmount:0,player:{nm,ap:'1-f01-f01',world},send(){}});
bot('room:authority','Host');
let server,ws,browser,page,timer,latest,synthetic,phase,car;
const pilot={uid:other,remotes:new Map()};
let sentClaims=0, sentShots=0;
const wait=(fn,arg=null,timeout=20000)=>page.waitForFunction(fn,arg,{timeout});
const key=k=>page.keyboard.press(k);
const frames=async n=>wait(stop=>window.gpuFrames>=stop,n+await page.evaluate(()=>window.gpuFrames));
async function capture(name) {
  await frames(5);
  const data=await page.evaluate(()=>{
    const a=window.__atc, h=a.player.inCar, r=a.net.remotes.get('sim:pilot');
    if(a.graphicsApi!=='webgpu'||activeDevice!==backend.device||!backend.canvas.isConnected||a.game.mode!=='play') throw Error('WebGPU inactive');
    const parts=o=>o && h ? h._body.worldToLocal(o.getWorldPosition(o.position.clone())).toArray() : null;
    const pos=parts(a.player.mesh),remote=parts(r?.cit?.group);
    return {role:a.game.heli?'pilot':h?'passenger':'foot',seat:a.player.seat,pos,remote,
      localLook:a.player._cit.outfit.avatar,remoteLook:r?.cit?.outfit.avatar,
      ownEye:parts(a.camera),turn:h && Math.asin(Math.sin(a.cam().camYaw-h.heading)),fp:a.cam().fpView,air:h?.airborne,bank:h?.roll,
      hint:document.querySelector('#action-hint').textContent,held:a.heliClaims,peer:r?.seated,
      visible:r?.cit?.group.visible,frames:window.gpuFrames};
  });
  const path=join(dir,name+'.jpg');
  await page.screenshot({path,type:'jpeg',quality:92,timeout:35000});
  report.shots.push({name,...data}); save();
  console.log(name,JSON.stringify(data));
  if(data.role!=='foot') {
    assert.ok(data.peer && data.visible);
    const side=data.role==='pilot'?-1:1;
    assert.ok(Math.abs(data.pos[0]-.4212*side)<.002 && Math.abs(data.remote[0]+.4212*side)<.002);
    assert.ok(Math.abs(data.pos[1]-data.remote[1])<.002 && Math.abs(data.pos[2]-data.remote[2])<.002);
    if(data.fp) assert.ok(Math.abs(data.ownEye[0]-.4212*side)<.005);
    if(name==='02-spolujezdec-pilot' || name==='06-pilot-spolujezdec')
      assert.ok(data.turn*side>1.1);
  }
  return data;
}
async function drag(yaw,pitch=0,hold=false) {
  const x=-Math.atan2(Math.sin(yaw),Math.cos(yaw))/.004,y=-pitch/.004;
  await page.mouse.move(683-x/2,375-y/2);
  await page.mouse.down({button:'right'});
  await page.mouse.move(683+x/2,375+y/2,{steps:10});
  await frames(2);
  if(!hold) await page.mouse.up({button:'right'});
}
function tick() {
  if(!phase) return;
  if(phase==='pilot') {
    updateGrant(synthetic,pilot);
    const {x,y,z,heading:h}=synthetic;
    room.onState(other,{x,y,z,h,s:0,sync:1,veh:{k:'heli',kd:'heli',x,y,z,h,st:0,sp:0,...crewPacket(synthetic,0)}});
  } else if(phase==='car') {
    car.x -= .1 * car.sp;
    room.onState(other,{x:car.x,y:car.y,z:car.z,h:car.h,s:car.sp,sync:1,veh:{...car}});
  } else if(phase==='request') {
    const v=latest?.veh;
    if(v?.k!=='heli'||v.st!==0) return;
    const {x,y,z,h}=v;
    const granted=v.right?.[0]===other && v.right[1]===716;
    room.onState(other,{x,y,z,h,s:0,sync:1,...(granted?
      {veh:{k:'heli',kd:'heli',x,y,z,h,st:1,sp:0,ho:me,flight:v.flight,ticket:716}}:
      {hseat:[me,v.flight,716]})});
  }
}
try {
  ws=new WebSocketServer({host:'127.0.0.1',port:0,path:'/ws'});
  await new Promise(resolve=>ws.once('listening',resolve));
  ws.on('connection',client=>{
    client.player={nm:'Dana',ap:account.character.look,world};
    client.on('message',raw=>{
      const m=JSON.parse(raw);
      if(m.t==='hello') room.add(me,client);
      if(m.t==='state') {
        latest=m.state;
        pilot.remotes.set(me,{state:latest,lastSeen:performance.now()});
        room.onState(me,latest);
      }
      if(m.t==='event') {
        if(m.ev.type==='heli_claim') sentClaims++;
        if(['boom','shot'].includes(m.ev.type)) sentShots++;
        room.onEvent(me,m.ev,m.to);
      }
      if(m.t==='ping') client.send(JSON.stringify({t:'pong',ts:m.ts,now:Date.now()}));
    });
    client.on('close',()=>{if(room.players.get(me)?.ws===client) room.remove(me);});
  });
  server=await createServer({server:{host:'127.0.0.1',port:54983,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0],local='http://127.0.0.1:'+ws.address().port;
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block'});
  page.setDefaultTimeout(45000);
  page.on('pageerror',e=>{if(report.errors.length<10){report.errors.push(e.stack?.slice(0,800)); console.log('pageerror',e.message);}});
  page.on('console',m=>{if(m.type()==='error' && !/net::|Failed to load resource/.test(m.text()))console.log('console',m.text().slice(0,240));});
  await page.routeWebSocket(u=>u.host!==new URL(url).host && (u.host!==new URL(local).host || u.pathname!=='/ws'),s=>s.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u===local+'/health') return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{ready:true,clientId:'fixture',worlds:[{id:world,ready:true,capacity:8,players:1}]}});
    if(!u.startsWith(url)) return r.abort();
    if(u.startsWith(url+'server-config.js')) return r.fulfill({contentType:'text/javascript',body:'export const SERVER_URL='+JSON.stringify(local)});
    if(u.startsWith(url+'account/')) return r.fulfill({json:u.endsWith('/join') ? {...account,ticket:'local-only'} : account});
    if(u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if(!['GET','HEAD'].includes(r.request().method())) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',graphicsApi:'webgpu',resScale:1,volume:0,mouseLook:false,
      season:'summer',weather:'clear',chatter:false,chatVoice:false,v:2}));
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(o){
      configure.call(this,o);
      if(this.canvas.id==='atc-webgpu') window.activeDevice=o.device;
    };
    window.gpuFrames=0;
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:120000});
  await page.locator('.atc-multi').click({timeout:110000});
  await page.locator('.mp-world.relaxed').click();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(...args){
      window.backend=this; window.gpuFrames++;
      return render.apply(this,args);
    };
  });
  await page.locator('.mp-resume').click();
  await wait(()=>window.__atc?.game.mode==='play' && window.gpuFrames>10 && !document.querySelector('#enter-overlay'),null,260000);
  const gpu=await page.evaluate(()=>{
    if(__atc.graphicsApi!=='webgpu'||!(window.activeDevice instanceof GPUDevice)||activeDevice!==backend.device||
      !backend.canvas.isConnected || __atc.net.net.role!=='guest') throw Error('Need WebGPU and ordinary guest');
    const info=activeDevice.adapterInfo;
    return {api:__atc.graphicsApi,vendor:info.vendor,architecture:info.architecture,description:info.description,
      role:__atc.net.net.role,world:__atc.net.net.code,uid:__atc.uid};
  });
  record('active GPU and room',gpu);
  assert.equal(gpu.world,'relaxed');
  const pad=await page.evaluate(()=>{
    const a=__atc,h=a.helis[0],p=a.player;
    if(Math.hypot(p.pos.x-h.x,p.pos.z-h.z)>4) throw Error('Expected to resume on the apron');
    return {x:h.x,z:h.z,y:h.y,heading:h.heading};
  });
  record('pad',pad);
  synthetic={...pad,rotorSpeed:7,airborne:false,vx:0,vy:0,vz:0,pitch:0,roll:0};
  pilotFlight(synthetic,0,true);
  bot(other,'Alex');phase='pilot';tick();timer=setInterval(tick,100);
  await frames(15);

  await wait(()=>!__atc.helis[0].mesh.visible && !!__atc.ghosts.heliOf('sim:pilot') && document.querySelector('#action-hint').textContent.includes('vpravo'),null,15000);
  const rival='sim:rival';
  bot(rival,'Rita');
  pilot.remotes.set(rival,{state:{...pad,hseat:[other,synthetic.flightId,512]},lastSeen:performance.now()});
  tick();
  const reserved={...pad,veh:{...pad,k:'heli',st:1,ho:other,flight:synthetic.flightId,ticket:512}};
  pilot.remotes.set(rival,{state:reserved,lastSeen:performance.now()});
  room.onState(rival,reserved);
  await wait(()=>__atc.net.remotes.get('sim:rival')?.seated && document.querySelector('#action-hint').textContent.includes('obsazené'));
  await key('e');await frames(4);
  const busy=await page.evaluate(()=>({hint:document.querySelector('#action-hint').textContent,
    refused:!__atc.player.inCar && !__atc.player.boarding,duplicate:!!__atc.ghosts.heliOf('sim:rival') || __atc.helis[0].mesh.visible}));
  record('occupied seat',busy); assert.ok(busy.refused && !busy.duplicate);
  pilot.remotes.delete(rival);room.remove(rival);tick();
  await wait(()=>!__atc.ghosts.heliOf('sim:pilot').rightSeat && document.querySelector('#action-hint').textContent.includes('vpravo'));
  await drag(Math.PI-await page.evaluate(()=>__atc.cam().camYaw));
  await frames(24);
  await capture('01-nastup');
  await key('e');
  await wait(()=>__atc.player.boarding?.granted && __atc.player.pos.x>__atc.helis[0].x+1.6);
  record('walking around the nose',await page.evaluate(()=>({...__atc.player.pos,granted:__atc.player.boarding?.granted})));
  await wait(()=>__atc.player.seat===1 && __atc.player.inCar?.proxy && __atc.net.remotes.get('sim:pilot')?.seated);
  await key('c'); await wait(()=>__atc.cam().fpView);
  await drag(1.33,.12);
  await capture('02-spolujezdec-pilot');
  await drag(-1.33,-.12);
  Object.assign(synthetic,{airborne:true,rotorSpeed:62,y:pad.y+42,roll:-.23,pitch:-.08});
  await wait(()=>__atc.player.y>__atc.helis[0].y+41);
  await page.keyboard.down('w');await page.keyboard.down('ArrowUp');await key('v');await key('e');
  await frames(6);await page.keyboard.up('ArrowUp');await page.keyboard.up('w');
  record('passenger controls',await page.evaluate(()=>({pilot:!!__atc.game.heli,shots:__atc.weapons.live.length,seat:__atc.player.seat,ride:!!__atc.player.inCar})));
  assert.equal(sentClaims+sentShots,0);
  assert.ok(await page.evaluate(()=>!__atc.game.heli && __atc.player.inCar?.proxy && !__atc.weapons.live.length));
  await capture('03-spolujezdec-let');
  await key('c');await wait(()=>!__atc.cam().fpView);await frames(10);
  await capture('04-spolujezdec-zvenku');
  const view=await page.evaluate(()=>__atc.cam());
  await page.mouse.wheel(0,-900);
  await drag(pad.heading+Math.PI-view.camYaw,view.camPitch,true);
  await frames(25);
  const close=await capture('05-posadka-detail');
  assert.ok(close.ownEye[2]<-2 && close.ownEye[2]>-4 && Math.abs(close.ownEye[0])<.7);
  await page.mouse.up({button:'right'});
  await key('Control+0');
  Object.assign(synthetic,{airborne:false,rotorSpeed:7,y:pad.y,roll:0,pitch:0});
  await wait(()=>!__atc.player.inCar.airborne);
  await key('e');await wait(()=>!__atc.player.inCar && !__atc.player.exiting && !__atc.ghosts.heliOf('sim:pilot')?.rightSeat);
  record('landed and released',await page.evaluate(()=>[__atc.player.y,__atc.helis[0].mesh.visible,__atc.heliClaims]));
  await key('e');await wait(()=>__atc.player.inCar?.proxy);
  phase=null;
  room.onState(other,{...pad,veh:null});
  await wait(()=>!__atc.player.inCar && !__atc.player.exiting && __atc.helis[0].mesh.visible && !__atc.heliClaims.length);
  record('pilot walked away, passenger safely on foot',true);
  pilotFlight(synthetic,0,true);phase='pilot';tick();
  await wait(()=>__atc.ghosts.heliOf('sim:pilot')?.mesh.visible && !__atc.helis[0].mesh.visible);
  await key('e');await wait(()=>__atc.player.inCar?.proxy);
  Object.assign(synthetic,{airborne:true,rotorSpeed:62,y:pad.y+14});
  await wait(()=>__atc.player.y>__atc.helis[0].y+13);
  phase=null;room.remove(other);
  await wait(()=>!__atc.player.inCar && !__atc.player.exiting && __atc.helis[0].mesh.visible && !__atc.heliClaims.length);
  record('pilot disconnect in flight, both on apron',await page.evaluate(()=>[__atc.helis[0].y,__atc.player.y]));
  assert.ok(await page.evaluate(()=>__atc.player.grounded && Math.abs(__atc.player.y-__atc.helis[0].y)<.65));
  await key('e');await wait(()=>!!__atc.game.heli);
  bot(other,'Alex');phase='request';
  await wait(()=>__atc.game.heli?.rightSeat?.seated && __atc.net.remotes.get('sim:pilot')?.seated);
  await key('c');await wait(()=>__atc.cam().fpView);
  await drag(-1.37,.14,true);
  await capture('06-pilot-spolujezdec');
  await page.mouse.up({button:'right'});
  await page.keyboard.down('ArrowUp');
  await wait(()=>__atc.game.heli.y>__atc.helis[0].pad.position.y+9);
  await page.keyboard.up('ArrowUp');
  await capture('07-pilot-let');
  await key('c');await wait(()=>!__atc.cam().fpView);await frames(8);
  await capture('08-pilot-zvenku');
  await page.keyboard.down('ArrowDown'); await wait(()=>!__atc.game.heli.airborne);
  await page.keyboard.up('ArrowDown');
  await key('e'); await wait(()=>!__atc.player.inCar && !__atc.player.exiting);
  record('local pilot took off, landed and exited',sentClaims);
  assert.ok(sentClaims>=1);
  // A second flight ends in a live wreck row, immediately followed by the
  // pilot stepping out. Replay the impact to exercise the one-hit guard.
  Object.assign(synthetic,{...pad,airborne:false,rotorSpeed:7});
  pilotFlight(synthetic,0,true);phase='pilot';tick();
  await wait(()=>__atc.ghosts.heliOf('sim:pilot')?.mesh.visible && !__atc.helis[0].mesh.visible);
  await key('e');await wait(()=>__atc.player.inCar?.proxy);
  Object.assign(synthetic,{airborne:true,rotorSpeed:55,y:pad.y+8});
  await wait(()=>__atc.player.y>__atc.helis[0].y+7);
  const time=await page.evaluate(()=>__atc.world.repairs.stamp(__atc.player.inCar));
  const hp=()=>page.evaluate(()=>__atc.vitals.hp());
  const full=await hp();
  const wreck=(n,air)=>room.onEvent(other,{type:'change',row:['wreck','h:0',n,other,
    ['heli',time.born,1,pad.x,air?pad.y+8:pad.y,pad.z,pad.heading,air,air?0:3,synthetic.flightId,0,air?-2:0,0,air?44:0],time]});
  synthetic.damage=1;tick();wreck(1,1);
  await wait(()=>__atc.player.inCar?.rocketWreck && __atc.player.inCar.airborne);
  await key('e');await frames(4);
  const hit=await hp();
  assert.ok(await page.evaluate(()=>__atc.player.inCar?.damage>=1 && __atc.player.inCar.airborne));
  assert.ok(Math.abs(full-hit-58)<1e-6);
  phase=null;wreck(2,0);room.onState(other,{...pad,veh:null});wreck(2,0);
  await wait(()=>!__atc.player.inCar && !__atc.player.exiting && __atc.helis[0].mesh.visible && __atc.helis[0].rocketWreck?.grounded);
  await key('e');await frames(6);
  const after=await hp();
  const stopped=await page.evaluate(()=>!__atc.player.inCar && !__atc.player.boarding && !__atc.heliClaims.length && __atc.helis[0].damage>=1);
  record('wreck, duplicate impact, no re-entry',{full,hit,after,stopped});
  assert.ok(stopped);assert.equal(hit,after);
  await capture('09-vrak');
  // The same peer now arrives in a car, close enough that both E targets
  // are in range. The closer door belongs to the car.
  const start=await page.evaluate(()=>({...__atc.player.pos,y:__atc.player.y}));
  car={k:'car',kd:'octavia',st:0,cl:0x426ba5,x:start.x,y:start.y,z:start.z+1.55,h:Math.PI/2,sp:0};
  phase='car';tick();
  await wait(()=>!!__atc.ghosts.proxyOf('sim:pilot'));
  await frames(4);await key('e');
  await wait(()=>__atc.player.inCar?.kind==='octavia' && !__atc.player.doorAnim);
  car.sp=8;
  await wait(x=>__atc.player.pos.x<x-17,start.x);
  car.sp=0;
  await wait(()=>__atc.player.inCar?.speed===0);
  await frames(6);
  const ride=await page.evaluate(()=>({seat:__atc.player.seat,x:__atc.player.pos.x,host:__atc.player.inCar.uid,
    claims:__atc.heliClaims,driver:!!__atc.game.car}));
  assert.ok(ride.seat===1 && ride.host===other && !ride.driver && !ride.claims.length);
  await key('e');await wait(()=>!__atc.player.inCar && !__atc.player.exiting);
  record('same peer in Octavia, ride and exit',{...ride,metres:start.x-ride.x});
  assert.deepEqual(report.errors,[]);
  report.ok=true;
} catch(e) {
  report.failure=e.stack;
  if(page && !page.isClosed()) console.log('status',await page.evaluate(()=>({
    text:document.body.innerText.slice(-650),api:window.__atc?.graphicsApi,frames:window.gpuFrames,
    boarding:window.__atc?.player?.boarding?.phase,pos:window.__atc?.player?.pos,seat:window.__atc?.player?.seat,
    pilot:!!window.__atc?.game?.heli,grant:window.__atc?.player?.inCar?.rightSeat,claims:window.__atc?.heliClaims,
    online:window.__atc?.net?.online,remotes:[...window.__atc?.net?.remotes?.keys()??[]]
  })).catch(()=>null));
  throw e;
} finally {
  clearInterval(timer); save();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  for(const client of ws?.clients??[]) client.terminate();
  ws?.close();
  await server?.close();
}
