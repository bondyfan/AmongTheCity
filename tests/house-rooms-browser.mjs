// One local game page, with a private save and all off-site traffic blocked.
// atc-heavy -- node --max-old-space-size=3072 tests/house-rooms-browser.mjs <dir>
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { enterFront } from './open-front.mjs';

const dir=process.argv[2];
if (!process.env.ATC_HEAVY_SLOT || !dir) throw Error('Run inside atc-heavy and supply an output directory');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
mkdirSync(dir,{recursive:true});
const result={homes:[],errors:[]};
let server,browser,page;
const save=()=>writeFileSync(join(dir,'webgpu.json'),JSON.stringify(result,null,2));
const wait=(fn,arg,timeout=90000)=>page.waitForFunction(fn,arg,{timeout});
async function shot(name,variant,fi) {
  const view=await page.evaluate(({variant,fi})=>probe.focus(variant,fi),{variant,fi});
  if (!view) return;
  await wait(v=>probe.active() && probe.frame>=v.frame+5 && __atc.interiors.visit.rooms?.fi===v.fi &&
    __atc.interiors.visit.rooms?.model===probe.m,view,25000);
  await page.screenshot({path:join(dir,name+'.jpg'),quality:92,timeout:18000});
  const lamps=await page.evaluate(()=>{
    const visit=__atc.interiors.visit;
    return {fittings:visit.rooms.lights.length,sources:visit.lights.map(l=>({
      x:l.position.x,y:l.position.y,z:l.position.z,intensity:l.intensity
    }))};
  });
  result.homes.at(-1).shots.push({name,variant,...view,lamps});
  save();
}

