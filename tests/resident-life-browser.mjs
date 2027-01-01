// One local guest and one WebGPU canvas. Move between addresses and rooms
// for inspection, cross the front door and apartment threshold on foot.
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
const out=process.argv[2];
if (!process.env.ATC_HEAVY_SLOT || !out) throw Error('Run via atc-heavy with an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
let server,browser,page;
mkdirSync(out,{recursive:true});
const run={entries:[],shots:[],errors:[]};
const log=()=>writeFileSync(join(out,'run.json'),JSON.stringify(run,null,2));
const wait=(fn,arg,timeout=50000)=>page.waitForFunction(fn,arg,{timeout});
async function shot(name) {
  const frame=await page.evaluate(()=>probe.frame);
  await wait(n=>probe.live() && probe.frame>=n+3,frame);
  const state=await page.evaluate(()=>probe.state());
  await page.screenshot({path:join(out,name+'.jpg'),quality:92,timeout:22000,
    style:['invitation','guest','welcome'].includes(name)?'':'#action-hint {visibility:hidden}'});
  console.log(name,JSON.stringify(state));
  run.shots.push({name,...state});
  log();
}
async function approach(x,z,hour) {
  const id=await page.evaluate(async({x,z,hour})=>{
    if (!probe.live()) throw Error('Missing GPU');
    const {interiors:sim,world}=__atc;
    probe.view=probe.person=null;
    delete __atc.player.home;
    probe.clock.overrideTod(hour/24);
    await world.city.ensureTiles(x,z);
    const f=world.city.buildings.find(o=>o.o[0][0]===x && o.o[0][1]===z);
    const d=sim._doors(f)[0];
    probe.place(d.x+d.nx*1.48,d.z+d.nz*1.48);
    return probe.id=f._id;
  },{x,z,hour});
  console.log('Approach',id);
  await wait(()=>probe.live() && probe.ready());
  const before=await page.evaluate(()=>{
    const {visit}=__atc.interiors;
    const m=probe.model();
    probe.door(-1.32);
    return {id:probe.id,use:m.plan.use,door:!!m.frontDoor,
      desks:m.pieces.filter(b=>b.household && ['desk','chair','table'].includes(b.propType)).length,
      activity:probe.people().map(o=>[o.fi,o.flat,o.seat?.activity,o.seat?.b.office?.role]),
      invitation:!!visit.house?.invitation};
  });
  run.entries.push(before);
  console.log('Before entrance',before);
  log();
  if (before.door) {
    await wait(()=>__atc.interiors.visit.nearFront(__atc.player));
    await page.keyboard.press('f');
    await wait(()=>probe.model().frontDoor.travel>.95,null,10000);
    before.threshold=await page.evaluate(()=>{
      const m=probe.model(),e=m.plan.entrance;
      const close=o=>o.fi===0 && Math.hypot(o.x-e.x,o.z-e.z)<7;
      return {present:probe.people().length,
        near:probe.people().filter(close).length,expectedNear:m.residentSeats?.filter(close).length};
    });
    console.log('At open door',before.threshold);
    log();
  }
  if (before.use==='office' || before.use==='house') {
    before.crossed=await page.evaluate(()=>probe.walk(probe.model().plan.entrance,1.19));
    assert.ok(before.crossed>.68);
    log();
  }
  await wait(()=>!probe.model()._pop);
}

async function view(activity,office=false,owner=false) {
  const ok=await page.evaluate(({activity,office,owner})=>{
    if (!probe.focus(activity,office)) return false;
    if (owner) {
      const {model,fi,flat}=probe.person;
      __atc.player.home={buildingId:model.plan.id,fi,flat};
    }
    return true;
  },{activity,office,owner});
  if (!ok) {
    console.log('No view',activity,await page.evaluate(()=>probe.candidates));
    return false;
  }
  await wait(()=>__atc.interiors.visit.rooms?.fi===probe.person.fi);
  return true;
}

try {
  server=await createServer({server:{host:'127.0.0.1',port:54836,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1184,height:720}});
  page.setDefaultTimeout(75000);
  const error=s=>{if(run.errors.length<10){run.errors.push(s);console.error(s);log();}};
  page.on('pageerror',e=>error(e.stack?.slice(0,480)));
  page.on('console',m=>{
    if (/GPUValidation|WebGPU:|Invalid ShaderModule|WGSL reader|shader error/i.test(m.text())) error(m.text().slice(0,550));
    if (/No WebGPU adapter|WebGPU: NotSupportedError/i.test(m.text())) page.close().catch(()=>{});
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if (u===url+'gpu-check') return r.fulfill({contentType:'text/html',body:'<!doctype html>'});
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  // Check on the same local origin before boot. Recheck the device actually
  // bound to the game canvas before inspecting any gameplay.
  await page.goto(url+'gpu-check');
  run.available=await page.evaluate(async()=>!!await navigator.gpu?.requestAdapter({powerPreference:'high-performance'}));
  if (!run.available) throw Error('WebGPU unavailable before game startup');
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:true,chatVoice:true}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Návštěva',realistic:true},pos:{x:1776,z:-201,h:0}}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:85000});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,210000);
  run.gpu=await page.evaluate(async()=>{
    const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    if (!(device instanceof GPUDevice) || __atc.graphicsApi!=='webgpu' || __atc.net) throw Error('Expected offline WebGPU');
    device.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {traceModels}=await import('/js/interior-ray.js');
    const {roomAt}=await import('/js/resident-life.js');
    const {planToWorld}=await import('/js/interiors.js');
    const {camera,player,world,interiors:sim,crimeLaw,wanted,police}=__atc;
    if (!crimeLaw || !police) throw Error('Realistic profile required');
    const p=window.probe={frame:0,clock:await import('/js/worldclock.js')};
    p.clock.overrideSky(.56);
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      const visible=player.mesh.visible;
      const arms=p.view && sim.scene.children.find(c=>c.name==='First person arms');
      const armVisible=arms?.visible;
      if(p.view) {
        player.mesh.visible=false;
        if (arms) arms.visible=false;
        camera.position.set(...p.view.eye);
        camera.lookAt(...p.view.target);
        camera.fov=61;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
      }
      try {return render.call(this,frame);}
      finally { p.frame++;player.mesh.visible=visible;if (arms) arms.visible=armVisible; }
    };
    p.live=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===device &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected;
    p.model=()=>sim.models.get(p.id);
    p.people=()=>sim.occupants.filter(o=>o.model===p.model());
    p.ready=()=>{
      const m=p.model();
      return !!(m?.interiorBuilt && !m.roomsHidden && m.populated &&
        (m.house?sim.visit.house===m.house:sim.visit.rooms?.model===m));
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
    p.corridor=()=>{
      const o=p.person,m=o.model,view=p.view;
      for (let d=1.5;d<12;d+=.3) for (let i=0;i<32;i++) {
        const x=o.x+d*Math.cos(i*Math.PI/16),z=o.z+d*Math.sin(i*Math.PI/16);
        const room=roomAt(m.plan,o.fi,{x,z});
        if (room?.kind!=='corridor' && !room?.reception) continue;
        if (sim.modelAt(x,z)!==m || Math.abs(m.supportY(x,z,o.y+.1)-o.y)>.04 ||
            m.pushOut({x,z},.39,o.y+.12,o.y+1.71)) continue;
        p.place(x,z,o.y);
        p.view=view;
        return true;
      }
      return false;
    };
    p.walk=(e,d)=>{
      const input={keys:new Set(),moveX:0,moveZ:-.42};
      const depth=()=>(e.x-player.pos.x)*e.nx+(e.z-player.pos.z)*e.nz;
      const camYaw=Math.atan2(e.nx,e.nz)+(d<0?Math.PI:0);
      for(let i=0;i<230 && (d>0?depth()<d:depth()>d);i++) player.update(1/60,{input,world,camYaw});
      input.moveZ=0;
      for(let i=0;i<12;i++) player.update(1/60,{input,world,camYaw});
      return depth();
    };
    p.panel=()=>{
      const h=sim.visit.house,fr=h.p.fr;
      const unit=h.p.floors[1].units.find(a=>(a.door.num+h.p.block.seed)%4!==3 && a.span>5);
      const d=unit.door;
      const q=planToWorld(fr,d.u,d.v,{});
      const e=p.flat={...q,nx:-d.side*fr.vx,nz:-d.side*fr.vz,unit};
      p.place(e.x+.9*e.nx,e.z+.9*e.nz,h.p.floors[1].y);
      p.view={eye:[player.pos.x,player.y+1.54,player.pos.z],target:[e.x-e.nx*3,player.y+1.15,e.z-e.nz*3]};
    };
    p.focus=(activity,office)=>{
      const m=p.model();
      const counts=p.candidates=[0,0,0,0,0];
      for(const o of p.people()) {
        const s=o.seat;
        if (s?.activity!==activity || office && s.room.reception) continue;
        counts[0]++;
        const y=o.y;
        for(const d of [1.95,1.64,1.45,1.32,1.16,1.02,.92,2.46]) for(const turn of
            [.91,-.91,1.24,-1.24,.54,-.54,0,1.39,-1.39,1.56,-1.56,1.75,-1.75,2,-2,2.3,-2.3,2.6,-2.6,2.9,-2.9]) {
          if (d>1.5 && Math.abs(turn)>1.4 && (office || activity!=='work')) continue;
          const a=s.heading+turn,dx=-Math.sin(a)*d,dz=-Math.cos(a)*d;
          const x=o.x+dx,z=o.z+dz;
          if (roomAt(m.plan,o.fi,{x,z})!==s.room) continue;
          counts[1]++;
          if (sim.modelAt(x,z)!==m || Math.abs(m.supportY(x,z,y+.11)-y)>.045) continue;
          counts[2]++;
          if (m.pushOut({x,z},.35,y+.16,y+1.71)) continue;
          counts[3]++;
          const target=s.activity==='bath' ? .75 : s.height+.46;
          if (traceModels([m],{x,z,y:y+1.44},{x:-dx,y:target-1.23,z:-dz},.95)) continue;
          counts[4]++;
          p.place(x,z,y);
          p.person=o;
          p.view={eye:[x,y+1.44,z],target:[o.x,y+target,o.z]};
          return true;
        }
      }
      return false;
    };
    p.state=()=>{
      const o=p.person,w=sim.residentWatch;
      return {id:p.id,fi:o?.fi,flat:o?.flat,api:__atc.graphicsApi,at:[player.pos.x,player.y,player.pos.z],
        access:w?.access,stage:w?.stage,seen:w?.seen,caller:w?.actor===o,action:o?.activity,
        pose:o?.cit.state?.kind,head:o?.cit.parts.head.rotation.y,task:o?.seat?.activity,
        count:p.people().length,calls:crimeLaw.calls.map(c=>c.kind),stars:wanted.stars(),crime:wanted.lastCrime(),
        patrols:police.units.length,toasts:document.getElementById('toasts')?.innerText};
    };
    return {api:__atc.graphicsApi,device:device.constructor.name,vendor:device.adapterInfo.vendor,architecture:device.adapterInfo.architecture};
  });
  console.log('Active GPU',run.gpu); log();
  await wait(()=>probe.live() && probe.frame>5);
  await approach(1336.4,-483.9,11);
  assert.ok(await view('work',true));
  assert.ok(await page.evaluate(()=>probe.corridor()));
  await wait(()=>!probe.state().access && probe.person.focusK<.015);
  await shot('office');
  assert.ok(await view('work',true));
  await wait(()=>probe.state().stage===1,null,13000);
  await shot('office-alert');
  assert.ok(await page.evaluate(()=>probe.corridor()));
  await wait(()=>!probe.person.attention && probe.person.focusK<.015);
  assert.equal((await page.evaluate(()=>probe.state())).calls.length,0);
  await shot('office-resumed');

  await approach(292.1,-2047.5,19);
  await page.evaluate(()=>probe.panel());
  await wait(()=>probe.people().some(o=>o.unit===probe.flat.unit));
  await page.evaluate(()=>{probe.person=probe.people().find(o=>o.unit===probe.flat.unit);});
  await page.keyboard.press('k');
  await wait(()=>probe.model().house.invitation && probe.model().house.opening(probe.flat.unit.door)>.92,null,26000);
  await shot('welcome');
  const depth=await page.evaluate(()=>probe.walk(probe.flat,1.18));
  assert.ok(depth>.52);
  await wait(()=>probe.state().access==='guest');
  await shot('invitation');
  await page.waitForTimeout(7400);
  await shot('guest');
  assert.equal(run.shots.at(-1).access,'guest');
  assert.equal(run.shots.at(-1).calls.length,0);
  assert.ok(await page.evaluate(()=>probe.walk(probe.flat,-1.02))<-.4);
  await wait(()=>!probe.model().house.invitation);
  assert.ok(await page.evaluate(()=>probe.model().house.read(probe.flat.unit.door).open));
  assert.ok(await page.evaluate(()=>probe.walk(probe.flat,.61))>.3);
  await wait(()=>probe.state().access==='intrusion' && probe.state().stage===1,null,10000);
  await shot('same-door');
  assert.ok(await page.evaluate(()=>probe.walk(probe.flat,-1.02))<-.4);
  await wait(()=>!probe.person.attention && !probe.state().access);
  assert.equal((await page.evaluate(()=>probe.state())).calls.length,0);
  const missing=new Set(['television','bath','reading','lounge','work']);
  for (const address of [[1778,-201.1,19],[1306.7,-3591.3,10],[1768.2,-397.1,10],[1082,-3768.8,11]]) {
    if (!missing.size) break;
    await approach(...address);
    for (const activity of missing) {
      if (await view(activity,false,true)) {
        await wait(()=>probe.state().access==='home' && !probe.person.attention && probe.person.focusK<.015);
        await shot('home-'+activity);
        if (activity==='television') {
          await page.evaluate(()=>{
            const o=probe.person,t=o.seat.target;
            const a=o.heading,c=Math.cos(a),s=Math.sin(a);
            probe.view={eye:[o.x+.85*c+.18*s,o.y+1.56,o.z-.85*s+.18*c],
              target:[t.x,t.top+.41,t.z]};
          });
          await shot('tv-screen');
        }
        missing.delete(activity);
        await page.evaluate(()=>probe.door(-1.3));
        await wait(()=>!probe.person.attention && !probe.state().access);
      }
    }
  }
  assert.deepEqual([...missing],[]);
  for (const [x,z] of [[1283.2,-3684.4],[1306.7,-3591.3],[1082,-3768.8]]) {
    await approach(x,z,19);
    if (await view('television') || await view('reading') || await view('lounge') ||
        await view('bath') || await view('work')) break;
  }
  assert.ok(await page.evaluate(()=>!!probe.person));
  await shot('house');
  await wait(()=>probe.state().stage===1,null,13000);
  await shot('house-alert');
  await wait(()=>probe.state().stage===2,null,7500);
  await shot('warning');
  await wait(()=>probe.state().calls.includes('vniknuti'),null,18000);
  await wait(()=>__atc.interiors.residentWatch.actor?.phoneK===1,null,6500);
  await shot('call');
  assert.equal(run.shots.at(-1).calls.length,1);
  await page.evaluate(()=>{const v=probe.view;probe.door(1.13);probe.view=v;});
  await wait(()=>__atc.interiors.visit.nearFront(__atc.player));
  if (await page.evaluate(()=>!probe.model().frontDoor.open)) await page.keyboard.press('f');
  await wait(()=>probe.model().frontDoor.travel>.95);
  run.exitDepth=await page.evaluate(()=>probe.walk(probe.model().plan.entrance,-1.25));
  assert.ok(run.exitDepth<-.6);
  await wait(()=>!probe.person.attention && probe.person.focusK<.015);
  await shot('house-resumed');
  assert.equal(run.shots.at(-1).action,run.shots.at(-1).task);
  await wait(()=>probe.state().stars>=1 && probe.state().patrols>0,null,27000);
  await page.evaluate(()=>{probe.view=null;});
  await shot('police');
  assert.equal(run.shots.at(-1).crime,'neoprávněné vniknutí');
  assert.deepEqual(run.errors,[]);
  run.complete=true;
} catch(e) {
  run.failure=String(e);
  if (page && !page.isClosed()) run.last=await page.evaluate(()=>({
    api:window.__atc?.graphicsApi,mode:window.__atc?.game?.mode,ui:document.body.innerText.slice(0,300),
    active:window.probe?.live?.()?probe.state():null,
  })).catch(()=>null);
  console.error(run.last);
  throw e;
} finally {
  log();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
