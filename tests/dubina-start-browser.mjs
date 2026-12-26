// One game page, no public API. Run under atc-heavy with PLAYWRIGHT_MODULE
// set to playwright-core/index.mjs when it lives outside this project.
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { FINISH, START, validTrace } from '../server-city/races/course.js';
import { sample } from '../js/race/timing.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const mobile=!!process.env.TOUCH;
const h=-.83;
const gateAt=d=>({x:FINISH.x+Math.sin(h)*d,z:FINISH.z+Math.cos(h)*d,heading:h});
const ghost={id:crypto.randomUUID(),name:'Host',ms:113000,trace:[]};
const lane=d=>({x:START.x-Math.sin(START.heading)*d,z:START.z-Math.cos(START.heading)*d,heading:START.heading});
for (let t=0;t<=ghost.ms;t+=200) {
  const first=lane(75),end=gateAt(38), k=(t-5000)/94000;
  const p=t<5000 ? lane(75*(t/5000)**2)
    : t<99000 ? {x:first.x+(end.x-first.x)*k,z:first.z+(end.z-first.z)*k,heading:START.heading}
    : gateAt(38-(t-99000)*30.1/14000);
  ghost.trace.push(sample({...p,y:221},t));
}
assert.ok(validTrace(ghost.trace));
let browser,page,server;
const shot=async label=>{
  if (process.env.CAPTURE_DIR) await page.screenshot({
    path:process.env.CAPTURE_DIR+'/'+(mobile?'touch-':'desktop-')+label+'.jpg',quality:92
  });
};
const errors=[];
try {
  server=await createServer({server:{host:'127.0.0.1',port:5366,strictPort:true,hmr:false,watch:null},
    logLevel:'error',plugins:[{name:'start-test',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code+'\nwindow.sessionForTest=()=>raceSession;';
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true});
  page=await browser.newPage({serviceWorkers:'block',hasTouch:mobile,isMobile:mobile,
    viewport:mobile ? {width:844,height:390} : {width:1680,height:1000}});
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message);});
  page.on('console',m=>{
    if (m.type()!=='error' || /Failed to load resource|blocked by CORS/.test(m.text())) return;
    const msg=m.text().slice(0,540);
    if (errors.length<6 && !errors.includes(msg)) {errors.push(msg);console.error(msg);}
  });
  await page.route('**/*',route=>{
    const u=route.request().url();
    if (u.startsWith(url)) return route.continue();
    if (u.includes('/dubina-v1/')) {
      const mock={board:{top:[],best:{id:ghost.id,ms:ghost.ms,name:ghost.name,rank:1}},
        replay:ghost,start:{ticket:crypto.randomUUID()},finish:{top:[],runId:crypto.randomUUID()}};
      return route.fulfill({json:mock[u.split('/').pop()],headers:{'Access-Control-Allow-Origin':'*'}});
    }
    return route.abort();
  });
  await page.addInitScript(({api,preset})=>{
    const settings=JSON.stringify({preset,volume:.7,graphicsApi:api});
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,settings);
    window.words=[];window.fans=new Set();window.cheers=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(at,offset,duration) {
      const t=performance.now(),len=this.buffer?.duration;
      if (duration===.75 && Math.abs(len-4)<.05) {
        const {traffic,camera,fps}=__atc;
        words.push({offset,t,camera:camera.position.toArray(),traffic:traffic.now(),fps,locked:sessionForTest().locked});
      }
      if (Math.abs(len-9.48)<.05) {
        fans.add(this);
        if (offset===5) cheers.push(t);
        this.addEventListener('ended',()=>fans.delete(this),{once:true});
      }
      return start.apply(this,arguments);
    };
  },{api:process.env.API || 'webgl',preset:process.env.PRESET || 'low'});
  await page.goto(url+'?devmode#dubina',{waitUntil:'domcontentloaded',timeout:85000});
  const go=page.locator('.db-primary:enabled');
  await go.waitFor({timeout:60000});
  const click=button=>mobile ? button.tap() : button.click();
  await click(go);
  await page.waitForFunction(()=>window.sessionForTest?.(),null,{timeout:160000});
  const cue=mode=>page.waitForFunction(mode=>document.querySelector('.db-count').dataset.cue===mode,mode,{timeout:18000});
  await cue('film');
  await page.waitForTimeout(330);await shot('car');
  await page.waitForTimeout(1080);await shot('flags');
  await cue('3');
  await page.evaluate(async ()=>{
    const {audioGraph}=await import('/js/audio.js');
    window.graph=audioGraph();
    window.meter=graph.ctx.createAnalyser();
    graph.dry.connect(meter);
    window.level=()=>{
      const values=new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(values);
      return Math.max(...values.map(Math.abs));
    };
    window.bank=__atc.scene.getObjectByName('dubina-fans');
    window.actorStats=()=>{
      const rows=[];
      bank.traverseVisible(o=>{
        if (!o.isSkinnedMesh) return;
        const {geometry:g,skeleton:s}=o;
        rows.push({count:o.userData.racePeople,bones:s.bones.length,
          textured:!!o.material.map && !!g.attributes.uv,
          valid:s.boneMatrices.every(Number.isFinite) && s.bones.length<=256 &&
            g.attributes.skinIndex.array.every(j=>j<s.bones.length)});
      });
      return rows;
    };
    window.trafficSnapshot=()=>[...__atc.traffic.cars].map(c=>[c.kind,c.x,c.z,c.heading]);
    window.initial=trafficSnapshot();
  });
  await cue('2');
  await page.waitForTimeout(160);
  const peak=await page.evaluate(()=>level());
  assert.ok(peak>.04,'silent start');
  await cue('1');await shot('one');
  await cue('go');await page.waitForTimeout(195);await shot('go');
  const log=await page.evaluate(()=>({words,peak:level(),cheers,api:__atc.graphicsApi,
    locked:sessionForTest().locked,starters:bank.getObjectByName('dubina-starters').visible,
    text:document.querySelector('.db-count').textContent,rows:actorStats(),
    count:bank.children.filter(g=>g.isGroup).reduce((n,g)=>n+g.children.filter(x=>x.isGroup).length,0)}));
  console.log('Start',JSON.stringify(log));
  assert.equal(log.count,32);
  assert.deepEqual(log.rows.map(r=>r.count),[2,10,10,10]);
  assert.ok(log.rows.every(r=>r.textured && r.valid));
  assert.ok(!log.locked && log.starters);
  assert.equal(log.text,'TEĎ!');
  assert.ok(log.words.every(e=>e.locked));
  assert.deepEqual(log.words.map(e=>e.offset),[0,1,2,3]);
  assert.deepEqual(log.words[2].camera,log.words[3].camera);
  assert.ok(log.words[2].camera[0]<START.x-3);
  assert.equal(log.cheers.length,1);
  assert.ok(log.cheers[0]-log.words[3].t<35);
  log.words.forEach(({t,traffic},i)=>{
    assert.equal(traffic,log.words[0].traffic);
    assert.ok(Math.abs(t-log.words[0].t-i*1000)<160);
  });
  const menu=()=>click(page.locator('.db-hud button'));
  const retry=()=>click(page.getByText('Jet znovu',{exact:true}));
  await page.evaluate(async ()=>{(await import('/js/audio.js')).setVolume(0);words.length=0;});
  await menu();await retry();await cue('3');await page.waitForTimeout(320);
  const muted=await page.evaluate(()=>({volume:level(),active:fans.size,
    same:bank===__atc.scene.getObjectByName('dubina-fans'),
    sameTraffic:JSON.stringify(initial)===JSON.stringify(trafficSnapshot()),
    roots:__atc.scene.getObjectsByProperty('name','dubina-fans').length}));
  console.log('Mute and reset',muted);
  assert.ok(muted.volume<.001 && muted.active===1 && muted.same && muted.sameTraffic && muted.roots===1);
  await menu();await page.waitForTimeout(290);
  assert.equal(await page.evaluate(()=>fans.size),0);
  await page.evaluate(async ()=>{(await import('/js/audio.js')).setVolume(.7);words.length=cheers.length=0;});
  await retry();await cue('go');
  assert.deepEqual(await page.evaluate(()=>words.map(w=>w.offset)),[0,1,2,3]);
  await page.waitForTimeout(4700);
  // Time-compress a legal synthetic middle, then let the actual game drive
  // through the radius and hand the view to the unfinished ghost.
  const parked=await page.evaluate(({x,z,heading})=>{
    const session=sessionForTest(),{game,world}=__atc,car=game.car;
    const a=car.x,b=car.z,c=car.y,y=world.surfaceY(x,z).y;
    let parked=false;
    for (let i=1;i<=1930;i++) {
      const k=i/1930;
      Object.assign(car,{x:a+(x-a)*k,z:b+(z-b)*k,y:c+(y-c)*k,heading,speed:0});
      session.updateTraffic(.05);
      session.update();
      if (i===900) parked=!bank.parent;
    }
    return parked;
  },gateAt(20));
  assert.ok(parked);
  await page.waitForTimeout(1500);
  await page.evaluate(()=>{__atc.game.car.speed=11;});
  await page.waitForTimeout(760);await shot('gate');
  await page.locator('.db-watch:visible').waitFor();
  await page.waitForTimeout(2100);await shot('spectators');
  const end=await page.evaluate(()=>{
    let people=0,tris=0,calls=0;
    bank.traverseVisible(o=>{
      if (o.isMesh) {calls++;tris+=Math.min(o.geometry.drawRange.count,o.geometry.index.count)*(o.count??1)/3;}
      if (o.isSkinnedMesh) people+=o.userData.racePeople ?? 0;
    });
    return {visible:bank.visible,people,tris,calls,cheers:cheers.length,at:bank.position.toArray(),fps:__atc.fps};
  });
  console.log('Spectating',end);
  assert.ok(end.visible && end.people===30 && end.cheers>=2 && end.calls<=5);
  assert.equal(end.at[0],FINISH.x);
  await page.waitForFunction(()=>cheers.length===3,null,{timeout:21000});
  assert.equal(await page.evaluate(()=>fans.size),1);
  assert.deepEqual(errors,[]);
} catch (error) {
  if (page && !page.isClosed()) console.log('Game status',await page.evaluate(()=>({
    state:window.__atc?.game?.mode,hidden:document.hidden,panel:document.body.dataset.panelOpen,
    title:document.querySelector('.db-count')?.outerHTML,body:document.body.innerText.slice(-620),
  })).catch(()=>null));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
