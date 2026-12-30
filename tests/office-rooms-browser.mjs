// One offline guest. Supply an evidence directory and PLAYWRIGHT_MODULE.
import assert from 'node:assert/strict';
import { enterFront } from './open-front.mjs';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';

const out=process.argv[2];
if (!out || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with an output directory');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
mkdirSync(out,{recursive:true});
const run={visits:[],shots:[],errors:[]};
let server,browser,page;
const save=()=>writeFileSync(join(out,'office-webgpu.json'),JSON.stringify(run,null,2));
const wait=(fn,arg,timeout=45000)=>page.waitForFunction(fn,arg,{timeout});
const frames=n=>page.evaluate(n=>new Promise(resolve=>{
  function step() { if (--n<=0) resolve(); else requestAnimationFrame(step); }
  requestAnimationFrame(step);
}),n);

async function shot(name) {
  await frames(6);
  const state=await page.evaluate(()=>{
    const {player,camera,interiors,cam,graphicsApi}=__atc;
    const r=interiors.visit.rooms;
    const dev=checkGPU();
    const counts=Object.entries(r.batch.meshes).filter(([,m])=>m.visible).map(([k,m])=>[k,m.count]);
    return {api:graphicsApi,device:dev.adapterInfo.vendor,id:r.model.f._id,fi:r.fi,
      inside:interiors.modelAt(player.pos.x,player.pos.z)===r.model,firstPerson:cam().armFoot,
      pose:[player.pos.x,player.y,player.pos.z],eye:camera.position.toArray(),
      lamps:interiors.visit.lights.map(l=>l.intensity),meshes:Object.fromEntries(counts),
      occupants:interiors.occupants.filter(o=>o.model===r.model && o.fi===r.fi && o.mesh.visible).length};
  });
  assert.ok(state.inside && state.firstPerson && state.meshes.enamel && state.meshes.fabric);
  await page.screenshot({path:join(out,name+'.jpg'),quality:92});
  run.shots.push({name,...state});
  console.log(name,state.id,state.fi,state.occupants);
  save();
}

async function enter(id,x,z,repeat=false) {
  await page.evaluate(async ({id,x,z})=>{
    checkGPU();
    const {world,player}=__atc;
    await world.city.ensureTiles(x,z);
    world.terrain.ensure?.(x,z);
    Object.assign(player.pos,{x,z});
    player.speed=player.vy=0;
    player.y=world.walkY(x,z);
    window.officeId=id;
  },{id,x,z});
  await wait(()=>__atc.interiors.models.get(officeId)?.interiorBuilt &&
    __atc.world.terrain.ready(__atc.player.pos.x,__atc.player.pos.z));
  const door=await page.evaluate(()=>{
    const {interiors,world,player}=__atc;
    const p=interiors.models.get(officeId).plan,e=p.entrance;
    window.face=(yaw,pitch=.32)=>{
      const {input,player,cam}=__atc;
      const delta=cam().camYaw-yaw;
      const k=input.locked?.0026:.004;
      input.dragX=Math.atan2(Math.sin(delta),Math.cos(delta))/k;
      input.dragY=(pitch-cam().camPitch)/k;
      player.heading=yaw;
    };
    Object.assign(player.pos,{x:e.x+e.nx*1.52,z:e.z+e.nz*1.52});
    player.y=world.walkY(player.pos.x,player.pos.z);
    player.speed=player.vy=0;
    face(Math.atan2(e.nx,e.nz));
    return {e,use:p.use,area:p.area,floors:p.storeys,at:[player.pos.x,player.y,player.pos.z]};
  });
  console.log('door',id,door);
  assert.equal(door.use,'office');
  await frames(7);
  const start=await page.evaluate(()=>{
    const {interiors,player}=__atc;
    const e=interiors.models.get(officeId).plan.entrance;
    face(Math.atan2(e.nx,e.nz));
    return (player.pos.x-e.x)*e.nx+(player.pos.z-e.z)*e.nz;
  });
  assert.ok(start>.25);
  await enterFront(page,id);
  await page.keyboard.down('w');
  try {
    await wait(()=>{
      const {interiors,player}=__atc, r=interiors.visit.rooms;
      if(r?.model.f._id!==officeId || !r.style.office) return false;
      const e=r.model.plan.entrance;
      return (player.pos.x-e.x)*e.nx+(player.pos.z-e.z)*e.nz< -1.02;
    },null,16000);
  } finally { await page.keyboard.up('w'); }
  await frames(6);
  const data=await page.evaluate(()=>{
    const {interiors,player}=__atc, m=interiors.models.get(officeId),e=m.plan.entrance;
    const pieces=m.pieces.filter(b=>b.office);
    const roles={};
    for (const b of pieces) (roles[b.office.role]??=new Set()).add(b.propType);
    const hash=JSON.stringify(pieces.map(b=>[b.propType,b.x,b.y,b.z,b.yaw,b.col,b.office]))
      .split('').reduce((h,ch)=>Math.imul(h^ch.charCodeAt(0),16777619)>>>0,2166136261);
    return {hash,pieces:pieces.length,roles:Object.fromEntries(Object.entries(roles).map(([r,set])=>[r,[...set]])),
      depth:(e.x-player.pos.x)*e.nx+(e.z-player.pos.z)*e.nz};
  });
  if (repeat) assert.equal(data.hash,run.visits.find(v=>v.id===id).hash);
  run.visits.push({id,...door,start,...data});
  save();
  await shot(id+(repeat?'-return':'-entrance'));
}

// Inspect a work group from a walkable point. This moves the guest between
// rooms for inspection only. Door crossings above use the game's W control.
async function inspect(role,type,fi=0) {
  const view=await page.evaluate(({type,role,fi})=>{
    const {interiors,player}=__atc;
    const m=interiors.models.get(officeId), p=m.plan,y=p.floors[fi]?.y;
    const list=m.pieces.filter(b=>b.office?.fi===fi && b.office.role===role && b.propType===type);
    for(const b of list) {
      const room=p.floors[fi].rooms.find(r=>{
        const {fr}=p, a=b.x-fr.cx,d=b.z-fr.cz;
        const u=a*fr.ux+d*fr.uz,v=a*fr.vx+d*fr.vz;
        return r.kind==='office' && u>r.u0 && u<r.u1 && v>r.v0 && v<r.v1;
      });
      if(!room) continue;
      for(const dist of [2.67,2.25,1.94,1.62,1.36]) for(const turn of [.54,-.54,.9,-.9,0,1.4,-1.4]) {
        const yaw=b.yaw+turn+(type==='reception'?Math.PI:0);
        const x=b.x+dist*Math.sin(yaw),z=b.z+dist*Math.cos(yaw);
        const {fr}=p,u=(x-fr.cx)*fr.ux+(z-fr.cz)*fr.uz,v=(x-fr.cx)*fr.vx+(z-fr.cz)*fr.vz;
        if (u<room.u0+.47 || u>room.u1-.47 || v<room.v0+.47 || v>room.v1-.47 ||
            !p._foot(x,z,.58) || m.pushOut({x,z},.44,y+.4,y+1.78) ||
            Math.abs(m.supportY(x,z,y+.11)-y)>.02) continue;
        Object.assign(player.pos,{x,z});
        player.y=y;
        player.speed=player.vy=0;
        face(yaw,.16+Math.atan(.46/dist));
        return true;
      }
    }
    return false;
  },{type,role,fi});
  assert.ok(view,'No walkable viewpoint for '+role+' on floor '+fi);
  await wait(fi=>__atc.interiors.visit.rooms?.fi===fi,fi);
  await shot(run.visits.at(-1).id+'-'+role+'-'+fi);
}

try {
  server=await createServer({server:{host:'127.0.0.1',port:54965,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>{run.errors.push(e.message);console.error(e.message.slice(0,350));});
  page.on('console',m=>{
    if (/GPUValidation|Invalid ShaderModule|^WebGPU:|Chyba při načítání/.test(m.text())) {
      run.errors.push(m.text().slice(0,320));
      console.error(run.errors.at(-1));
    }
  });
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
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',graphicsApi:'webgpu',resScale:1,
      season:'summer',weather:'clear',mouseLook:false,volume:0,chatter:false,chatVoice:false,v:2}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:1355,z:-480,h:0}}));
    window.checkGPU=()=>{
      const el=document.querySelector('#atc-webgpu');
      const device=el?.getContext('webgpu')?.getConfiguration()?.device;
      if (window.__atc?.graphicsApi!=='webgpu' || !el?.clientWidth || !el.height || !(device instanceof GPUDevice))
        throw Error('Inactive WebGPU device');
      return device;
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-mode.free:enabled').waitFor();
  await page.evaluate(async()=>{(await import('/js/worldclock.js')).overrideTod(.59)});
  const free=page.locator('.atc-mode.free:enabled');
  const picker=await free.getAttribute('aria-haspopup')==='dialog';
  await free.click();
  if(picker) {
    await page.locator('.atc-cities input').check();
    await page.getByRole('button',{name:'Pardubice',exact:true}).click();
  }
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,210000);
  run.gpu=await page.evaluate(()=>{
    const d=checkGPU();
    return {api:__atc.graphicsApi,device:d.constructor.name,vendor:d.adapterInfo.vendor,architecture:d.adapterInfo.architecture};
  });
  console.log('Active',run.gpu);
  save();
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await wait(()=>!!checkGPU() && __atc.game.mode==='play' && !document.querySelector('.welcome-film') && __atc.footCombat);
  await enter(141558644,1354,-479);
  await inspect('reception','reception');
  await inspect('open','desk');
  await inspect('office','desk',1);
  await enter(141558189,1787,-205);
  await inspect('meeting','table');
  await inspect('kitchen','counter',1);
  await enter(164629180,182,156);
  await inspect('open','desk');
  await inspect('archive','shelf',1);
  await enter(141558644,1354,-479,true);
  assert.deepEqual(run.errors,[]);
  run.complete=true;
} catch(error) {
  run.failure=String(error);
  run.last=await page?.evaluate(()=>{
    checkGPU();
    const {interiors,cam,player}=__atc;
    return {cam:cam(),at:[player.pos.x,player.y,player.pos.z],id:interiors.visit.rooms?.model.f._id,
      live:[...interiors.models.values()].filter(m=>m.plan.use==='office').map(m=>[m.f._id,m.interiorBuilt])};
  }).catch(()=>null);
  console.error(run.last);
  throw error;
} finally {
  save();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
