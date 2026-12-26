// Dev-only local check. Let the running game's own update loop drive a real
// dispatch. Inject just the initial injury and a confirmed hit on the crew.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const server = await createServer({server:{host:'127.0.0.1',port:5488,hmr:false,watch:null},logLevel:'error'});
let browser,page;
const errors=[];
try {
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:960,height:600},serviceWorkers:'block'});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,400));});
  page.on('console',m=>{
    if (/\[incidents\]|Invalid ShaderModule|WGSL/.test(m.text())) errors.push(m.text().slice(0,200));
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u===url+'account/profile') return r.fulfill({json:{}});
    if (u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',
      season:'summer',weather:'clear',volume:0,v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:25,z:-122,h:Math.PI}}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    window.readyGPU=()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
      !!document.getElementById('atc-webgpu')?.getClientRects().length;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('.atc-mode.free:enabled').click({timeout:90000});
  await page.locator('.atc-cities input').check();
  await page.getByRole('button',{name:'Pardubice',exact:true}).click();
  await page.waitForFunction(()=>readyGPU() && !document.getElementById('enter-overlay'),null,{timeout:150000});
  await page.evaluate(()=>__atc.world.incidents.ready);
  await page.waitForFunction(()=>readyGPU() && __atc.peds.peds.some(p=>p.state==='walk' && p.mesh?.visible),null,{timeout:30000});
  console.log(await page.evaluate(()=>{
    if (!readyGPU()) throw Error('WebGPU unavailable');
    const {peds,player,world,graphicsApi}=__atc;
    const dist=p=>Math.hypot(p.x-player.pos.x,p.z-player.pos.z);
    const p=peds.peds.filter(p=>p.state==='walk' && p.mesh?.visible).sort((a,b)=>dist(a)-dist(b))[0];
    peds.hurt(p,{by:'test',dmg:80,impact:12,launch:true,vx:0,vy:1,vz:0});
    if (!p.rescueCase || world.incidents.active.length || !world.incidents.layers.includes('./medical.js'))
      throw Error('Missing ordinary dispatch or medical layer');
    window.record={job:p.rescueCase,states:[]};
    return {graphicsApi,ordinary:true,patientDistance:dist(p)};
  }));
  await page.waitForFunction(()=>readyGPU() && record.job.unit?.crew?.phase==='aid',null,{timeout:110000});
  console.log(await page.evaluate(async()=>{
    if (!readyGPU()) throw Error('WebGPU unavailable');
    const {actorSource}=await import('/js/npc-impact.js');
    const {world,player,combat}=__atc;
    const u=record.job.unit,c=u.crew;
    const [fallen,alive]=c.actors;
    Object.assign(record,{u,c,fallen,alive,car:u.car});
    const p=fallen.body.casualty;
    const hit={object:p,source:actorSource(world),kind:'head',direction:{x:1,y:0,z:0},point:p.mesh.position.clone()};
    return {hit:combat.bullet(hit,34,player),phase:c.phase};
  }));
  await page.waitForFunction(()=>{
    if (!readyGPU()) throw Error('WebGPU unavailable');
    const {states,c,car}=record;
    if (states.at(-1)!==c.phase) states.push(c.phase);
    return c.phase==='cover' || c.phase==='escapeDrive' && car.speed>1;
  },null,{timeout:40000});
  const result=await page.evaluate(()=>{
    if (!readyGPU()) throw Error('WebGPU unavailable');
    const {job,states,fallen,alive,car,u}=record;
    return {states,phase:record.c.phase,api:__atc.graphicsApi,body:fallen.body.group.visible && !!fallen.body.group.parent,
      sameDriver:car.rescueDriver?.person===alive.body.casualty, speed:car.speed,
      patient:job.p.mesh.visible && job.p.rescueCase===job && u.job!==job,attacks:__atc.wanted.victims(),
      calls:__atc.crimeLaw?.calls.length};
  });
  console.log(result);
  assert.ok(result.body && result.patient && result.sameDriver && result.speed>1);
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error(await page?.evaluate(()=>window.readyGPU?.() ? {
    states:window.record?.states,phase:window.record?.job?.unit?.crew?.phase,mode:window.record?.job?.unit?.mode,
    stage:window.record?.job?.p.state,attempt:window.record?.job?.attempt,
  } : 'No active WebGPU game').catch(()=>{}),errors.slice(0,3));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server.close();
}
