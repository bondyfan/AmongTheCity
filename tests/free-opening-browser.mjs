// One disposable browser page. Only the local client and its assets are reachable.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { shots } from '../js/welcome/film/cut.js';
import { START_PLACES } from '../js/config.js';
import { STATION_HOST as host } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const {CASE:scenario='first', CAPTURE_DIR:dir} = process.env;
const touch = scenario==='mobile';
const old = {v:3,money:77777,played:130,savedAt:10,pos:{x:-95675,z:-6194,h:1}};
const local = {...old,money:4281,welcome:{v:1,revision:'local',phase:'kuba',elapsed:124,
  discovery:{seen:true},kuba:{called:120,deadline:304},next:{}}};
const errors=[], report=[];
let page, server, browser, profile = {};
const log = entry=>{ report.push(entry); console.log(entry); };
const button = name=>page.getByRole('button',{name,exact:true});
const hit = async name=>touch ? button(name).tap() : button(name).click();
const menu = ()=>page.locator('.atc-mode.free:enabled').waitFor({timeout:90000});
const gpu = async ()=>{
  await page.waitForFunction(()=>{
    const canvas = document.getElementById('atc-webgpu');
    return window.__atc?.graphicsApi==='webgpu' && canvas?.width && canvas.height && canvas.getClientRects().length;
  },null,{timeout:150000});
};
const snap = async name=>{
  if (!dir) return;
  await gpu();
  await page.screenshot({path:join(dir,name+'.jpg'),quality:88});
};
const saves = ()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)
  .filter(([k])=>/atc-(save|bag|look|start)/.test(k))));
async function film(mode,skip) {
  await gpu();
  await page.locator('.welcome-film[data-shot="arrival"]').waitFor({timeout:120000});
  await page.waitForFunction(()=>window.openingSound?.peak>.0001,null,{timeout:5500});
  const sound = await page.evaluate(()=>window.openingSound);
  assert.ok(sound.duration>39 && sound.running && sound.peak>.0001 && sound.gain>0);
  assert.ok(await page.evaluate(mode=>__atc.career.freeOpening()===mode &&
    !__atc.career.welcome() && !document.getElementById('enter-overlay') &&
    document.body.classList.contains('story-cinema'),mode));
  log({mode,api:await page.evaluate(()=>__atc.graphicsApi),sound});
  await page.waitForTimeout(650);
  await snap(mode);
  if (skip) {
    if (touch) await hit('Přeskočit film');
    else await page.keyboard.press(skip);
  } else {
    for (const {name} of shots.slice(1)) {
      await page.locator('.welcome-film[data-shot="'+name+'"]').waitFor({timeout:18000});
      await page.waitForTimeout(550);
      await snap(name);
    }
    log({shots:shots.map(s=>s.name)});
  }
  if (mode==='replay') return menu();
  await page.waitForFunction(()=>!document.querySelector('.welcome-film') &&
    !document.body.classList.contains('story-cinema') && localStorage.getItem('atc-save-free'));
}
async function playing(city,realistic) {
  await gpu();
  await page.waitForFunction(()=>__atc.game.mode==='play' && !document.querySelector('#enter-overlay') &&
    __atc.career.welcomeReady(),null,{timeout:150000});
  const result = await page.evaluate(()=>{
    const {career,player,parked,graphicsApi,wallet,fps} = __atc;
    return {api:graphicsApi,opening:career.freeOpening(),story:career.activeStory(),welcome:career.welcome(),meet:career.freeMeet(),
      realistic:career.live().choice.realistic,money:wallet.money(),pos:player.pos,fps,
      car:parked.some(c=>c.kind==='golf4' && c.color===0x2061aa && Math.hypot(c.x-player.pos.x,c.z-player.pos.z)<48),
      film:!!document.querySelector('.welcome-film'),hud:getComputedStyle(document.getElementById('hud')).visibility};
  });
  log(result);
  assert.equal(result.api,'webgpu');
  assert.equal(result.realistic,realistic);
  assert.equal(result.meet,city.id==='pardubice' || city===host);
  assert.ok(!result.film && !result.story && !result.welcome && result.hud==='visible');
  assert.ok(Math.hypot(result.pos.x-city.x,result.pos.z-city.z)<3);
  return result;
}

