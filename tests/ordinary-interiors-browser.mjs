// Run with atc-heavy, PLAYWRIGHT_MODULE and one local evidence directory.
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { enterFront } from './open-front.mjs';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir=process.argv[2];
if (!process.env.ATC_HEAVY_SLOT || !dir) throw Error('Run with atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
mkdirSync(dir,{recursive:true});
const run={entries:[],shots:[],errors:[]};
const log=()=>writeFileSync(join(dir,'visit.json'),JSON.stringify(run,null,2));
const wait=(fn,arg,timeout=50000)=>page.waitForFunction(fn,arg,{timeout});
async function shot(name) {
  const start=await page.evaluate(()=>probe.frame);
  await wait(n=>probe.live() && probe.frame>n+6,start);
  const info=await page.evaluate(()=>probe.state());
  await page.screenshot({path:join(dir,name+'.jpg'),quality:90,timeout:16000});
  run.shots.push({name,info});
  log();
}
async function entry(x,z,type) {
  const id=await page.evaluate(async({x,z})=>{
    if (!probe.live()) throw Error('Missing GPU');
    const {world,interiors}=__atc;
    await world.city.ensureTiles(x,z);
    const f=world.city.buildings.find(o=>o.o[0][0]===x && o.o[0][1]===z);
    if (!f) throw Error('Unknown footprint '+x+','+z);
    const door=interiors._doors(f)[0];
    if (!door) throw Error('No street entrance at '+f._id);
    probe.loading={id:f._id,f,samples:[],premature:0};
    probe.place(door.x+door.nx*3.1,door.z+door.nz*3.1);
    return f._id;
  },{x,z});
  console.log('Streaming',id,type);
  await wait(id=>probe.live() && __atc.interiors.models.get(id)?.plan.entrance &&
    __atc.world.terrain.ready(__atc.player.pos.x,__atc.player.pos.z),id);
  await page.evaluate(id=>{
    probe.id=id;
    probe.door(-2.2);
  },id);
  await wait(()=>probe.live() && probe.ready());
  if (type==='panel') {
    await page.evaluate(()=>{
      const h=probe.model().house;
      probe.door(-1.22);
      if (!h.use(__atc.player,'use')) throw Error('Panel entrance not found');
    });
    await wait(()=>probe.model().house.floor.doors.some(d=>d.entry && probe.model().house.opening(d)>.92));
  } else {
    await page.evaluate(()=>probe.door(-1.32));
    await enterFront(page,id);
  }
  const visit=await page.evaluate(()=>{
    const {samples,premature}=probe.loading;
    probe.loading=null;
    const before=probe.state(),walk=probe.walk(true);
    probe.watchDoor();
    return {samples,premature,before,walk,after:probe.state()};
  });
  run.entries.push({id,type,...visit});
  console.log('Entered',id,visit.walk,visit.after.props,visit.after.occupants);
  log();
  if (!visit.walk.inside) await shot(type+'-blocked');
  assert.ok(visit.walk.inside && visit.walk.depth>.62,'Could not cross threshold of '+id);
  assert.equal(visit.premature,0,'Shell opened before the floor was installed');
  assert.ok(type==='panel' ? visit.after.panel : visit.after.style===type);
  await shot(type+'-'+id+'-entry');
  return id;
}
async function inspect(variant,fi) {
  const ok=await page.evaluate(({variant,fi})=>probe.focus(variant,fi),{variant,fi});
  if (!ok) return;
  await wait(fi=>probe.ready() && probe.floor()===fi,fi);
  await shot(variant+'-'+fi);
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:54987,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1184,height:720}});
  page.setDefaultTimeout(75000);
  const error=s=>{if (run.errors.length<10) {run.errors.push(s);console.error(s);log();}};
  page.on('pageerror',e=>error(e.stack?.slice(0,480)));
  page.on('console',m=>{if (/GPUValidation|WebGPU:|Invalid ShaderModule|WGSL reader|shader error/i.test(m.text())) error(m.text().slice(0,550));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:1776,z:-201,h:0}}));
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      configure.call(this,opts);
      if (this.canvas.id==='atc-webgpu') {
        window.actualGPU=opts.device;
        opts.device.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
      }
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-mode.free:enabled,.atc-welcome:enabled').first().waitFor();
  await page.evaluate(async()=>{(await import('/js/worldclock.js')).overrideTod(.59)});
  const free=page.locator('.atc-mode.free:enabled');
  if (await free.count()) {
    const dialog=await free.getAttribute('aria-haspopup')==='dialog';
    await free.click();
    if (dialog) {
      await page.locator('.atc-cities input').check();
      await page.getByRole('button',{name:'Pardubice',exact:true}).click();
    }
  } else {
    await page.locator('.atc-welcome:enabled').click();
    await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:180000});
  }
  console.log('Loading local game');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,210000);
  run.gpu=await page.evaluate(()=>{
    const d=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    if (!(d instanceof GPUDevice) || d!==window.actualGPU || __atc.graphicsApi!=='webgpu') throw Error('Inactive renderer');
    return {api:__atc.graphicsApi,device:d.constructor.name,vendor:d.adapterInfo.vendor,architecture:d.adapterInfo.architecture};
  });
  console.log('GPU',run.gpu); log();
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film'));
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {camera,player,world,interiors:sim}=__atc;
    const p=window.probe={frame:0};
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      if (p.loading) {
        const {id,f,samples}=p.loading,m=sim.models.get(id);
        const phase=!m ? 'street' : m.interiorBuilt ? 'fitted' : 'shell';
        const open=sim.isActive(f);
        if (phase!=='fitted' && open) p.loading.premature++;
        if (phase!==samples.at(-1)?.phase) samples.push({frame:p.frame,phase,open});
      }
      const visible=player.mesh.visible;
      if (p.view) {
        player.mesh.visible=false;
        camera.position.set(...p.view.eye);
        camera.lookAt(...p.view.target);
        camera.fov=70;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
      }
      try {return render.call(this,frame);}
      finally { p.frame++;player.mesh.visible=visible; }
    };
    p.live=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===actualGPU &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected;
    p.model=()=>sim.models.get(p.id);
    p.floor=()=>p.model()?.house?.fi ?? sim.visit.rooms?.fi;
    p.ready=()=>{
      const m=p.model();
      return !!(m?.interiorBuilt && !m.roomsHidden && m.populated &&
        (m.house ? sim.visit.house===m.house && m.house.detail : sim.visit.rooms?.model===m));
    };
    p.place=(x,z,y=world.walkY(x,z))=>{
      p.view=null;
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y,vy:0,speed:0,grounded:true});
    };
    p.door=d=>{
      const e=p.model().plan.entrance;
      p.place(e.x-e.nx*d,e.z-e.nz*d);
    };
    p.watchDoor=()=>{
      const e=p.model().plan.entrance,{x,z}=player.pos;
      p.view={eye:[x,player.y+1.57,z],target:[x-e.nx*3,player.y+1.24,z-e.nz*3]};
    };
    p.walk=inward=>{
      if (!p.live()) throw Error('Missing GPU');
      const m=p.model(),e=m.plan.entrance;
      const yaw=Math.atan2(e.nx,e.nz)+(inward?0:Math.PI);
      const depth=()=>(e.x-player.pos.x)*e.nx+(e.z-player.pos.z)*e.nz;
      const input={keys:new Set(),moveX:0,moveZ:-.42};
      const start=depth(),path=[];
      for(let i=0;i<260;i++) {
        player.update(1/60,{input,world,camYaw:yaw});
        if (i%10===0) path.push(+depth().toFixed(2));
        if (inward ? depth()>1.36 : depth()<-1.62) break;
      }
      input.moveZ=0;
      for(let i=0;i<12;i++) player.update(1/60,{input,world,camYaw:yaw});
      return {start,depth:depth(),path,inside:sim.modelAt(player.pos.x,player.pos.z)===m};
    };
    p.climb=()=>{
      if (!p.live()) throw Error('Missing GPU');
      const {fr,core:{run,land},floors}=p.model().plan;
      const xyz=(u,v)=>[fr.cx+u*fr.ux+v*fr.vx,fr.cz+u*fr.uz+v*fr.vz];
      const v=(land.v0+land.v1)/2,z=(run.v0+run.v1)/2,a=run.u0+.544,b=run.u1-.544;
      const input={keys:new Set(),moveX:0,moveZ:0};
      const path=[];
      p.place(...xyz((a+b)/2,v),floors[0].y);
      for (const [u,w] of [[a,v],[a,z],[b,z],[b,v]]) {
        const [tx,tz]=xyz(u,w);
        for (let i=0;i<430;i++) {
          const dx=player.pos.x-tx,dz=player.pos.z-tz,dist=Math.hypot(dx,dz);
          if (dist<.012) break;
          input.moveZ=-Math.min(.5,dist*1.9);
          player.update(1/60,{input,world,camYaw:Math.atan2(dx,dz)});
        }
        path.push({u,w,y:player.y,error:Math.hypot(player.pos.x-tx,player.pos.z-tz)});
        if (path.at(-1).error>.06) break;
      }
      return {path,start:floors[0].y,target:floors[1].y,actual:player.y};
    };
    p.state=()=>{
      const m=p.model(),r=sim.visit.rooms,fi=p.floor();
      const mesh=m.house?.home.meshes ?? r?.batch.meshes ?? {};
      const occupants=sim.occupants.filter(o=>o.model===m && o.fi===fi);
      const list=m.pieces.filter(b=>b.propType);
      const e=m.plan.entrance,level=m.plan.floors[fi];
      return {api:__atc.graphicsApi,fi,id:p.id,style:m.plan.use,frame:p.frame,
        floorY:level.y,playerY:player.y,
        approach:fi===0?[.8,1.4,2,2.6,3.2,3.8,4.4,5,5.6,6.2].map(d=>{
          const x=e.x-e.nx*d,z=e.z-e.nz*d;
          return [d,world.terrain.heightAt(x,z)-level.y,m.supportY(x,z,level.y+.1)-level.y];
        }):null,
        fixtures:m.house?null:sim.visit.lights.map(l=>[l.position.toArray(),l.userData.room]),
        panel:!!m.house,props:list.length,built:m.interiorBuilt,hidden:m.roomsHidden,view:p.view,
        rooms:m.plan.floors[fi].rooms.map(r=>r.kind),occupants:occupants.length,
        people:occupants.map(o=>[o.roomId,o.x,o.z,o.walkT,o.activity]),
        materials:Object.fromEntries(Object.entries(mesh).filter(([,v])=>v.visible)
          .map(([k,v])=>[k,[v.count,!!v.material.map,v.material.userData.roomFinish?.code]])),
        lights:sim.visit.lights.map(l=>l.intensity)};
    };
    p.signature=()=>p.model().pieces.filter(b=>b.propType).map(b=>[b.propType,b.x,b.y,b.z,b.hx,b.hy,b.hz,b.yaw,b.col]);
    p.focus=(type,fi)=>{
      if(!p.live()) throw Error('Missing GPU');
      const m=p.model(),y=m.plan.floors[fi].y;
      for (const b of m.pieces) {
        if (b.propType!==type || b.bot<y-.01 || b.bot>=y+1.9) continue;
        const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
        for (const distance of [2.77,2.38,1.94,1.69,1.42]) for (const dx of [.61,-.58,0]) {
          const x=b.x+s*distance+c*dx,z=b.z+c*distance-s*dx;
          if (Math.abs(m.supportY(x,z,y+.54)-y)>.02 || m.pushOut({x,z},.37,y+.14,y+1.79) || sim.modelAt(x,z)!==m) continue;
          let blocked=false;
          for(let i=1;i<17;i++) if (m.occupied(x+(b.x-x)*i/17,y+1.24,z+(b.z-z)*i/17)) blocked=true;
          if (blocked) continue;
          p.place(x,z,y);
          p.view={eye:[x,y+1.57,z],target:[b.x,y+(type==='mailbox'?1.16:.92),b.z]};
          return true;
        }
      }
      return false;
    };
  });
  await wait(()=>probe.live() && probe.frame>5);
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  const first=await entry(1778,-201.1,'flats');
  const signature=await page.evaluate(()=>probe.signature());
  assert.ok(signature.length);
  const exit=await page.evaluate(()=>probe.walk(false));
  assert.ok(!exit.inside && exit.depth<-.65);
  run.exit=exit;
  await inspect('mailbox',0);
  run.stairs=await page.evaluate(()=>probe.climb());
  log();
  console.log('Staircase',run.stairs);
  await inspect('sofa',1);
  await inspect('counter',1);
  await inspect('bed',1);
  await entry(1768.2,-397.1,'flats');
  run.slope=await page.evaluate(async()=>{
    const {Raycaster,Vector3}=await import('/libs/three.module.js');
    const {scene,interiors:sim}=__atc;
    const m=probe.model(),e=m.plan.entrance,ground=sim.visit.rooms.ground;
    const ray=new Raycaster(new Vector3(e.x-e.nx*3.1,ground.y+.65,e.z-e.nz*3.1),new Vector3(0,-1,0),0,.8);
    const objects=[];
    scene.traverseVisible(o=>{
      if (o.isMesh && !o.isSkinnedMesh && (!o.isInstancedMesh || o.name.startsWith('rooms:'))) objects.push(o);
    });
    const hits=ray.intersectObjects(objects,false).slice(0,12).map(h=>{
      const o=h.object,mat=o.material;
      return {y:h.point.y-ground.y,mesh:o.name,material:mat.name,flags:Object.keys(mat.userData??{}),
        attrs:Object.keys(o.geometry.attributes)};
    });
    return {runs:ground.rows.length,hits};
  });
  await inspect('wardrobe',1);
  await entry(1336.4,-483.9,'office');
  await inspect('desk',0);
  await entry(1283.2,-3684.4,'house');
  await inspect('sofa',0);
  run.houseStairs=[];
  for (const [x,z] of [[1306.7,-3591.3],[1082,-3768.8]]) {
    const id=await entry(x,z,'house');
    const stairs=await page.evaluate(()=>probe.climb());
    run.houseStairs.push({id,...stairs});
    console.log('House staircase',id,stairs);
    log();
  }
  await entry(292.1,-2047.5,'panel');
  const flat=await page.evaluate(()=>{
    const m=probe.model(),p=m.plan,fi=1;
    const {door,depth}=p.floors[fi].units.find(q=>q.windows?.length && q.span>4);
    const move=d=>[p.fr.cx+door.u*p.fr.ux+(door.v+door.side*d)*p.fr.vx,
      p.fr.cz+door.u*p.fr.uz+(door.v+door.side*d)*p.fr.vz];
    const [x,z]=move(.89),[a,b]=move(depth);
    const y=p.floors[fi].y;
    probe.place(x,z,y);
    probe.view={eye:[x,y+1.52,z],target:[a,y+1,b]};
    return door.id;
  });
  await wait(id=>probe.model().house.flat?.door?.id===id && probe.ready(),flat);
  await shot('panel-flat');
  const repeat=await entry(1778,-201.1,'flats');
  assert.equal(first,repeat);
  assert.deepEqual(signature,await page.evaluate(()=>probe.signature()));
  run.repeated=true;
  for (const s of [run.stairs,...run.houseStairs])
    assert.ok(s.path.length===4 && s.path.every(p=>p.error<.06) &&
      Math.abs(s.target-s.actual)<.04,JSON.stringify(s));
  const hill=run.entries[1].after;
  assert.ok(Math.abs(hill.floorY-hill.playerY)<.04,'Slope protrudes above the installed floor');
  for (const e of run.entries) if (e.type!=='panel') {
    assert.ok(e.before.props>0 && e.before.materials.plaster?.[2]===2);
    const indoor=run.shots.find(s=>s.info.id===e.id && s.name.endsWith('-entry'));
    assert.ok(indoor.info.lights.some(l=>l>0));
  }
  assert.deepEqual(run.errors,[]);
  run.complete=true;
} catch(e) {
  run.failure=String(e);
  if (page && !page.isClosed()) run.last=await page.evaluate(()=>({
    api:window.__atc?.graphicsApi,mode:window.__atc?.game?.mode,canvas:!!window.actualGPU,
    at:window.__atc?.player?.pos,id:window.probe?.id,model:window.probe?.model?.()?.plan?.id,
    phase:window.__atc?.career?.welcome?.()?.phase,ui:document.body.innerText.slice(0,200),
  })).catch(()=>null);
  console.error(run.last);
  throw e;
} finally {
  log();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
