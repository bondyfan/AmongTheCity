// One local WebGPU game per run. Only the finish variant injects a route.
import {createServer} from 'vite';
import {mkdir, statfs, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {START, FINISH, validTrace} from '../server-city/races/course.js';
import {sample} from '../js/race/timing.js';
import {NOON} from '../js/race/traffic.js';
import {START as balance} from '../js/wallet.js';
import {STATION_HOST} from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
const reduced = !!process.env.REDUCED, finish = !!process.env.FINISH;
const clear = !!process.env.CLEAR, record = !!process.env.RECORD && !!dir;
const weather = clear ? 'clear' : 'snow', season = clear ? 'summer' : 'winter';
const outcome = process.env.KUBA || null;
const initial = outcome?'station':'explore';
const fixture = {weather,season,tod:clear ? .5 : .94,preset:process.env.PRESET || 'low',host:STATION_HOST,outcome,initial};
const best = {id:crypto.randomUUID(),name:'Test',ms:86000,trace:[]};
for (let t=0;t<=best.ms;t+=200) {
  const u=t/best.ms;
  best.trace.push(sample({x:START.x+u*(FINISH.x-START.x),z:START.z+u*(FINISH.z-START.z),y:221,heading:START.heading},t));
}
assert.ok(validTrace(best.trace));
const errors=[],requests=[],frames=[];
let server, browser, page, cdp;
const shot = async label=>{
  if (dir) await page.screenshot({path:join(dir,label+'.jpg'),quality:92,timeout:6000});
};
async function capture() {
  cdp=await page.context().newCDPSession(page);
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
    cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    if (frames.length<900) frames.push({bytes:Buffer.from(data,'base64'),at:metadata.timestamp});
  });
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:86,maxWidth:1280,maxHeight:720});
}
async function saveFrames() {
  if (!frames.length) return;
  const disk=await statfs(dir);
  const total=frames.reduce((n,f)=>n+Math.ceil(f.bytes.length/disk.bsize)*disk.bsize,0);
  if (total+300*1024**2>disk.bavail*disk.bsize) {
    console.warn('Skipping recording to preserve free space.');
    return;
  }
  const lines=['ffconcat version 1.0'];
  await mkdir(join(dir,'frames'),{recursive:true});
  for (const [i,f] of frames.entries()) {
    const name='frames/'+i+'.jpg';
    await writeFile(join(dir,name),f.bytes);
    lines.push('file '+name,'option framerate 1000','duration '+Math.max(.001,(frames[i+1]?.at ?? f.at+.04)-f.at));
  }
  await writeFile(join(dir,'shot.ffconcat'),lines.join('\n')+'\n');
  console.log('Recorded',frames.length,'frames',frames.at(-1).at-frames[0].at,'s');
}
const ready = async phase=>{
  await page.waitForFunction(phase=>window.__atc?.game.mode==='play' &&
    !document.getElementById('enter-overlay') && __atc.career.welcome()?.phase===phase &&
    __atc.career.welcomeReady() && __atc.career.debug.garage.car?.owned,phase,{timeout:270000});
  await page.waitForFunction(()=>__atc.graphicsApi==='webgpu' && window.draws>2,null,{timeout:30000});
  const data=await page.evaluate(()=>{
    const {career,settings,player,game,wallet,graphicsApi,tod}=__atc;
    const {kind,color,fuel,damage}=career.debug.garage.snapshot();
    return {api:graphicsApi,kind,color,fuel,damage,money:wallet.money(),weather:settings.weather,
      season:settings.season,bag:__atc.world.stores.bag.count(),tod,loadedTod:career.debug.state.tod,
      mission:career.welcome().kuba.outcome ?? null,pos:player.pos,walking:!game.car};
  });
  console.log(phase,data);
  const {pos,tod,loadedTod,...state}=data;
  assert.deepEqual(state,{api:'webgpu',kind:'fabia',color:0xab7635,fuel:19,damage:.13,money:2891,
    weather,season,bag:2,mission:outcome,walking:true});
  if (phase==='life') assert.ok(Math.hypot(pos.x-FINISH.x,pos.z-FINISH.z)<10);
  else if (!finish) assert.ok(Math.hypot(pos.x-STATION_HOST.x,pos.z-STATION_HOST.z)<2.8);
  return {tod,loadedTod};
};
const measure=async label=>{
  const data=await page.evaluate(async()=>{
    const start=performance.now(),n=draws;
    await new Promise(resolve=>setTimeout(resolve,2000));
    const canvas=document.querySelector('#atc-webgpu');
    return {api:__atc.graphicsApi,frames:draws-n,fps:(draws-n)*1000/(performance.now()-start),
      pose:__atc.camera.position.toArray(),quaternion:__atc.camera.quaternion.toArray(),
      size:[canvas.width,canvas.height],night:__atc.sky.nightK,snow:inspectGrid().climate.snow};
  });
  assert.equal(data.api,'webgpu');
  console.log(label,data);
  await shot(label);
  return data;
};
try {
  if (dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5629,strictPort:true,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'observe-arrival',transform(code,id) {
      if (process.env.PROFILE && /\/js\/(main|race\/play)\.js$/.test(id)) {
        for (const [needle,name] of [
          ['function enterGrid(ranked, starter) {','grid'],['activateRace(ranked,starter);','setup'],
          ['function prepareRaceStarter(scene,world,camera,radio) {','scene'],
          ['traffic.reset();','reset'],['car=spawn(car);','spawn'],['traffic.advance(0,car);','traffic'],
        ]) code=code.replace(needle,needle+'performance.mark("atc-'+name+'");');
        if (id.endsWith('/js/race/play.js')) return code;
      }
      if (id.endsWith('/js/main.js')) return code+'\nwindow.inspectGrid=()=>({race:raceSession,arrival:raceArrival,choice:raceChoice,climate,buses:cityLife?.buses,worldT:worldT()});';
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720},
    reducedMotion:reduced?'reduce':'no-preference'});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,480));});
  page.on('console',m=>{if (/\[welcome\]|TypeError|ReferenceError|GPUValidationError/.test(m.text())) console.log(m.text().slice(0,400));});
  await page.route('**/*',route=>{
    const u=route.request().url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (/\/local-assets\/|\/assets\/loading\//.test(u)) return route.abort();
    if (u.includes('/dubina-v1/')) {
      const action=u.split('/').pop();
      if (route.request().method()==='POST') requests.push(action);
      const mock={board:{top:[],finisherCount:1,best:{id:best.id,name:best.name,rank:1,ms:best.ms}},
        replay:best,start:{ticket:crypto.randomUUID()},finish:{top:[],runId:crypto.randomUUID()}};
      return route.fulfill({json:mock[action]??{},headers:{'Access-Control-Allow-Origin':'*',
        'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'}});
    }
    return u.startsWith(url)?route.continue():route.abort();
  });
  await page.addInitScript(({weather,season,tod,preset,host,outcome,initial})=>{
    window.draws=0;
    const get=GPUCanvasContext.prototype.getCurrentTexture;
    GPUCanvasContext.prototype.getCurrentTexture=function(...args) {
      if (this.canvas.id==='atc-webgpu') window.draws++;
      return get.apply(this,args);
    };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded','1');
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2891,played:147,savedAt:10,tod,
      pos:{x:host.x,z:host.z-2.1,h:Math.PI},car:{kind:'fabia',color:0xab7635,x:35,z:-114,h:0,fuel:19,damage:.13},
      welcome:{v:1,phase:initial,revision:'fixture',kuba:outcome?{outcome}:{},next:{}}}));
    localStorage.setItem('atc-save-free-welcome-bag','{"voda":2}');
    localStorage.setItem('atc-settings',JSON.stringify({preset,mouseLook:false,graphicsApi:'webgpu',
      season,weather,volume:0,v:2}));
    localStorage.setItem('atc-look','1-m06-m06');
  },fixture);
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded',timeout:180000});
  console.log('Modules ready');
  await page.locator('.atc-welcome').click({timeout:60000});
  console.log('Loading game');
  await ready(initial);
  await page.getByText('Oslovit',{exact:true}).waitFor({timeout:15000});
  const before=await measure('before');
  if (await page.locator('.wn-strip').getByText('Pořadatel · E',{exact:true}).isVisible()) await page.keyboard.press('e');
  else await page.getByText('Oslovit',{exact:true}).click();
  await page.getByText('Časovka, žebříček a přátelé',{exact:true}).click();
  await page.locator('.db-input').fill('TestStart',{timeout:5000});
  await page.getByText('Autorádio',{exact:true}).click();
  const go=page.getByText('Start závodu',{exact:true});
  await go.scrollIntoViewIfNeeded();
  await shot('panel');
  await page.evaluate(()=>{
    window.observed=[];
    window.gridTraffic=()=>[...__atc.traffic.cars].map(c=>
      [c.ai?.key,c.kind,Math.round(c.x*10),Math.round(c.z*10)].join(' ')).sort();
    window.logGrid=()=>{
      const {arrival,race,choice,climate,buses,worldT}=inspectGrid();
      const {game,player,traffic,sky,graphicsApi,camera}=__atc;
      const row={ms:Math.round(performance.now()-window.clicked),api:graphicsApi,draws,
        cue:document.querySelector('.db-count')?.dataset.cue,shot:!!arrival,
        clock:document.querySelector('.db-hud strong')?.textContent,
        hour:arrival?.hour??__atc.tod,locked:race?.locked,wet:climate.wet,snow:climate.snow,
        cloud:climate.cloud,wind:climate.wind,night:sky.nightK,worldT,car:game.car?.kind,
        seated:!!game.car && player.inCar===game.car && game.car.seats[0]===player,
        real:buses.realOnly,traffic:traffic.cars.size,name:choice?.name,mode:choice?.musicMode,
        camera:camera.position.toArray(),speed:game.car?.speed,menu:!!document.getElementById('atc-menu')};
      observed.push(row);
      if (row.cue==='3') window.firstGrid ??= gridTraffic();
      if (row.ms<30000 && !window.stopLog) requestAnimationFrame(logGrid);
    };
    document.addEventListener('click',()=>{window.clicked=performance.now();requestAnimationFrame(logGrid);},{once:true,capture:true});
  });
  if (record) {
    await capture();
    await go.hover();
    await page.waitForTimeout(350);
  }
  await go.click({clickCount:2,delay:24});
  await page.waitForFunction(()=>window.observed?.some(r=>r.shot),null,{timeout:8000});
  await page.waitForFunction(()=>window.inspectGrid?.().race?.locked===false,null,{timeout:54000});
  await page.keyboard.down('w');
  try { await page.waitForFunction(()=>__atc.game.car.speed>3,null,{timeout:9000}); }
  finally {await page.keyboard.up('w');}
  await page.waitForTimeout(840);
  if (cdp) await cdp.send('Page.stopScreencast');
  const log=await page.evaluate(()=>{window.stopLog=true;return observed;});
  if (process.env.PROFILE) console.log('Timing',await page.evaluate(()=>
    performance.getEntriesByType('mark').filter(e=>e.name.startsWith('atc-') && e.startTime>=window.clicked)
      .map(e=>[e.name,Math.round(e.startTime-window.clicked)])));
  if (dir) await writeFile(join(dir,'frames.json'),JSON.stringify(log));
  const shots=log.filter(r=>r.shot), count=log.filter(r=>['3','2','1'].includes(r.cue));
  console.log('First, reveal, countdown, drive',shots[0],shots.at(-1),count[0],log.at(-1));
  console.log('Shot FPS',(shots.at(-1).draws-shots[0].draws)*1000/(shots.at(-1).ms-shots[0].ms),'requests',requests);
  assert.ok(log.every(r=>r.api==='webgpu' && !r.menu));
  assert.ok(shots.every(r=>(!r.cue || r.cue==='wait') && r.locked!==false && (!r.clock || r.clock==='0:00,00')));
  assert.ok(count.length && count.every(r=>r.seated && r.car==='octavia' && r.locked && r.real &&
    r.hour===.5 && r.worldT===NOON && !r.wet && !r.snow && !r.cloud && r.mode==='radio' && r.name==='TestStart'));
  assert.equal(log.some(r=>r.cue==='film'),!reduced);
  assert.equal(requests.filter(a=>a==='start').length,1);
  assert.equal(await page.locator('.db-hud').count(),1);
  assert.deepEqual(await page.evaluate(()=>[__atc.wallet.money(),__atc.world.stores.bag.count()]),[balance,0]);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('atc-save-free-welcome')));
  assert.ok(Math.abs(saved.tod-fixture.tod)<.04);
  await page.keyboard.press('e');
  await page.getByText('Jet znovu',{exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.db-count')?.dataset.cue==='3',null,{timeout:16000});
  const retry=await page.evaluate(()=>({now:inspectGrid().worldT,shot:!!inspectGrid().arrival,api:__atc.graphicsApi,
    removed:firstGrid.filter(c=>!gridTraffic().includes(c)),added:gridTraffic().filter(c=>!firstGrid.includes(c)),
    traffic:__atc.traffic.cars.size,personal:document.querySelector('.db-personal')?.textContent}));
  console.log('Retry',retry);
  assert.equal(retry.now,NOON);
  assert.equal(retry.api,'webgpu');
  assert.equal(retry.shot,false);
  assert.equal(retry.traffic,count[0].traffic);
  assert.deepEqual(retry.added,[]);
  assert.equal(requests.filter(a=>a==='start').length,2);
  if (finish) {
    await page.waitForFunction(()=>!inspectGrid().race.locked);
    await page.evaluate(f=>{
      const {race}=inspectGrid(),car=__atc.game.car;
      const {x,z}=car;
      for (let i=1;i<=480 && !race.locked;i++) {
        Object.assign(car,{x:x+(f.x-x)*i/480,z:z+(f.z-z)*i/480,speed:0});
        race.updateTraffic(.2);
        race.update();
      }
    },FINISH);
    await page.getByText('Pokračovat ve městě',{exact:true}).click();
  } else {
    await page.keyboard.press('e');
    await page.getByText('Zpět k nádraží',{exact:true}).click();
  }
  const restored=await ready(initial);
  assert.equal(restored.loadedTod,saved.tod);
  assert.ok((1+restored.tod-saved.tod)%1<.025);
  if (!outcome) assert.deepEqual(saved.welcome.kuba,{});
  if (!finish) {
    await page.getByText('Oslovit',{exact:true}).waitFor();
    const after=await measure('restored');
    assert.ok(after.pose.every((x,i)=>Math.abs(x-before.pose[i])<.12));
    if (dir) await writeFile(join(dir,'comparison.json'),JSON.stringify({before,after,restored,savedTod:saved.tod}));
  }
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('atc-welcome-race')),null);
  assert.deepEqual(errors,[]);
  console.log('PASS',fixture,requests);
} catch (error) {
  if (page) {
    const info=await Promise.race([page.evaluate(()=>[window.__atc?.graphicsApi,window.observed?.at(-1),document.body.innerText.slice(0,380)]).catch(()=>null),
      new Promise(resolve=>setTimeout(resolve,3500,null))]);
    console.log(info);
    if (info?.[0]==='webgpu') await shot('failed').catch(()=>{});
  }
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  await saveFrames();
}
