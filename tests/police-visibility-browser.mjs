// One offline Free Play guest, staged participants on a real road in Pardubice.
// Run via atc-heavy with CAPTURE_DIR outside the checkout.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

const dir = process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Use atc-heavy and CAPTURE_DIR');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors = [];
let server, browser, page;
try {
  await mkdir(dir, {recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({viewport:{width:1080,height:640},deviceScaleFactor:2,serviceWorkers:'block'});
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack?.slice(0,320));});
  page.on('console',m=>{
    if (/GPUValidation|WebGPU:|Invalid ShaderModule/.test(m.text())) errors.push(m.text().slice(0,220));
    if (m.text().startsWith('[law]')) console.log(m.text());
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',v:2,resScale:.7,graphicsApi:'webgpu',
      season:'summer',weather:'clear',traffic:0,peds:0,police:0,volume:0,mouseLook:false,chatter:false}));
    localStorage.setItem('atc-look','1-m01-m01');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:611,z:-258.8,heading:-Math.PI/2},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.deviceForGame=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && deviceForGame() &&
    __atc.game.mode==='play' && __atc.police && __atc.world.ready(__atc.player.pos),null,{timeout:145000});
  const device=await page.evaluate(async()=>{
    const d=deviceForGame();
    await d.queue.onSubmittedWorkDone();
    return {api:__atc.graphicsApi,gpu:d.adapterInfo?.vendor,chip:d.adapterInfo?.architecture,
      choice:__atc.career.live().choice,online:!!__atc.net,police:!!__atc.crimeLaw};
  });
  console.log(device);
  assert.ok(device.gpu && device.api==='webgpu' && device.choice.realistic && device.choice.freeroam && device.police && !device.online);
  const data=await page.evaluate(async()=>{
    const {pedalTrapped}=await import('/js/traffic.js');
    const {vehicles,police,traffic:t,game,player,peds,wanted,crimeLaw:law,roadLaw,minimap,stepGame}=__atc;
    const roads=t.edges.filter(e=>!e.mw && !e.road.br && e.road.w>=6 && e.len>100 &&
      Math.hypot(e.mx-player.pos.x,e.mz-player.pos.z)<260 &&
      Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z)>e.len*.995)
      .sort((a,b)=>Math.hypot(a.mx-621,a.mz+252.7,a.len-129.307)-Math.hypot(b.mx-621,b.mz+252.7,b.len-129.307));
    const road=roads.find(e=>t.kerbOf?.(e.road)!==-e.offSign);
    if(!road) throw Error('No test road');
    const h=Math.atan2(-road.fdx,-road.fdz), fx=-Math.sin(h),fz=-Math.cos(h);
    const x=road.a.x+fx*30-fz*1.6,z=road.a.z+fz*30+fx*1.6;
    const y=__atc.world.surfaceY(x,z,Infinity).y;
    const me=vehicles.add('octavia',x,z,h,0x444444);
    me.y=y; me.ignition='running'; game.car=me; player.setInCar(me);
    const dt=.04, step=()=>stepGame(dt,dt);
    let seq=101;
    function walker(side,along) {
      const px=x-fz*side+fx*along,pz=z+fx*side+fz*along;
      const r={p:[[px-fx*10,pz-fz*10,fx,fz,0],[px+fx*10,pz+fz*10,fx,fz,0]],_pedCum:[0,20]};
      const steps=[{r}], flow={steps,pass:.3,span:20,offset:0,phase:10,speed:0};
      return peds._attach({flow,steps,seed:seq++,span:20,speed:0,lat:0,cross:[],stops:[]},peds.now());
    }
    const hits=[],before=peds.onPedHit;
    peds.onPedHit=(p,v)=>{hits.push({v,own:p.by===me,dead:p.dead});before(p,v);};
    const results=[];
    function drive(label,side,speed,along=4,length=8) {
      const start=hits.length;
      Object.assign(me,{x,z,y,heading:h,speed,_lat:0,yaw:0,steer:0});
      const p=walker(side,along);
      let aside=false, dist=0;
      for(let i=0;i<130 && dist<length;i++) {
        me.speed=speed;
        step();
        dist=(me.x-x)*fx+(me.z-z)*fz;
        if(p.sidestep) aside=true;
      }
      const result={label,side,speed,dist,hits:hits.slice(start),aside,state:p.state,hp:p.hp,
        calls:law.calls.map(c=>c.kind),stars:wanted.stars(),crime:wanted.lastCrime(),limit:roadLaw.limit,
        event:wanted.lastStarEvent()};
      results.push(result);
      console.log('[law]',JSON.stringify(result));
      if(dist<length-.1) throw Error('Route obstructed '+dist);
      if(p.state==='walk' && peds.peds.includes(p)) peds._drop(peds.peds.indexOf(p));
      return p;
    }
    console.log('[law]',road.road.n,road.len,x,y,z,me.wid);
    drive('clear',2.2,12);
    drive('close',me.wid/2+.39,11);
    drive('crawl',.25,1.3,3,4);
    drive('brush',.25,2.4,3,4);
    drive('repeat',.25,2.4,3,4);
    law.clear();
    const injured=drive('injury',0,5,4,5);
    Object.assign(me,{x,z,y,heading:h,speed:0,_lat:0,yaw:0});
    for(let i=0;i<240 && law.nextCall()>.38 && law.calls.length;i++) step();
    drive('late',-2,10,4,8);
    const delay=wanted.lastStarEvent();
    wanted.clear();law.clear();police.reset();
    if(peds.peds.includes(injured)) peds._drop(peds.peds.indexOf(injured));
    Object.assign(me,{x,z,y,heading:h,speed:0,_lat:0,yaw:0});
    for(let i=0;i<5;i++) step();
    let seed=5;
    while(pedalTrapped(seed,0)) seed++;
    function trafficCar(startS,patrol) {
      const now=t.now();
      const slot=t._fixed({key:patrol?'0,0/-56':'0,0/8',kind:'octavia',seed,t0:now,tEnd:now+120,vK:.7,
        route:[{e:road,base:-startS,turnIn:0,turnOut:0}],startS,len:road.len-startS,stops:[],color:0x3260b9});
      slot.police=+patrol; slot.stops=null;
      t._nomTo(slot,now); t._attach(slot,now,t._nomPose(slot,now));
      if(!slot.car) throw Error('No traffic car');
      return slot;
    }
    const patrol=trafficCar(56,true).car;
    const photos=[],states=[];
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    async function shot(name) {
      await frame();await frame();
      if(__atc.graphicsApi!=='webgpu'||!deviceForGame()) throw Error('Renderer changed');
      const map=minimap.snapshot();
      const {cx,cy,k,c,s,ox,oz}=minimap._T;
      const dx=patrol.x-ox,dz=patrol.z-oz;
      const px=cx+k*(dx*c-dz*s),py=cy+k*(dx*s+dz*c);
      const pixels=map.getContext('2d').getImageData(Math.round(px)-16,Math.round(py)-16,32,32).data;
      let quiet=0,active=0;
      // The player's translucent viewing cone tints nearby pixels up to 20%.
      // Require a solid patch in the expected colour range at the car.
      for(let i=0;i<pixels.length;i+=4) {
        const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
        if(Math.abs(r-50)<25 && Math.abs(g-119)<22 && Math.abs(b-171)<22) quiet++;
        if(r>230 && g<90 && b<120) active++;
      }
      const state={name,stars:wanted.stars(),ambient:t.patrols.has(patrol),pursuit:police.units.some(u=>u.car===patrol),
        range:Math.hypot(patrol.x-me.x,patrol.z-me.z),reason:wanted.lastCrime(),quiet,active};
      console.log('[law]',JSON.stringify(state));
      states.push(state);
      photos.push([name,map.toDataURL()]);
    }
    await shot('patrol');
    drive('witnessed',0,5,4,5);
    me.speed=0;
    await shot('pursuit');
    wanted.clear();law.clear();
    await shot('released');
    police.reset();
    // Place a pedestrian directly in the path of a different moving car.
    const slot=trafficCar(65,false), c=slot.car;
    const dx=c.x-x,dz=c.z-z;
    const p=walker(-fz*dx+fx*dz,fx*dx+fz*dz+c.len/2+.24);
    const start=hits.length;
    c.speed=slot.body.speed=5;
    step();
    t._detach(slot);
    const other={label:'other',hits:hits.slice(start),state:p.state,stars:wanted.stars(),calls:law.calls.length};
    console.log('[law]',JSON.stringify(other));
    results.push(other);
    return {results,delay,photos,states};
  });
  for(const [name,img] of data.photos) await writeFile(join(dir,name+'.png'),Buffer.from(img.split(',')[1],'base64'));
  await writeFile(join(dir,'drive.json'),JSON.stringify({device,results:data.results,states:data.states,errors},null,2));
  assert.deepEqual(errors,[]);
  const [normal,close,crawl,brush,repeat,injury,late,seen,other]=data.results;
  for(const d of [normal,close,crawl,brush]) {
    assert.equal(d.stars,0);
    assert.deepEqual(d.calls,[]);
  }
  assert.equal(normal.hits.length+close.hits.length,0);
  assert.ok(brush.hits.length===1 && brush.hp===100 && brush.aside);
  assert.deepEqual(repeat.calls,['ohrozeni']);
  assert.deepEqual(injury.calls,['srazeni']);
  assert.ok(late.hits.length===0 && late.stars===1 && data.delay?.source==='call');
  assert.ok(Math.abs(data.delay.awardedAt-data.delay.occurredAt-9)<.05);
  assert.ok(seen.stars===1 && seen.event.source==='police');
  assert.ok(other.hits.length===1 && !other.hits[0].own && !other.stars && !other.calls);
  assert.deepEqual(data.states.map(d=>d.stars),[0,1,0]);
  assert.ok(data.states[0].ambient && data.states[1].pursuit && !data.states[2].pursuit);
  for (const state of data.states) {
    assert.ok(state.pursuit ? state.active>30 && state.quiet<10 : state.quiet>30 && !state.active);
  }
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
