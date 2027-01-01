// Launch through atc-heavy with PLAYWRIGHT_MODULE and an output path.
// Same one-page local Room fixture as heli-crew-browser. No external traffic.
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { createRequire } from 'node:module';
import { Room } from '../server-city/room.js';
const {WebSocketServer}=createRequire(new URL('../server-city/package.json',import.meta.url))('ws');
const dir=process.argv[2];
if(!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Use atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
mkdirSync(dir,{recursive:true});
const me='p'+'1'.repeat(32), world='relaxed', room=new Room(world,'coop',17);
const position={x:-2270,y:223.47,z:1661,h:Math.PI,rg:'cz',at:Date.now()};
const account={uid:me,devModeMs:3600000,saves:{},positions:{relaxed:position},position,character:{name:'Dana',look:'1-m01-m01',version:1}};
const report={checks:[],errors:[],shots:[]};
const record=(what,data)=>{report.checks.push({what,data}); console.log(what,JSON.stringify(data));};
const save=()=>writeFileSync(join(dir,'run.json'),JSON.stringify(report,null,2));
const bot=(uid,nm)=>room.add(uid,{readyState:1,bufferedAmount:0,player:{nm,ap:'1-f01-f01',world},send(){}});
bot('room:authority','Host');
let server,ws,browser,page;
const wait=(fn,arg=null,timeout=32000)=>page.waitForFunction(fn,arg,{timeout});
const frames=async n=>wait(stop=>window.gpuFrames>=stop,n+await page.evaluate(()=>window.gpuFrames));
async function capture(name) {
  const shot=await page.evaluate(()=>{
    const a=window.__atc, c=window.target, f=c.rocketWreck;
    if(a.graphicsApi!=='webgpu'||activeDevice!==backend.device || !backend.canvas.isConnected) throw Error('Inactive WebGPU');
    return {name:c.kind??'R22',x:c.x,y:c.y,z:c.z,damage:c.damage??0,projectiles:a.weapons.live.length,
      shots:a.footCombat.stats.shots,ammo:a.footCombat.arms.ammo?.rounds,age:f?(a.world.repairs.clock()-f.time.born)/1000:null,
      visible:c.mesh.visible,fire:a.scene.userData.vehicleFireLights?.length??0,frames:window.gpuFrames};
  });
  await page.screenshot({path:join(dir,name+'.jpg'),quality:90});
  report.shots.push({name,shot}); record(name,shot);save();
  return shot;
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
        room.onState(me,m.state);
      }
      if(m.t==='event') {
        if(m.ev.type==='boom' || m.ev.row?.[0]==='wreck') record('wire',m.ev);
        room.onEvent(me,m.ev,m.to);
      }
      if(m.t==='ping') client.send(JSON.stringify({t:'pong',ts:m.ts,now:Date.now()}));
    });
    client.on('close',()=>{if(room.players.get(me)?.ws===client) room.remove(me);});
  });
  server=await createServer({server:{host:'127.0.0.1',port:5538,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0],local='http://127.0.0.1:'+ws.address().port;
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1184,height:666},serviceWorkers:'block'});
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
  await wait(()=>window.__atc?.game.mode==='play' && window.gpuFrames>10 && !document.querySelector('#enter-overlay'),null,100000);
  const gpu=await page.evaluate(()=>{
    if(__atc.graphicsApi!=='webgpu'||!(window.activeDevice instanceof GPUDevice)||activeDevice!==backend.device||
      !backend.canvas.isConnected || __atc.net.net.role!=='guest') throw Error('Need WebGPU and ordinary guest');
    const info=activeDevice.adapterInfo;
    return {api:__atc.graphicsApi,vendor:info.vendor,architecture:info.architecture,description:info.description,
      role:__atc.net.net.role,world:__atc.net.net.code,uid:__atc.uid};
  });
  record('active GPU and room',gpu);
  assert.equal(gpu.world,'relaxed');
  await page.keyboard.press('8');
  await wait(()=>__atc.footCombat.arms.gun?.rocket);
  await page.mouse.move(592,333);
  await page.mouse.down({button:'right'});
  for(const name of ['pad','car']) {
    await page.evaluate(name=>{
      const a=__atc,p=a.player,h=a.helis[0];
      const c=window.target=name==='pad'?h:a.vehicles.add('octavia',h.x-16,h.z,Math.PI/2,0xec4337);
      if(c!==h) {
        c.cid='u:fixture-vehicle';
        c.y=a.world.surfaceY(c.x,c.z,h.y).y;
        a.parked.push(c);
      }
      p.pos.x=c.x-.36; p.pos.z=c.z+12;
      p.y=a.world.supportY(p.pos.x,p.pos.z,c.y+.8);
      p.vy=0; p.grounded=true;
      const i=a.input,old=i.takeDrag,s=(i.locked?.0026:.004)*a.footCombat.arms.sensitivity;
      i.takeDrag=()=>{i.takeDrag=old;return {x:a.cam().camYaw/s,y:0};};
    },name);
    await frames(6);
    await wait(()=>__atc.footCombat.arms.ammo.rounds===1 && !__atc.footCombat.arms.reload && __atc.footCombat.arms.zoom>.88);
    await page.evaluate(()=>{
      const a=__atc,p=a.player,c=target;
      const dx=c.x-p.pos.x,dz=c.z-p.pos.z;
      const n=Math.hypot(dx,dz), yaw=Math.atan2(-dx,-dz)+Math.asin(.36/n);
      const old=a.input.takeDrag,s=(a.input.locked?.0026:.004)*a.footCombat.arms.sensitivity;
      a.input.takeDrag=()=>{a.input.takeDrag=old;return {x:(a.cam().camYaw-yaw)/s,y:0};};
      a.footCombat.pitch=Math.atan2(c.y+1.12-a.camera.position.y,n);
    });
    await frames(3);
    const before=await capture(name+'-before');
    assert.equal(before.damage,0);
    await page.mouse.click(592,333);
    await wait(()=>target.damage>=1 && target.rocketWreck,null,14000);
    const after=await capture(name+'-hit');
    assert.equal(after.shots,before.shots+1);
    await wait(()=>__atc.world.repairs.clock()-target.rocketWreck.time.born>5700);
    const later=await capture(name+'-6s');
    assert.ok(later.visible && later.damage>=1 && later.fire>0);
    await page.keyboard.press('r');
  }
  assert.equal(report.checks.filter(r=>r.what==='wire' && r.data.type==='boom').length,2);
  assert.equal(report.checks.filter(r=>r.what==='wire' && r.data.row?.[0]==='wreck').length,2);
  assert.deepEqual(report.errors,[]);
} catch(e) {
  if(page && !page.isClosed()) console.log('status',await page.evaluate(()=>({
    text:document.body.innerText.slice(0,600),api:window.__atc?.graphicsApi,frames:window.gpuFrames,
    pos:window.__atc?.player?.pos,cam:window.__atc?.cam(),slot:window.__atc?.footCombat?.arms?.slot,
    stats:window.__atc?.footCombat?.stats?.last,damage:window.target?.damage
  })).catch(()=>null));
  throw e;
} finally {
  if(report.shots.length) save();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  for(const client of ws?.clients??[]) client.terminate();
  ws?.close();
  await server?.close();
}
