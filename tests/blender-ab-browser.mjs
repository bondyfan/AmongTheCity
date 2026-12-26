// Run from the project root through atc-heavy. One offline game, no public scores.
// Compare the P12 at the hip and during a reload.
// With PLAYWRIGHT_MODULE pointing to playwright-core/index.mjs when needed:
// "$HOME/.local/bin/atc-heavy" --status
// "$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 tests/blender-ab-browser.mjs webgpu run /path/to/captures p12
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { summarize } from './blender-ab-stats.mjs';
import {join, resolve} from 'node:path';
import assert from 'node:assert/strict';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const [api='webgpu',job='probe',dest,subject='p12']=process.argv.slice(2);
assert(dest && api==='webgpu' && ['probe','shots','run','check'].includes(job) && subject==='p12',
  'Usage: node tests/blender-ab-browser.mjs webgpu probe|shots|run|check OUTPUT_DIR [p12]');
const ms=Number(process.env.SAMPLE_MS||(job==='check'?4000:20000));
assert(Number.isFinite(ms) && ms > 0, 'SAMPLE_MS must be positive');
const out=resolve(dest);
mkdirSync(out,{recursive:true});
const plugin={
  name:'blender-benchmark',
  transform(src,id) {
    if(!id.endsWith('/js/main.js'))return;
    // Test instrumentation is in memory only. End timestamps count actual
    // foreground play frames, excluding standby interval callbacks and menus.
    const pose='firstPerson.step(dt, scene, camera,';
    const end='eyeExposure.end(renderer);';
    const start='graphics.schedule(tick);';
    for (const token of [start,pose,end]) assert(src.includes(token),token);
    return src.replace(start,start+'window.abBegin?.();')
      .replace(pose,'window.abPose?.(camera,firstPerson,footCombat,dt);'+pose)
      .replace(end,'if(!fromInterval && !document.hidden && game.mode==="play")window.abFrame?.();'+end)
      +'\nwindow.benchAccess={footView,firstPerson,graphics,setYaw(yaw){camYaw=yaw;}};';
  }
};
let b,p;
const server=await createServer({server:{host:'127.0.0.1',port:54911,hmr:false,watch:null},logLevel:'error',plugins:[plugin]});
const errors=[], report={api,job,ms,subject,at:new Date().toISOString(),errors,shots:[],samples:[]};
const log=()=>writeFileSync(join(out,'run.json'),JSON.stringify(report,null,2));
try {
  await server.listen();
  const url=server.resolvedUrls.local[0];
  b=await chromium.launch({channel:'chrome',headless:true,timeout:85000,args:['--enable-gpu','--mute-audio']});
  p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1,serviceWorkers:'block'});
  p.setDefaultTimeout(75000);
  p.on('pageerror',e=>{errors.push(e.message); console.error('Error',e.stack?.slice(0,480))});
  p.on('console',m=>{if(/WebGPU:|GPUValidation|shader error|invalid device|failed.*[Pp]12/i.test(m.text())){
    errors.push(m.text().slice(0,360));console.error(errors.at(-1));
  }});
  await p.routeWebSocket('**/*',ws=>ws.close());
  await p.route('**/*',r=>{
    const req=r.request(), u=req.url();
    if(u.startsWith(url+'account/'))return r.fulfill({json:{}});
    if(u.includes('/dubina-v1/'))return r.fulfill({json:{top:[],best:null}});
    return u.startsWith(url)&&['GET','HEAD'].includes(req.method())?r.continue():r.abort();
  });
  await p.addInitScript(api=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'high',resScale:1,v:2,graphicsApi:api,volume:0,traffic:0,peds:0,police:0,showNames:false,season:'summer',weather:'clear',mouseLook:false,chatter:false,chatBubbles:false,chatVoice:false}));
    localStorage.setItem('atc-look','1-m01-m01');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',pose:{x:588,z:-199,heading:-Math.PI/2},carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:false}}}}));
    performance.setResourceTimingBufferSize(20000);
    window.gpuStats={calls:0,triangles:0};
    // Count draw calls on the active WebGPU device.
    if(api==='webgpu'&&window.GPURenderPassEncoder){
      for(const name of ['draw','drawIndexed']){
        const proto=GPURenderPassEncoder.prototype, fn=proto[name];
        proto[name]=function(...args){
          gpuStats.calls++;
          gpuStats.triangles+=Math.floor(args[0]/3)*(args[1]??1);
          return fn.apply(this,args);
        };
      }
    }
  },api);
  await p.goto(url+'?devmode&blenderAB=1',{waitUntil:'domcontentloaded',timeout:85000});
  await p.waitForFunction(()=>window.__atc?.game.mode==='play'&&__atc.world.terrain.ready(__atc.player.pos.x,__atc.player.pos.z),null,{timeout:160000});
  await p.evaluate(async()=>{
    const time=await import('/js/worldclock.js');
    time.setDevTime(15,35); time.pauseDevTime(true);
  });
  await p.waitForFunction(api=>__atc.graphicsApi===api&&__atc.world.ready(__atc.player.pos),api,{timeout:100000});
  report.env=await p.evaluate(()=>{
    const a=__atc, P=a.player, W=a.world, B=benchAccess;
    const backend=B.graphics.backend;
    if(a.graphicsApi!=='webgpu'||!(backend?.device instanceof GPUDevice)||!backend.canvas.isConnected)
      throw Error('WebGPU device is not active');
    const hud=document.createElement('style');
    hud.textContent='body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}';
    document.head.append(hud);
    const s=window.ab={hud,pose:'hip',api:a.graphicsApi,frames:0,record:null};
    const getCam=()=>[...a.camera.position.toArray(),...a.camera.quaternion.toArray(),a.camera.fov];
    window.abPose=(cam,fp,foot,dt)=>{
      if(s.still)fp.time=1.2-dt;
      if(cam.fov!==57){cam.fov=57;cam.updateProjectionMatrix()}
      if(s.still && s.pose==='inspect')foot.arms.reload=foot.arms.gun.reload*.67;
    };
    window.abBegin=()=>{gpuStats.calls=gpuStats.triangles=0};
    window.abFrame=()=>{
      s.frames++;
      const stats=gpuStats;
      s.calls=stats.calls;s.tri=stats.triangles;
      if(s.record){
        const {t,rows,done,duration}=s.record;
        const now=performance.now();
        rows.push([now,stats.calls,stats.triangles]);
        if(now-t>duration&&rows.length>3){s.record=null;done(rows)}
      }
    };
    s.set=async enabled=>{
      const hook=window.__p12AB;
      if(!hook)throw new Error('Missing P12 model toggle');
      const selected=await hook.set(enabled);
      if(selected!==enabled)throw new Error('model was not toggled');
      s.enabled=enabled;
    };
    s.read=()=>{
      const root=B.firstPerson.indoor.model?.root;
      let meshes=0,tris=0,parts=[];
      root?.traverseVisible(obj=>{if(!obj.isMesh)return;meshes++;const g=obj.geometry;const n=(g.index?.count??g.attributes.position.count)/3;tris+=n;parts.push([obj.name,n]);});
      return {pose:s.pose,enabled:s.enabled,meshes,tris,parts:parts.slice(0,18),cam:getCam(),draw:s.calls,tri:s.tri,focus:B.firstPerson.indoor.pistolFocus,actor:root?.name,game:a.game.mode,api:a.graphicsApi,frames:s.frames};
    };
    s.measure=duration=>new Promise(done=>{s.record={t:performance.now(),rows:[],done,duration}});
    const screen=backend.canvas;
    return {api:s.api,screen:[screen.width,screen.height],preset:a.settings.preset,scale:a.settings.resScale,traffic:a.settings.traffic,peds:a.settings.peds,player:P.pos,gpu:backend.label,time:a.tod,weather:a.settings.weather,city:W.built.size};
  });
  console.log('READY',report.env);
  assert.deepEqual(report.env.screen,[1920,1080]);
  const settle=async (n=7)=>{const f=await p.evaluate(()=>ab.frames);await p.waitForFunction(f=>ab.frames>=f,f+n)};
  const shot=async label=>{
    await settle(7);
    const state=await p.evaluate(()=>ab.read());
    console.log(label,JSON.stringify(state).slice(0,465));
    assert.equal(state.game,'play');assert.equal(state.api,api);
    if(state.enabled){
      const base=report.shots.at(-1);
      assert.equal(base.pose,state.pose);
      assert(base.cam.every((x,i)=>Math.abs(x-state.cam[i])<.001),'camera mismatch');
      assert.notEqual(base.tris,state.tris,'model did not switch');
    }
    await p.screenshot({path:join(out,label+'.png'),type:'png',timeout:60000});
    assert(statSync(join(out,label+'.png')).size>50000,'unexpectedly blank image');
    const clip={x:910,y:552,width:672,height:378};
    await p.screenshot({path:join(out,label+'-crop.jpg'),type:'jpeg',clip,quality:81});
    report.shots.push({label,...state});log();
  };
  const views=async poses=>{
    if(job==='check'){
      // Warm both versions without capturing or timing loading.
      for(const on of [false,true,false]){
        await p.evaluate(on=>ab.set(on),on);
        await settle(42);
      }
      return;
    }
    if(job!=='probe'){
      await p.evaluate(()=>ab.set(false));
      await p.waitForFunction(()=>document.querySelector('#blender-compare')?.getAttribute('aria-pressed')==='false'&&!document.querySelector('#blender-compare').hidden);
      const base=await p.evaluate(()=>ab.read().tris);
      await p.keyboard.press('F7');
      await p.waitForFunction(()=>document.querySelector('#blender-compare')?.getAttribute('aria-pressed')==='true');
      await settle(16);
      assert.notEqual(await p.evaluate(()=>ab.read().tris),base,'F7 did not change the intended mesh');
      await p.evaluate(()=>{ab.hud.disabled=true});
      await settle();
      await p.screenshot({path:join(out,poses[0]+'-game.png')});
      await p.evaluate(()=>{ab.hud.disabled=false});
      await p.keyboard.press('F7');
      await p.waitForFunction(()=>document.querySelector('#blender-compare')?.getAttribute('aria-pressed')==='false');
      await settle();
      assert.equal(await p.evaluate(()=>ab.read().tris),base,'F7 did not restore the mesh');
    }
    for(const pose of poses){
      await p.evaluate(pose=>{ab.pose=pose;ab.still=true},pose);
      if(job==='probe'){await p.evaluate(()=>ab.set(false));await shot(pose+'-before');continue}
      for(const on of [false,true]){
        await p.evaluate(on=>ab.set(on),on);
        await shot(pose+(on?'-after':'-before'));
      }
    }
  };
  const measure=async phase=>{
    if(job!=='run' && job!=='check')return;
    await p.evaluate(()=>{ab.still=false;ab.pose='hip';__atc.footCombat.arms.reload=0});
    await settle(75);
    // Three pairs for the main run. The separate control uses shorter,
    // balanced ABBA blocks to reduce sensitivity to changes in system load.
    const order=job==='check'?Array(5).fill([false,true,true,false]).flat():[false,true,true,false,false,true];
    for(const on of order){
      await p.evaluate(on=>ab.set(on),on);await settle(12);
      const ref=await p.evaluate(()=>ab.read());
      const rows=await p.evaluate(ms=>ab.measure(ms),ms);
      const fps=(rows.length-1)*1000/(rows.at(-1)[0]-rows[0][0]);
      report.samples.push({phase,on,ref,rows,fps});
      console.log(phase,on,rows.length,fps.toFixed(2));log();
    }
  };
  await settle(18);
  await p.evaluate(()=>{
    const a=__atc;
    benchAccess.footView.outside=true;
    benchAccess.setYaw(-Math.PI/2);
    a.footCombat.pitch=-.12;
    if(!a.footCombat.arms.owns(1))a.footCombat.arms.refillSlot(1);
    a.footCombat.select(1,a.player,a.input);
  });
  await p.waitForFunction(()=>__atc.cam().armFoot&&benchAccess.firstPerson.indoor.model?.root.name==='P12');
  await settle(35);
  await views(['hip','inspect']);
  await measure('p12');
  report.resources=await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>/p12|blender/i.test(r.name)).map(r=>[r.name.split(location.origin)[1],r.encodedBodySize]));
  report.summary=summarize(report.samples);
  console.log('ASSETS',report.resources);
  for(const [key,data] of Object.entries(report.summary))console.log('A/B',key,data.before.fps,data.after.fps,data.delta);
  log();
  assert.equal(errors.length,0);
}catch(e){
  console.error(e.message);
  if(p&&!p.isClosed())console.log('Diagnostic',await p.evaluate(()=>[window.__atc?.game?.mode,window.__atc?.cam(),document.body.innerText.slice(0,250),window.ab?.read()]).catch(()=>null));
  log();throw e;
}finally{await p?.close().catch(()=>{});await b?.close().catch(()=>{});await server.close()}