try {
  server=await createServer({server:{host:'127.0.0.1',port:54965,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:800},deviceScaleFactor:1});
  page.setDefaultTimeout(110000);
  page.on('pageerror',err=>{result.errors.push(err.message); console.error(err.stack?.slice(0,480))});
  page.on('console',m=>{if (/GPUValidation|WebGPU:|Invalid ShaderModule/i.test(m.text())) result.errors.push(m.text().slice(0,300))});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || u.startsWith(url+'local-assets/') || r.request().method()!=='GET') return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-look-free','1-m06-m06');
    // Start near the houses in a fresh, isolated free-play slot.
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:1277,z:-3686,h:0}}));
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    const original=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      original.call(this,opts);
      if (this.canvas.id==='atc-webgpu') window.activeDevice=opts.device;
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-mode.free:enabled,.atc-welcome:enabled').first().waitFor();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);
    clock.overrideSky(.60);
  });
  const free=page.locator('.atc-mode.free:enabled');
  if (await free.count()) {
    const picker=await free.getAttribute('aria-haspopup')==='dialog';
    await free.click();
    if (picker) {
      await page.locator('.atc-cities input').check();
      await page.getByRole('button',{name:'Pardubice',exact:true}).click();
    }
  } else {
    await page.locator('.atc-welcome:enabled').click();
    await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:180000});
  }
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && window.activeDevice instanceof GPUDevice &&
    (__atc.game.mode==='play' || document.querySelector('.welcome-film')) &&
    !document.getElementById('enter-overlay'),null,210000);
  console.log('WebGPU canvas ready');
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film') && __atc.footCombat);
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {world,camera,player}=__atc;
    const p=window.probe={frame:0};
    const render=WorldRenderer.prototype.render;
    p.active=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===activeDevice &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected && __atc.game.mode==='play';
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      const visible=player.mesh.visible;
      if (p.view) {
        const {eye,target}=p.view;
        player.mesh.visible=false;
        camera.position.set(...eye); camera.lookAt(...target);
        camera.fov=65; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      }
      try { return render.call(this,frame); }
      finally { p.frame++; player.mesh.visible=visible; }
    };
    p.place=(x,z,y=world.walkY(x,z))=>{
      p.view=null;
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y,vy:0,speed:0,grounded:true});
    };
    p.entry=d=>{
      const e=p.m.plan.entrance;
      p.place(e.x-e.nx*d,e.z-e.nz*d);
    };
    p.walk=inward=>{
      if (!p.active()) throw Error('Inactive renderer');
      const e=p.m.plan.entrance;
      const yaw=Math.atan2(e.nx,e.nz)+(inward ? 0 : Math.PI);
      const depth=()=>(e.x-player.pos.x)*e.nx+(e.z-player.pos.z)*e.nz;
      const input={keys:new Set(),moveX:0,moveZ:-.42}, path=[];
      const from=depth();
      for (let i=0;i<260;i++) {
        player.update(1/60,{input,world,camYaw:yaw});
        if (i%10===0) path.push([player.pos.x,player.y,player.pos.z]);
        if (inward ? depth()>1.74 : depth()<-1.65) break;
      }
      input.moveZ=0;
      for(let i=0;i<15;i++) player.update(1/60,{input,world,camYaw:yaw});
      const {x,z}=player.pos;
      return {from,to:depth(),path,inside:__atc.interiors.modelAt(x,z)===p.m};
    };
    // As in the shared staircase check, start on the lower landing. Only
    // steering and the actual ground contacts can change floors from here.
    p.ascend=(pace=.5)=>{
      if (!p.active()) throw Error('Inactive renderer');
      const {fr,floors,core:{run,land}}=p.m.plan;
      const xy=(u,v)=>[fr.cx+fr.ux*u+fr.vx*v,fr.cz+fr.uz*u+fr.vz*v];
      const a=run.u0+.544,b=run.u1-.544,side=(land.v0+land.v1)/2,step=(run.v0+run.v1)/2;
      const input={keys:new Set(),moveX:0,moveZ:0},path=[],turn=[];
      p.place(...xy((a+b)/2,side),floors[0].y);
      for (const [u,v] of [[a,side],[a,step],[b,step],[b,side]]) {
        const [x,z]=xy(u,v);
        for (let frame=0;frame<430;frame++) {
          const dx=player.pos.x-x,dz=player.pos.z-z,d=Math.hypot(dx,dz);
          if (d<.012) break;
          input.moveZ=-Math.min(pace,d*1.9);
          player.update(1/60,{input,world,camYaw:Math.atan2(dx,dz)});
          if (path.length===3 && ((d<.87 && d>.60 && turn.length<26) || frame===429)) {
            const {x:px,z:pz}=player.pos,y=player.y;
            const q={x:px-.02*dx/d,z:pz-.02*dz/d};
            const near=p.m.pushOut(q,.38,y+.49,y+1.72);
            turn.push({frame,px,pz,d,y,near,ground:world.supportY(px,pz,y+.55),vy:player.vy,speed:player.speed});
          }
        }
        path.push({x,z,y:player.y,error:Math.hypot(player.pos.x-x,player.pos.z-z)});
        if (path.at(-1).error>.06) break;
      }
      return {path,start:floors[0].y,target:floors[1].y,actual:player.y,turn,pace};
    };
    // Place the eye only in a clear, supported part of the room. Keep
    // the real collision model, streamed occupant population and lighting.
    p.focus=(variant,fi)=>{
      if (!p.active()) throw Error('Inactive renderer');
      const m=p.m, b=m.pieces.find(o=>o.household?.variant===variant && o.household.fi===fi);
      if (!b) return;
      const y=m.plan.floors[fi].y,c=Math.cos(b.yaw),s=Math.sin(b.yaw);
      const angles=variant==='bed' ? [.84,-.81,0,.4,-.37,1.94,-1.94,1.48,-1.48] : [.84,-.81,0,.4,-.37];
      for (const distance of [2.91,2.52,2.18,1.81,1.52,1.24,.96,.52]) for (const dx of angles) {
        if (distance<1.24 && Math.abs(dx)<1.3) continue;
        const x=b.x+s*distance+c*dx, z=b.z+c*distance-s*dx;
        if (Math.abs(m.supportY(x,z,y+.54)-y)>.02 || m.pushOut({x,z},.37,y+.14,y+1.79) ||
            __atc.interiors.modelAt(x,z)!==m) continue;
        let blocked=false;
        for (let i=1;i<17;i++) if (m.occupied(x+(b.x-x)*i/17,y+1.24,z+(b.z-z)*i/17)) blocked=true;
        if (blocked) continue;
        p.place(x,z,y);
        const target=[b.x,y+(variant==='counter'?1.08:.87),b.z];
        return p.view={eye:[x,y+1.57,z],target,fi,frame:p.frame};
      }
    };
    p.finishes=()=>Object.fromEntries(Object.entries(__atc.interiors.visit.rooms.batch.meshes)
      .filter(([,m])=>m.visible).map(([k,m])=>[k,[...m.instanceMatrix.array.subarray(0,m.count*16),
        ...m.instanceColor.array.subarray(0,m.count*3)]]));
    p.signature=()=>p.m.pieces.filter(b=>b.household).map(b=>
      [b.household.fi,b.household.variant,b.x,b.y,b.z,b.hx,b.hy,b.hz,b.yaw,b.col]);
  });
  await wait(()=>probe.active() && probe.frame>5);
  result.device=await page.evaluate(()=>{
    const {vendor,architecture,description}=activeDevice.adapterInfo;
    return {api:__atc.graphicsApi,vendor,architecture,description,active:probe.active(),at:new Date().toISOString()};
  });
  console.log(result.device); save();
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  for (const [x,z,shots] of [
    [1283.2,-3684.4,['counter','sofa','bed','tub','coats']],
    [1294.5,-3687.4,['counter','bed','sofa']],
    [1339.8,-3738,['sofa','counter','bed','study']],
    [1306.7,-3591.3,['counter','sofa','bed','study']],
    [1082,-3768.8,['counter','sofa','bed','study']]
  ]) {
    await page.evaluate(async({x,z})=>{
      const {world}=__atc;
      await world.city.ensureTiles(x,z);
      world.terrain.ensure?.(x,z);
      probe.place(x-1,z-1);
      probe.find=()=>[...__atc.interiors.models.values()].find(m=>m.f.o[0][0]===x && m.f.o[0][1]===z);
    },{x,z});
    console.log('Stream',x,z);
    await wait(()=>probe.active() && probe.find()?.plan?.entrance &&
      __atc.world.terrain.ready(__atc.player.pos.x,__atc.player.pos.z));
    const id=await page.evaluate(()=>{probe.m=probe.find(); probe.entry(-1.48); return probe.m.f._id});
    await wait(()=>probe.active() && __atc.interiors.visit.rooms?.model===probe.find() && probe.find()?.interiorBuilt);
    await page.evaluate(()=>{probe.m=probe.find()});
    await enterFront(page,id);
    const home=await page.evaluate(()=>{
      const {m}=probe, r=__atc.interiors.visit.rooms;
      const pieces=probe.signature(), materials=Object.fromEntries(Object.entries(r.batch.meshes).map(([k,v])=>[k,v.count]));
      const walk=probe.walk(true);
      return {id:m.plan.id,storeys:m.plan.storeys,entry:m.plan.entrance,walk,pieces,materials,shots:[]};
    });
    result.homes.push(home);save();
    console.log('Inside',id,home.storeys,home.walk.from,home.walk.to,home.walk.inside,home.pieces.map(b=>b[1]).join(' '));
    assert.ok(home.pieces.length && home.materials.fabric && home.materials.veneer);
    if (result.homes.length===1) {
      assert.ok(home.walk.inside && home.walk.to>1.3);
      await page.evaluate(()=>{probe.first=JSON.stringify(probe.finishes())});
      home.exit=await page.evaluate(()=>probe.walk(false));
      assert.ok(!home.exit.inside && home.exit.to<-1);
      await page.evaluate(()=>probe.entry(-8.5));
      await wait(()=>__atc.interiors.visit.rooms?.model!==probe.m);
      await page.evaluate(()=>probe.entry(-1.48));
      await wait(()=>__atc.interiors.visit.rooms?.model===probe.m);
      await enterFront(page,id);
      home.reentry=await page.evaluate(()=>probe.walk(true));
      assert.ok(home.reentry.inside && home.reentry.to>1.3);
      assert.deepEqual(await page.evaluate(()=>probe.signature()),home.pieces);
      home.identical=true;
      home.identicalFinishes=await page.evaluate(()=>JSON.stringify(probe.finishes())===probe.first);
      assert.ok(home.identicalFinishes);
      save();
    }
    for (const variant of shots) {
      const fi=home.storeys>1 && ['bed','study'].includes(variant) ? 1 : 0;
      if (fi && !home.stairs) {
        home.stairs=await page.evaluate(()=>probe.ascend(1));
        home.slow=await page.evaluate(()=>probe.ascend(.5));
        console.log('Stairs',id,home.stairs.start,home.stairs.actual,home.stairs.target);
        save();
      }
      await shot(id+'-'+variant,variant,fi);
    }
    home.residents=await page.evaluate(()=>__atc.interiors.occupants.filter(o=>o.model===probe.m)
      .map(o=>({x:o.x,z:o.z,fi:o.fi,tx:o.tx,tz:o.tz,activity:o.activity,goal:o.task?.activity})));
    save();
  }
  assert.ok(result.homes.every(m=>m.walk.inside && m.walk.to>1.3 && m.shots.length>0));
  assert.ok(result.homes.some(m=>m.shots.some(s=>s.fi>0)),'upstairs room');
  for (const stairs of result.homes.flatMap(h=>h.stairs ? [h.stairs,h.slow] : [])) {
    assert.ok(stairs.path.length===4 && stairs.path.every(p=>p.error<.06));
    assert.ok(Math.abs(stairs.target-stairs.actual)<.04);
  }
  const alcove=result.homes[1].shots.find(s=>s.variant==='bed');
  assert.ok(alcove?.lamps.sources.some(l=>l.intensity>0),'alcove lighting');
  assert.deepEqual(result.errors,[]);
  console.log('Verified',result.homes.map(m=>[m.id,m.shots.length,m.residents.length]));
} catch (e) {
  result.failure=e.message;
  console.error(await page?.evaluate(()=>({api:window.__atc?.graphicsApi,mode:window.__atc?.game.mode,
    phase:window.__atc?.career?.welcome()?.phase,frame:window.probe?.frame,film:!!document.querySelector('.welcome-film'),
    ready:window.__atc?.career?.welcomeReady(),opening:window.__atc?.career?.freeOpening(),model:window.probe?.m?.plan?.id,
    visit:window.__atc?.interiors?.visit?.rooms?.model?.plan?.id})).catch(()=>{}));
  throw e;
} finally {
  save();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
