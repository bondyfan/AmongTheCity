// Offline WebGPU check on the Labe. Use atc-heavy, CAPTURE_DIR and PLAYWRIGHT_MODULE.
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
const { CAPTURE_DIR:dir, PLAYWRIGHT_MODULE, ATC_HEAVY_SLOT }=process.env;
if (!dir || !ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const { chromium }=await import(PLAYWRIGHT_MODULE || 'playwright-core');
const report={errors:[]};
let server,browser,page;
mkdirSync(dir,{recursive:true});
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1088,height:680},deviceScaleFactor:1});
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.stack?.slice(0,320));});
  page.on('console',m=>{if (/GPUValidation|WebGPU:|worker failed|Invalid ShaderModule/i.test(m.text())) {
    report.errors.push(m.text().slice(0,280));console.warn(report.errors.at(-1));
  }});
  await page.routeWebSocket(u=>u.host!==new URL(url).host,ws=>ws.close());
  await page.route('**/*',r=>{
    const req=r.request(),u=req.url();
    if (/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    return u.startsWith(url) && ['GET','HEAD'].includes(req.method()) ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',resScale:1,v:2,graphicsApi:'webgpu',
      volume:0,traffic:0,peds:0,season:'summer',weather:'clear',mouseLook:false,chatter:false,chatVoice:false}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:968,z:-1108,heading:-2.34},carry:{devPlace:'Pardubice, Labe',live:{name:'Host',choice:{
        mode:'single',freeroam:true,realistic:true,start:null}}}}));
    window.activeGPU=()=>{
      const el=document.getElementById('atc-webgpu');
      if (window.__atc?.graphicsApi!=='webgpu' || !el?.getClientRects().length) return false;
      const ctx=el.getContext('webgpu'), device=ctx?.getConfiguration()?.device;
      return ctx instanceof GPUCanvasContext && device instanceof GPUDevice && device;
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.activeGPU?.(),null,{timeout:150000});
  report.gpu=await page.evaluate(()=>{
    const {vendor,architecture,description}=activeGPU().adapterInfo;
    return {api:__atc.graphicsApi,preset:__atc.settings.preset,device:[vendor,architecture,description]};
  });
  console.log(report.gpu);
  await page.waitForFunction(()=>activeGPU() && __atc.game.mode==='play' && __atc.world?.ready(__atc.player.pos) &&
    __atc.world.piers.live.has('w1065844123'),null,{timeout:180000});
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {stand,blockedByBoat}=await import('/js/boating/swimmer.js');
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60); clock.overrideSky(.60);
    const {player:p,world,waterPlay:g,input}=__atc,s=g.waters;
    const gpu=activeGPU();
    const t=window.probe={frames:0,stages:[],impacts:[],events:[],minY:0};
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(...args) {
      if (gpu!==activeGPU() || this.device!==gpu) throw Error('WebGPU lost');
      t.frames++;
      return render.apply(this,args);
    };
    const burst=g.fx.burst;
    g.fx.burst=function(x,y,z,k,impact,...args) {
      if(impact && Math.hypot(p.pos.x-x,p.pos.z-z)<.1) t.impacts.push(k);
      return burst.call(this,x,y,z,k,impact,...args);
    };
    const onLeap=p.onLeap;
    p.onLeap=function(event,...args) {
      t.events.push(event);
      return onLeap?.call(this,event,...args);
    };
    // OSM segment by the Labe pier. Find a free approach with built bank
    // triangles, away from the berths, the pier and any crossing paths.
    function shore() {
      for (let i=0;i<50;i++) {
        const f=.23+i*.013;
        const x=964.9+56.2*f,z=-1109-57.7*f;
        const len=Math.hypot(57.7,56.2),dx=-57.7/len,dz=-56.2/len;
        const w=s.at(x+dx*4,z+dz*4);
        if (!w || !Number.isFinite(world.naturalBanks.heightAt(x+.3*dx,z+.3*dz))) continue;
        let free=true;
        for(let r=-.6;r<8;r+=.2) {
          const u=x+r*dx,v=z+r*dz;
          if (world.piers.blocked(u,v,.7) || s.deck(u,v,Infinity) || blockedByBoat(g.boats,u,v) ||
              g.boats.some(b=>Math.hypot(b.x-u,b.z-v)<4)) {free=false;break;}
        }
        if(free) return {x:x-.45*dx,z:z-.45*dz,dx,dz};
      }
      throw Error('No open approach');
    }
    t.place=jump=>{
      g.reset();
      const lane=jump ? {x:975.55,z:-1128.55,dx:-.72,dz:-.694} : shore();
      const {x,z,dx,dz}=lane;
      const y=jump?world.piers.floor(x,z):world.supportY(x,z,world.terrain.heightAt(x,z)+.6);
      if (!Number.isFinite(y)) throw Error('Missing floor');
      p.heading=Math.atan2(-dx,-dz);
      stand(p,x,z,y);
      t.lane=lane; t.direction=0; t.distance=0;
      t.stages=[]; t.events=[]; t.impacts=[]; t.minY=0; t.maxPitch=0;
      t.lastY=y; t.rise=0; t.drop=0;
    };
    const step=g.step;
    g.step=function(dt,controls,yaw,...args) {
      if (t.lane) {
        const {dx,dz,x,z}=t.lane;
        const d=t.direction;
        input.touch.active=true;
        input.touch.mx=d*(dx*Math.cos(yaw)-dz*Math.sin(yaw));
        input.touch.mz=d*(dx*Math.sin(yaw)+dz*Math.cos(yaw));
        t.distance=(p.pos.x-x)*dx+(p.pos.z-z)*dz;
      }
      step.call(this,dt,controls,yaw,...args);
      if (!t.lane) return;
      const phase=g.ride?'ride':g.escape?'escape':g.swim?.climb?'climb':g.swim?.fall || p.jumped?'air':
        p.swimming?'swim':g.swim?'wade':'land';
      if(t.stages.at(-1)!==phase) t.stages.push(phase);
      t.rise=Math.max(t.rise,p.y-t.lastY);
      t.drop=Math.max(t.drop,t.lastY-p.y);
      t.lastY=p.y;
      if(g.swim) t.minY=Math.min(t.minY,p.y-g.level);
      t.maxPitch=Math.max(t.maxPitch,Math.abs(p.mesh.rotation.x));
    };
    t.read=()=>({api:__atc.graphicsApi,frames:t.frames,lane:t.lane,at:[p.pos.x,p.y,p.pos.z],
      human:p._cit.human,stages:t.stages,distance:t.distance,depth:g.swim?.depth,
      impacts:t.impacts,events:t.events,minY:t.minY,maxPitch:t.maxPitch,grounded:p.grounded,
      rise:t.rise,drop:t.drop,eye:__atc.cam().armFoot && g.swim
        ? __atc.camera.position.y-g.swim.surface : undefined});
  });
  const wait=fn=>page.waitForFunction(fn,null,{timeout:45000});
  const save=async name=>{
    const v=report[name]=await page.evaluate(()=>probe.read());
    console.log(name,v);
    assert.equal(v.api,'webgpu');
    await page.screenshot({path:join(dir,name+'.jpg'),quality:90});
    return v;
  };
  await wait(()=>activeGPU() && probe.frames>15);
  await page.evaluate(()=>{probe.place(false); probe.direction=.77;});
  await wait(()=>activeGPU() && probe.stages.includes('wade') && __atc.waterPlay.swim?.depth>.3);
  await save('wade');
  await wait(()=>activeGPU() && probe.distance>6 && __atc.player.swimming);
  const deep=await save('swim');
  assert.ok(deep.maxPitch>.8);
  await page.evaluate(()=>probe.direction=-1);
  await wait(()=>activeGPU() && !__atc.waterPlay.active && probe.distance<.4);
  await page.evaluate(()=>probe.direction=0);
  const bank=await save('bank');
  assert.deepEqual(bank.stages,['land','wade','swim','wade','land']);
  assert.ok(bank.grounded);
  await page.evaluate(()=>{probe.place(true); probe.direction=1; __atc.input.keys.add('Space');});
  await wait(()=>activeGPU() && probe.events.includes('jump'));
  await page.evaluate(()=>__atc.input.keys.delete('Space'));
  await wait(()=>activeGPU() && __atc.player.swimming && __atc.waterPlay.swim.age>.34);
  await page.evaluate(()=>probe.direction=0);
  const jump=await save('jump');
  assert.ok(jump.stages.includes('air') && jump.minY< -1.32);
  assert.deepEqual(jump.events,['jump']);
  assert.equal(jump.impacts.length,1);
  await wait(()=>activeGPU() && __atc.waterPlay.swim?.age>1.6);
  const recovered=await save('recovered');
  assert.ok(Math.abs(await page.evaluate(()=>__atc.player.y+1.29-__atc.waterPlay.level))<.11);
  assert.ok(recovered.depth>1.4);
  // Swim back up to the face of the pier, release the stick during the
  // pull-up and check that the normal walking floor is the deck.
  await page.evaluate(()=>probe.direction=-1);
  await wait(()=>activeGPU() && __atc.waterPlay.swim?.climb?.k>.3);
  await page.evaluate(()=>probe.direction=0);
  await save('climb');
  await wait(()=>activeGPU() && !__atc.waterPlay.active && __atc.player.grounded);
  assert.ok(await page.evaluate(()=>{
    const {player:p,world}=__atc;
    return Math.abs(world.piers.floor(p.pos.x,p.pos.z)-p.y)<.04;
  }));
  await save('deck');
  // Get beyond disembarkation range of the pier, which takes precedence.
  await page.evaluate(()=>probe.direction=1);
  await wait(()=>activeGPU() && __atc.player.swimming && probe.distance>2);
  await page.keyboard.press('c');
  await wait(()=>activeGPU() && __atc.cam().armFoot && probe.distance>3.5);
  const first=await save('first');
  assert.ok(first.eye>=.069);
  await page.keyboard.press('c');
  await wait(()=>activeGPU() && probe.distance>6);
  await page.evaluate(()=>probe.direction=0);
  // Place a real RIB a few metres out from the swimmer, then use E both ways.
  await page.evaluate(async()=>{
    const {craft,fits}=await import('/js/boating/motion.js');
    const {types}=await import('/js/boating/models.js');
    const {waterPlay:g,player:p}=__atc;
    for (const h of [-.78,-.52,-1.03]) {
      const x=p.pos.x-2.6*Math.cos(h),z=p.pos.z+2.6*Math.sin(h);
      const boat=craft(types[0],g.swim.w,x,z,h);
      if(fits(g.waters,boat,x,z,h,g.boats)) {g.add(boat);break;}
    }
    if(!g.nearest()) throw Error('No available boat');
  });
  await page.keyboard.press('e');
  await wait(()=>activeGPU() && __atc.waterPlay.ride && !__atc.waterPlay.ride.board);
  assert.ok(await page.evaluate(()=>__atc.player.mesh.parent===__atc.waterPlay.ride.mesh));
  await save('boat');
  await page.keyboard.press('e');
  await wait(()=>activeGPU() && __atc.waterPlay.swim?.age>.55 && __atc.player.swimming);
  assert.ok(await page.evaluate(()=>__atc.player.mesh.parent===__atc.scene));
  await save('disembark');
  // Start a test car in open water. The normal driving tick decides when
  // to release the wheel, move the driver to safety and retire the vehicle.
  await page.evaluate(()=>{
    const {waterPlay:g,vehicles,game,player:p}=__atc;
    g.reset();
    const c=window.testCar=vehicles.add('octavia',p.pos.x-7,p.pos.z-7,.78,0x2765ac);
    c.ignition='running'; c.unlocked=true; c.speed=5;
    game.car=c;
    p.setInCar(c);
  });
  await wait(()=>activeGPU() && probe.stages.includes('escape') && !__atc.game.car &&
    !__atc.player.inCar && __atc.player.swimming && __atc.waterPlay.swim?.age>.6);
  await save('escape');
  await wait(()=>activeGPU() && !__atc.waterPlay.sinking.length);
  assert.ok(await page.evaluate(()=>!testCar.mesh.parent && __atc.player.mesh.parent===__atc.scene));
  assert.deepEqual(report.errors,[]);
} catch (error) {
  console.error(await page?.evaluate(()=>window.probe?.read?.() ??
    {api:window.__atc?.graphicsApi,mode:window.__atc?.game?.mode}).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2));
}
