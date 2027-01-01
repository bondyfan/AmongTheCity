// One local, offline WebGPU guest. Run under atc-heavy with PLAYWRIGHT_MODULE.
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {FINISH} from '../server-city/races/course.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
const errors=[];
const wait=(fn,arg,timeout=65000)=>page.waitForFunction(fn,arg,{timeout});
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1024,height:640}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{
    if (/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text())) errors.push(m.text().slice(0,320));
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const r=route.request(),u=r.url();
    if (!u.startsWith(url) || r.method()!=='GET') return route.abort();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return route.fulfill({json:{top:[],best:null}});
    if (/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({x,z})=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Dubina',realistic:true,initial:false},pos:{x,z,h:.74}}));
  },FINISH);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:60000});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,180000);
  const api=await page.evaluate(async()=>{
    window.activeGPU=()=>{
      const d=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(d instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
      return d;
    };
    const device=activeGPU();
    device.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.49);
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor,device.adapterInfo.architecture];
  });
  console.log('Active',api);
  await wait(()=>__atc.world.stores?.list.some(r=>r.key===639805038 && r.full?.shop));
  const store=await page.evaluate(async()=>{
    activeGPU();
    const {trace,applySurface}=await import('/js/foot-trace.js');
    const {world,player,interiors:sim}=__atc, stores=world.stores;
    const rec=stores.list.find(r=>r.key===639805038);
    const y=rec.base+rec.site.floor+.03;
    const at=(b,t)=>({x:b.x+Math.sin(b.yaw)*t,z:b.z+Math.cos(b.yaw)*t});
    const inside=q=>stores.at(q.x,q.z)===rec;
    const clear=(b,t)=>!world.collide(at(b,t),.38,{interior:true,yLo:y+.49,yHi:y+1.72,aboveY:y+.3});
    const panes=rec.pieces.filter(b=>b.kind==='glass' && !b.leaf && !b.dead && b.hx>.52 &&
      b.y-b.hy<y+.3 && b.y+b.hy>y+1.8);
    const b=panes.find(b=>[-1,-.52,.52,1].every(t=>clear(b,t)) && inside(at(b,-1))!==inside(at(b,1)));
    if (!b) throw Error('No accessible storefront bay among '+panes.length);
    const walk=side=>{
      const from=at(b,side*.95),camYaw=b.yaw+(side>0?0:Math.PI);
      Object.assign(player.pos,from);
      Object.assign(player,{y:world.supportY(from.x,from.z,y+.45),speed:8.8,vy:0,grounded:true,heading:camYaw,
        _shiftWas:true,_sprintHeld:true,stamina:1,tired:0});
      const input={keys:new Set(['ShiftLeft']),moveX:0,moveZ:-1};
      player.update(.23,{world,input,camYaw});
      const depth=(player.pos.x-b.x)*Math.sin(b.yaw)+(player.pos.z-b.z)*Math.cos(b.yaw);
      return {fromInside:inside(from),toInside:inside(player.pos),depth:+depth.toFixed(3),speed:player.speed};
    };
    const both=()=>[walk(-1),walk(1)];
    const states=[both()],stages=[];
    for (const side of [-1,1,-1]) {
      const o={...at(b,.42*side),y:y+1.25};
      const h=trace(world,o,{x:-side*Math.sin(b.yaw),y:0,z:-side*Math.cos(b.yaw)},.8);
      if (h?.object?.box!==b) throw Error('Shot missed the tested pane');
      stages.push(applySurface(world,h,'bullet',30).stage);
      states.push(both());
    }
    const broken=b.dead;
    sim.windows.repair(rec.f._id,b.windowId,rec);
    states.push(both());
    player.speed=0;
    return {key:rec.key,bay:b.windowId,broken,repaired:!b.dead,states,stages};
  });
  console.log('Lidl',JSON.stringify(store));
  assert.deepEqual(store.stages,[1,2,3]);
  assert.ok(store.broken && store.repaired);
  for (const [i,pair] of store.states.entries()) {
    assert.notEqual(pair[0].fromInside,pair[1].fromInside);
    for (const sample of pair) {
      assert.ok(Math.abs(sample.speed-8.8)<.001);
      assert.equal(sample.fromInside!==sample.toInside,i===3);
    }
  }

  await page.evaluate(async()=>{
    activeGPU();
    const {world,player}=__atc;
    await world.city.ensureTiles(1354,-479);
    world.terrain.ensure?.(1354,-479);
    Object.assign(player.pos,{x:1354,z:-479});
    Object.assign(player,{y:world.walkY(1354,-479),speed:0,vy:0,grounded:true});
  });
  await wait(()=>__atc.interiors.models.get(141558644)?.interiorBuilt &&
    __atc.world.terrain.ready(1354,-479));
  const office=await page.evaluate(async()=>{
    activeGPU();
    const {interiors:sim,world,player}=__atc,m=sim.models.get(141558644),p=m.plan;
    const {findVault}=await import('/js/leap.js');
    const ctrl=sim.visit.casements;
    const y=p.floors[0].y;
    const at=(w,u,v)=>({x:w.x+w.c*u+w.s*v,z:w.z-w.s*u+w.c*v});
    const blocked=(w,u,v)=>m.pushOut(at(w,u,v),.18,w.leaf.y-.1,w.leaf.y+.1);
    const candidates=m.pieces.filter(b=>b.kind==='glass' && b.plain && b.bot>y+.22 && b.top<y+p.sH);
    const seen=new Set();
    for (const pane of candidates) {
      const who={pos:pane,y};
      ctrl.step(.02,m,0,who);
      for (const w of ctrl.list) {
        if (seen.has(w.key) || w.span<.64 || w.limit<1.1) continue;
        seen.add(w.key);
        const u=.32*w.span;
        const sides=[-1,1];
        const start=side=>{
          const pos=at(w,u,side*.75);
          return {pos,heading:w.yaw+(side<0?Math.PI:0),y:world.supportY(pos.x,pos.z,y+.45)};
        };
        const before=sides.map(s=>blocked(w,u,.06*s));
        const locked=sides.map(s=>!!findVault(start(s),world));
        ctrl.use({w},false);
        for (let i=0;i<32;i++) ctrl.step(.05,m,0,who);
        const after=sides.map(s=>blocked(w,u,.06*s));
        const fixed=sides.map(s=>blocked(w,-u,.06*s));
        const paths=sides.map(s=>findVault(start(s),world));
        const usable=paths.every(Boolean) && paths.every((v,i)=>
          (sim.modelAt(v.tx,v.tz)===m)===(i===0));
        const inside=usable && sides.map(s=>{
          const {pos,heading,y}=start(s);
          Object.assign(player.pos,pos);
          Object.assign(player,{heading,y,landT:-1,_spaceWas:false,speed:0,vy:0,grounded:true});
          const input={keys:new Set(['Space']),moveX:0,moveZ:0};
          const tick=()=>player.update(1/60,{world,input,camYaw:heading});
          tick();
          if (!player.vault) throw Error('Open window did not start a vault');
          input.keys.clear();
          for (let n=0;player.vault && n<90;n++) tick();
          if (player.vault || !player.grounded) throw Error('Window vault did not land');
          return sim.modelAt(player.pos.x,player.pos.z)===m;
        });
        ctrl.use({w},false);
        ctrl.step(1,m,0,who);
        const closed=sides.map(s=>blocked(w,u,.06*s));
        if (usable) return {id:m.f._id,key:w.key,before,after,closed,fixed,locked,inside};
      }
    }
    return {id:m.f._id,skipped:true,checked:seen.size,candidates:candidates.length,
      sample:ctrl.list.slice(0,3).map(w=>[w.span,w.limit,w.pane.bot-y,w.pane.top-y])};
  });
  console.log('Office',JSON.stringify(office));
  assert.ok(!office.skipped);
  assert.deepEqual(office.before,[true,true]);
  assert.deepEqual(office.closed,office.before);
  assert.deepEqual(office.fixed,office.before);
  assert.deepEqual(office.locked,[false,false]);
  assert.deepEqual(office.after,[false,false]);
  assert.deepEqual(office.inside,[true,false]);
  assert.deepEqual(errors,[]);
} finally {
  if (errors.length) console.error(errors.slice(0,5));
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
