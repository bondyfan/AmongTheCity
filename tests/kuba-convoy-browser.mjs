// Isolated offline guest, live welcome controller, real doors, voice and
// active WebGPU device. The node test drives the entire corridor. Here
// jump between the two stations to exercise pickup and delivery in game.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { start } from '../js/welcome/story/m2/drive/site.js';
import { STATION } from '../js/welcome/kuba/route.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {default:puppeteer}=await import(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const errors=[];
let server,browser,page;
const wait=(fn,timeout=45000)=>page.waitForFunction(fn,{timeout});
const act=()=>page.keyboard.press('e');
async function gpu() {
  const live=await page.evaluate(()=>{
    const device=document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    return window.__atc?.graphicsApi==='webgpu' && device instanceof GPUDevice;
  });
  assert.ok(live,'Active WebGPU device required');
}
async function inspect(name) {
  await gpu();
  console.log(name,await page.evaluate(()=>({
    api:__atc.graphicsApi, stage:host().campaign()?.stage, hint:host().campaign()?.continuation?.hint,
    position:__atc.player.pos,lines:window.heard,
  })));
  if (process.env.CONVOY_SHOTS && (!process.env.CONVOY_ARRIVAL_ONLY || ['park','introduce'].includes(name))) {
    await page.screenshot({path:(process.env.CONVOY_SHOTS==='1'?'tests':process.env.CONVOY_SHOTS)+'/kuba-convoy-'+name+'.jpg',quality:80});
  }
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error',
    plugins:[{name:'convoy-fixture',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code+'\nwindow.host=()=>welcome;';
      if (id.endsWith('/js/audio.js')) return code.replace('started?.(ctx, buffer.duration);',
        "if(name.startsWith('dubina/m2/') || name==='dubina/m4/go') window.heard.push(name.split('/').pop()); started?.(ctx, buffer.duration);");
      if (id.endsWith('/js/welcome/story/m2/drive/index.js')) return code.replace('voice.say(\'keys\');',
        "window.trip={car,lead,ctx,read:()=>({phase,age,leaning:early?.posing})};voice.say('keys');");
      if (id.endsWith('/js/welcome/story/m2/drive/convoy.js')) return code.replace('function steer(dt) {',`
        window.trafficCheck=()=>{
          const c=flow.blocker;
          return {s,v,gap,jam,room:flow.room,limit:flow.limit,red:flow.red,posted:flow.posted,
            car:c && [c.kind,c.x,c.z,c.speed,c.ai?.sigQ,c.ai?.ctlHold,c.ai?.atStop]};
        };
        function steer(dt) {`);
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await puppeteer.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio'],
    defaultViewport:{width:1080,height:620}});
  [page]=await browser.pages();
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.on('console',m=>{
    if (/GPUValidationError|Invalid ShaderModule|\[welcome\] mission|\[welcome\] import/.test(m.text())) {
      errors.push(m.text());console.error(m.text().slice(0,320));
    }
  });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request',r=>{
    const u=r.url();
    if (u.startsWith(url+'account/')) return r.respond({contentType:'application/json',body:'{}'});
    if (!u.startsWith(url) || r.method()!=='GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u))
      return r.abort();
    return r.continue();
  });
  await page.evaluateOnNewDocument(start=>{
    window.heard=[];
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',mouseLook:false,chatter:false,chatVoice:true,volume:.45}));
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      pos:start,look:'1-m01-m01',freeCharacter:{name:'Marek Test',initial:true},
      welcome:{v:1,revision:'convoy',phase:'station',kuba:{outcome:'delivered',paid:true},next:{transfer:'drive'}}}));
  },start);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:110000});
  await page.waitForSelector('.atc-welcome:enabled',{timeout:85000});
  await page.click('.atc-welcome');
  await page.waitForSelector('.fp-stage canvas[data-api=webgpu]',{timeout:80000});
  await page.evaluate(()=>{
    document.querySelector('.fp-profile[aria-label="Marek Test"]')?.click();
  });
  await wait(()=>[...document.querySelectorAll('button')].some(b=>b.offsetWidth && !b.disabled &&
    (b.matches('.fp-go') || b.textContent.includes('Pokračovat, kde jsem skončil'))));
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.offsetWidth && !b.disabled &&
    (b.matches('.fp-go') || b.textContent.includes('Pokračovat, kde jsem skončil'))).click());
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
    !document.getElementById('enter-overlay') && __atc.career.welcomeReady() && __atc.player.grounded,180000);
  await gpu();
  assert.ok(await page.evaluate(async()=>{
    if (__atc.net || !host().campaign()?.returning) throw Error('Expected offline return leg');
    return host().campaign().train();
  }));
  // The phone now only marks the location. Meet the actual waiting Kuba.
  await wait(()=>__atc.scene.getObjectByName('Kuba') && [...__atc.vehicles.cars].some(c=>c.kind==='rx7' && c.story));
  await page.evaluate(()=>{
    const p=__atc.scene.getObjectByName('Kuba').position;
    Object.assign(__atc.player.pos,{x:p.x-1,z:p.z});
    __atc.player.y=__atc.world.walkY(p.x-1,p.z);
  });
  await wait(()=>document.querySelector('.wn-strip.wn-next:not([hidden]) button:not([hidden])') &&
    document.querySelector('.wn-strip.wn-next:not([hidden]) strong')?.textContent.includes('Mise 2'));
  await act();
  await wait(()=>window.trip && host().campaign()?.continuation?.hint.includes('klíčky'));
  await page.evaluate(async()=>{
    const {course}=await import('/js/welcome/story/m2/drive/road.js');
    window.road=course(trip.lead);
  });
  await inspect('forecourt');
  // The host can spawn the old loan car right next to the saved guest.
  // The pair of sports cars then parks farther along the same kerb.
  await page.evaluate(async()=>{
    const {offset}=await import('/js/welcome/story/m2/drive/site.js');
    const {car,ctx}=trip;
    const q=offset(car,-1.82,1.21);
    Object.assign(ctx.player.pos,{x:q.x,z:q.z});
    Object.assign(ctx.player,{y:ctx.world.walkY(q.x,q.z),heading:q.h-Math.PI/2,vy:0,grounded:true});
    ctx.camReset();
  });
  await wait(()=>host().campaign()?.continuation?.hint.includes('Vezmi'));
  await inspect('keys');
  await act();
  await wait(()=>trip.read().phase==='tag' && trip.read().age>.35);
  assert.ok(await page.evaluate(()=>__atc.camera.near<.1 && document.getElementById('action-hint').style.visibility==='hidden'));
  await inspect('detail');
  await wait(()=>trip.read().phase==='board');
  await act();
  await wait(()=>__atc.game.car===trip.car && !__atc.player.doorAnim && trip.lead.speed>1);
  await page.keyboard.down('w');
  try { await wait(()=>trip.car.speed>3); }
  finally {await page.keyboard.up('w');}
  await inspect('drive');
  await wait(()=>road.project(trip.lead).s>46,33000);
  const firstTurn=await page.evaluate(()=>{
    const {lead,ctx}=trip;
    const poles=[];
    for (let s=0;s<55;s++) {
      const {x,z}=road.at(s);
      if (ctx.world.poles?.near(x,z,1.1)?.length) poles.push(s);
    }
    return {travel:road.project(lead).s,driver:lead.seats[0]?.mesh?.name,poles};
  });
  console.log('Departure',firstTurn);
  assert.equal(firstTurn.driver,'Kuba');
  // Use the loaded street and actual car dimensions for a reproducible queue.
  // Simulate isolated actors so no artificial obstacle leaks into the live trip.
  await gpu();
  const detour=await page.evaluate(async()=>{
    const {convoy}=await import('/js/welcome/story/m2/drive/convoy.js');
    const {world}=trip.ctx;
    function at(model,s) {
      const {x,z,h}=road.at(s);
      return {x,z,y:world.surfaceY(x,z).y,heading:h,speed:0,steer:0,len:model.len,wid:model.wid,
        mesh:{visible:true,position:{set(){}},rotation:{}}};
    }
    const lead=at(trip.lead,0), car=at(trip.car,0), stopped=at(trip.car,230);
    const ctx={world,vehicles:{cars:new Set([car,lead,stopped])},traffic:{people:[],patrols:new Set()}};
    const run=convoy(ctx,{target(){},hint(){}},{say(){}},lead,car,'E');
    let s=0,back=0,side=0,failure;
    for (let frame=0;frame<1400 && s<265;frame++) {
      const p=road.at(Math.max(0,Math.min(s-24,195)));
      const behind=Math.max(0,24-s);
      Object.assign(car,{x:p.x+behind*Math.sin(p.h),z:p.z+behind*Math.cos(p.h),heading:p.h});
      failure=run.step(.05);
      if (failure) break;
      const q=road.project(lead);
      if (lead.speed<0) back+=s-q.s;
      side=Math.max(side,Math.abs(q.side));
      s=q.s;
    }
    run.dispose();
    return {s,back,side,failure};
  });
  console.log('Jaselská recovery',detour);
  assert.ok(!detour.failure && detour.s>=265 && detour.back>1 && detour.side>2.2);
  await page.evaluate(p=>{
    const {car,ctx}=trip;
    Object.assign(car,{x:p.x,z:p.z,heading:-1.55,y:ctx.world.surfaceY(p.x,p.z).y,
      speed:0,_lat:0,yaw:0,air:0,_vy:0,steer:0,vGround:0});
    Object.assign(ctx.player.pos,p);
    car.mesh.position.set(p.x,car.y,p.z);
    car.mesh.rotation.set(0,car.heading,0);
    ctx.camReset();
  },STATION);
  await wait(()=>trip.ctx.scene.getObjectByName('dubina-organizer'),85000);
  await wait(()=>trip.read().leaning && trip.ctx.player._cit.parts.body.position.z>.27,60000);
  assert.ok(await page.evaluate(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.exiting &&
    trip.car.ignition==='off' && !trip.car.speed && trip.lead.seats[0]?.mesh?.name==='Kuba'));
  await inspect('park');
  await wait(()=>trip.read().phase==='greet',120000);
  await wait(()=>window.heard.includes('introduce'));
  await inspect('introduce');
  await wait(()=>host().campaign()?.stage==='race');
  await gpu();
  const end=await page.evaluate(()=>({
    clean:!__atc.game.car && !__atc.player.inCar && [trip.lead,trip.car].every(c=>
      c.mesh.parent && trip.ctx.parked.includes(c) && !c.unlocked && !c.owned && !c.seats.some(Boolean)),
    lines:window.heard,
  }));
  assert.ok(end.clean);
  for (const id of ['keys','tag','service','introduce','go']) assert.ok(end.lines.includes(id),id);
  assert.ok(!end.lines.includes('park'));
  assert.deepEqual(errors,[]);
  console.log('WebGPU convoy complete, manual race available',end);
} catch (error) {
  console.error(await page?.evaluate(()=>[window.__atc?.graphicsApi,document.body.innerText.slice(-390),
    window.trip?.read(),window.trip && [trip.car.x,trip.car.z,trip.lead.x,trip.lead.z],
    window.trafficCheck?.(),window.heard]).catch(()=>null));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