// Walk the service road with the game's analogue input. Never move a model
// or invoke a race handler directly. Stop at the grid without posting a time.
async function visitOrganizer() {
  await page.waitForFunction(()=>__atc.career.debug.marks.some(m=>m.label?.includes('pořadatel')));
  await page.keyboard.down('Shift');
  try {
    const walk=await page.evaluate(async host=>{
      const {player,input:{touch}}=__atc;
      try {
        for (const point of [{x:25,z:-130},{x:110,z:-130},{x:110,z:-81},{x:115,z:-76},{x:135,z:-76},host]) {
          let last=performance.now(), nearest=Infinity;
          while (true) {
            const dx=point.x-player.pos.x, dz=point.z-player.pos.z, d=Math.hypot(dx,dz);
            if (d<(point===host ? 2 : 1)) break;
            if (d<nearest-.3) { nearest=d; last=performance.now(); }
            if (performance.now()-last>4500) return {stuck:point,pos:player.pos};
            const yaw=__atc.cam().camYaw,c=Math.cos(yaw),s=Math.sin(yaw);
            Object.assign(touch,{active:true,mx:(dx*c-dz*s)/d,mz:(dx*s+dz*c)/d});
            await new Promise(requestAnimationFrame);
          }
        }
        return {pos:player.pos,host:__atc.scene.getObjectByName('dubina-organizer')?.position.toArray()};
      } finally { touch.active=false; }
    },host);
    log(walk);
    assert.ok(walk.host);
  } finally { await page.keyboard.up('Shift'); }
  await button('Oslovit').waitFor();
  await snap('organizer');
  await hit('Oslovit');
  await hit('Časovka, žebříček a přátelé');
  await page.locator('.db-input').fill('TestStart');
  await page.getByText('Autorádio',{exact:true}).click();
  await snap('race');
  await hit('Start závodu');
  await page.waitForFunction(()=>document.querySelector('.db-count')?.dataset.cue==='3',null,{timeout:50000});
  await snap('grid');
  const saved=await saves();
  assert.ok(!saved['atc-save-free-welcome']);
  await page.waitForTimeout(4300);
  await page.keyboard.press('e');
  await hit('Zpět k nádraží');
  await page.waitForLoadState('domcontentloaded');
  await playing(host,true);
  await button('Oslovit').waitFor();
  assert.equal((await saves())['atc-save-free'],saved['atc-save-free']);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('atc-welcome-race')),null);
}

try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:5438,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page=await browser.newPage({viewport:touch ? {width:844,height:390} : {width:1280,height:720},
    serviceWorkers:'block',isMobile:touch,hasTouch:touch});
  await page.routeWebSocket('**/*',ws=>ws.close());
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,400));});
  page.on('console',m=>{ if (/\[welcome|WebGPU:/.test(m.text())) console.log(m.text().slice(0,280)); });
  let audioRequests=0;
  await page.route('**/*',async r=>{
    const u=r.request().url();
    if (scenario==='audio' && u.startsWith(url+'js/welcome/film/mesto.mp3')) {
      audioRequests++;
      await new Promise(resolve=>setTimeout(resolve,3700));
    }
    if (u===url+'account/profile') return r.fulfill({json:profile});
    if (u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(({old,local,scenario})=>{
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',season:'summer',weather:'clear',volume:.6,v:2}));
    if (!sessionStorage.prepared) {
      sessionStorage.prepared='yes';
      if (scenario!=='custom' && scenario!=='race') localStorage.setItem('atc-save',JSON.stringify(old));
      if (scenario==='return') {
        localStorage.setItem('atc-save-free',JSON.stringify(old));
        localStorage.setItem('atc-save-free-welcome',JSON.stringify(local));
        localStorage.setItem('atc-start','praha');
        localStorage.setItem('atc-look-free','1-m06-m06');
        localStorage.setItem('atc-bag-free','[]');
      }
    }
    // Measure the actual decoded film signal before browser output muting.
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      if (Math.abs(this.buffer?.duration-40.5)<.065 && window.openingSound) {
        window.openingSound.offset ??= args[1] ?? 0;
      }
      return start.apply(this,args);
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(dest,...args) {
      const result = connect.call(this,dest,...args);
      if (this instanceof AudioBufferSourceNode && this.buffer?.duration>39 && this.buffer.duration<42 &&
          dest instanceof GainNode && !window.openingSound) {
        const probe = this.context.createAnalyser();
        connect.call(this,probe);
        const samples = new Float32Array(512);
        const sound = window.openingSound = {duration:this.buffer.duration,peak:0};
        const tick=setInterval(()=>{
          probe.getFloatTimeDomainData(samples);
          sound.peak=Math.max(sound.peak,...samples);
          sound.running=this.context.state==='running';
          sound.gain=dest.gain.value;
          if (sound.peak>.0001) clearInterval(tick);
        },55);
        this.addEventListener('ended',()=>clearInterval(tick),{once:true});
      }
      return result;
    };
  },{old,local,scenario});
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await menu();
  const [station,prague] = START_PLACES;
  if (scenario==='audio') {
    assert.equal(audioRequests,0);
    await hit('Volná hra');
    await film('start','Escape');
    assert.equal(audioRequests,1);
    assert.ok(await page.evaluate(()=>window.openingSound.offset<.12));
    await playing(station,true);
  } else if (scenario==='race') {
    await hit('Volná hra');
    await film('start');
    assert.ok((await playing(station,true)).car);
    await snap('free');
    await visitOrganizer();
  } else if (scenario==='custom') {
    await hit('Město a pravidla');
    assert.equal(await page.locator('.atc-cities input').isChecked(),true);
    assert.match(await page.locator('#atc-rules-note').textContent(),/10 %/);
    await page.locator('.atc-cities input').uncheck();
    await hit('Pardubice');
    await film('start','Space');
    await playing(station,false);
    const before=await saves();
    await page.reload({waitUntil:'domcontentloaded'});
    await menu();
    await hit('Nová volná hra');
    assert.equal(await page.locator('.atc-cities input').isChecked(),true);
    await hit('Brno');
    await button('Smazat a začít znovu').waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(await saves(),before);
    await hit('Hrát zdarma');
    await gpu();
    await page.locator('.welcome-film[data-shot="arrival"]').waitFor({timeout:90000});
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>__atc.career.welcome()?.phase==='explore');
    assert.equal((await saves())['atc-save-free'],before['atc-save-free']);
    assert.equal(await page.evaluate(()=>__atc.career.live().choice.realistic),true);
    log({customRules:false,resetCancelled:true,welcomePhase:'explore'});
  } else if (scenario==='links') {
    const before=await saves();
    await page.goto(url+'?region=mahe',{waitUntil:'domcontentloaded'});
    await menu();
    assert.equal(await button('Hrát zdarma').count(),0);
    await hit('Volná hra');
    await page.locator('.atc-resume-position').waitFor();
    assert.equal(await button('Přehrát filmový úvod').count(),0);
    await page.keyboard.press('Escape');
    await page.goto(url+'#dubina',{waitUntil:'domcontentloaded'});
    await page.locator('.db-music').waitFor();
    await page.keyboard.press('Escape');
    await menu();
    await page.evaluate(()=>localStorage.setItem('atc-look','1-m01-m01'));
    await page.goto(url+'?region=cz#kampan',{waitUntil:'domcontentloaded'});
    await gpu();
    await page.waitForFunction(()=>__atc.career.activeStory() && !location.hash);
    assert.ok(await page.evaluate(()=>!__atc.career.welcome() && !__atc.career.freeOpening() &&
      !__atc.career.freeMeet() && !document.querySelector('.welcome-film')));
    assert.equal((await saves())['atc-save-free'],before['atc-save-free']);
    log({mahe:true,dubina:true,campaign:await page.evaluate(()=>__atc.career.activeStory()),api:'webgpu'});
  } else if (scenario==='first' || touch) {
    await hit('Volná hra');
    await film('start',touch ? 'tap' : null);
    await page.waitForTimeout(1200);
    const result = await playing(station,true);
    assert.ok(result.car && result.money===2500);
    await snap('free');
    const before = await saves();
    assert.equal(before['atc-save'],JSON.stringify(old));
    assert.ok(!before['atc-save-free-welcome'] && !JSON.parse(before['atc-save-free']).welcome);
    if (!touch) {
      await page.keyboard.press('e');
      await page.waitForFunction(()=>__atc.game.car?.color===0x2061aa);
    }
    await page.reload({waitUntil:'domcontentloaded'});
    await menu();
    await hit('Volná hra');
    await hit('Přehrát filmový úvod');
    await film('replay',touch ? 'tap' : 'Escape');
    assert.deepEqual(await saves(),before);
    await hit('Volná hra');
    await hit(touch ? prague.name : 'Pardubice');
    const continued=await playing(touch ? prague : station,true);
    assert.equal(continued.opening,null);
    assert.equal((await saves())['atc-save-free'],before['atc-save-free']);
  } else if (scenario==='return') {
    const before = await saves();
    await hit('Volná hra');
    await button('Vítej v Pardubicích').waitFor();
    assert.match(await button('Vítej v Pardubicích').textContent(),/Pokračovat/);
    await page.keyboard.press('Escape');
    await hit('Volná hra');
    profile={uid:'test',character:{name:'Test'},saves:{}};
    await page.evaluate(async ()=>(await import('/js/account.js')).restoreAccount());
    await hit('Pardubice');
    await button('Město a pravidla').waitFor();
    assert.deepEqual(await saves(),before);
    log({profileChanged:true,previousSavesIntact:true});
    profile={};
    await page.evaluate(async ()=>(await import('/js/account.js')).restoreAccount());
    await hit('Volná hra');
    await hit('Přehrát filmový úvod');
    await film('replay');
    assert.deepEqual(await saves(),before);
    await hit('Volná hra');
    await hit(prague.name);
    const resumed=await playing(old.pos,true);
    assert.equal(resumed.money,old.money);
    assert.equal(resumed.opening,null);
    assert.deepEqual(await saves(),before);
  } else throw Error('Unknown scenario');
  assert.deepEqual(errors,[]);
  log({scenario,passed:true});
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  if (dir) await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2));
}
