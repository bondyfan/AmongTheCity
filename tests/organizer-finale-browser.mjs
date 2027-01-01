// Run from the repository under atc-heavy. One disposable offline WebGPU
// world at the finish. Receipts and crossings are fixtures, no race uploads.
import { createServer } from 'vite';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { FINISH } from '../server-city/races/course.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const output=process.env.CAPTURE_DIR;
let server, browser, page;
const failures=[];
const button=name=>page.getByRole('button',{name,exact:true});
async function checkApi(){
  assert.ok(await page.evaluate(()=>__atc.graphicsApi==='webgpu' && !__atc.net &&
    document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice));
}
async function shot(name) {
  await checkApi();
  if (output) await page.screenshot({path:join(output,name+'.jpg'),quality:90});
}
async function seek(seconds,name) {
  await page.evaluate(t=>window.advance(t),seconds);
  await page.waitForFunction(()=>window.drawCount>=3);
  if (name) await shot(name);
}
async function open(outcome,mission,balance,stake) {
  await page.evaluate(args=>window.begin(...args),[outcome,mission,balance,stake]);
}
try {
  if (output) await mkdir(output,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5672,strictPort:true,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'fixture-after-camera',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code.replace('if (cityReveal && visibleSeconds)',
        'window.testFilm?.(camera); if (cityReveal && visibleSeconds)');
      if (id.endsWith('/js/launch.js')) return code.replace('let choice = arrivalChoice();',
        "let choice={mode:'single',start:null,freeroam:true,realistic:false};");
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1176,height:672},hasTouch:true});
  page.on('pageerror',error=>{failures.push(error.message); console.error(error.message);});
  page.on('console',m=>{ if (/\[Dubina\]|GPUValidationError|TypeError|ReferenceError/.test(m.text())) {
    console.error(m.text().slice(0,420)); failures.push(m.text().slice(0,180));
  }});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request();
    if (req.url().startsWith(url+'account/')) return route.fulfill({json:{}});
    if (req.url().startsWith(url) && ['HEAD','GET'].includes(req.method())) return route.continue();
    return route.abort();
  });
  await page.addInitScript(f=>{
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2891,played:147,savedAt:10,tod:.50,
      pos:{x:f.x,z:f.z,h:-.83},look:'1-m06-m06'}));
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',graphicsApi:'webgpu',mouseLook:false,
      season:'summer',weather:'clear',volume:.5,v:2}));
  },FINISH);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.keyboard.press('Shift');
  await page.waitForFunction(()=>window.__atc?.game.mode==='play' && __atc.graphicsApi==='webgpu' &&
    !document.getElementById('enter-overlay'),null,{timeout:180000});
  await checkApi();
  console.log('Active WebGPU',await page.evaluate(()=>__atc.player.pos));
  await page.evaluate(async f=>{
    const {scene,world,game,player,vehicles,camera}=__atc;
    if (Math.hypot(player.pos.x-f.x,player.pos.z-f.z)>10) throw Error('Not at Lidl');
    const {createOrganizerFinale,beginCityReveal}=await import('/js/race/organizer-finale.js');
    const {raceWorld}=await import('/js/race/world.js');
    const {audioGraph,initAudio,setVolume}=await import('/js/audio.js');
    const {getSettings}=await import('/js/settings.js');
    window.mix=(level,speak)=>{
      Object.assign(getSettings(),{volume:level,chatVoice:speak});
      setVolume(level);
      sound.length=0;
    };
    initAudio();
    const h=-.83;
    const add=(name,r,z,color)=>vehicles.add(name,f.x+Math.sin(h)*z+Math.cos(h)*r,
      f.z+Math.cos(h)*z-Math.sin(h)*r,h,color);
    const playerCar=add('octavia',.3,7.92,0x2061aa), rivalCar=add('bmw',2.93,10,0x00a494);
    player.setInCar(playerCar);
    game.car=playerCar;
    const gate=raceWorld(scene,world);
    gate(playerCar);
    let film,clock=0;
    window.actions=[];
    window.sound=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(at,offset,duration) {
      if (this.buffer && (Math.abs(this.buffer.duration-6)<.07 || Math.abs(this.buffer.duration-.17)<.001))
        window.sound.push([this.buffer.duration,offset,duration,audioGraph()?.dry.gain.value]);
      return start.apply(this,arguments);
    };
    window.begin=(outcome,mission,balance,stake)=>{
      film?.dispose();
      clock=0;
      const delta=outcome==='win' ? stake : outcome==='loss' ? -stake : 0;
      const result=outcome ? {outcome,mission,balance,stake,delta} : null;
      film=createOrganizerFinale({scene,world,camera,game,playerCar,rivalCar,result,
        onRetry:a=>{actions.push(['retry',a]);return !!window.accept;},
        onContinue:()=>{actions.push('continue');return !!window.accept;},
        onLeave:()=>{actions.push('leave');return true;}});
    };
    window.testFilm=view=>{film?.compose(view);window.drawCount++;};
    window.advance=seconds=>{
      while (clock<seconds-.00001) {
        const dt=Math.min(.04,seconds-clock);
        film.update(dt);
        clock+=dt;
      }
      window.drawCount=0;
    };
    window.clean=()=>{film?.dispose(); film?.dispose(); film=null;};
    window.reveal=()=>{
      window.clean();
      player.setInCar(null);
      game.car=null;
      gate(null);
      vehicles.remove(playerCar);
      vehicles.remove(rivalCar);
      player.pos.x=f.x; player.pos.z=f.z;
      const args={scene,world,camera,game,player};
      film=beginCityReveal(args);
      if (!film) throw Error('Missing reveal');
      window.again=()=>beginCityReveal(args);
      clock=0;
      window.drawCount=0;
    };
    window.finished=()=>film.done;
  },FINISH);
  await page.waitForTimeout(600);
  const cdp=await page.context().newCDPSession(page);
  async function memory() {
    await cdp.send('HeapProfiler.collectGarbage');
    const {usedSize}=await cdp.send('Runtime.getHeapUsage');
    const {nodes,jsEventListeners}=await cdp.send('Memory.getDOMCounters');
    return {megabytes:Math.round(usedSize/1048576),nodes,jsEventListeners};
  }
  console.log('Before',await memory());
  await open('loss',true,0,2891);
  await shot('loss');
  await button('Hrát znovu').tap();
  assert.deepEqual(await page.evaluate(()=>actions),[]);
  await page.keyboard.press('Escape');
  await button('Hrát znovu').tap();
  await button('Jet bez sázky').tap();
  assert.deepEqual(await page.evaluate(()=>actions.splice(0)),[['retry',0]]);
  await open('loss',false,7843,137);
  await button('Nová sázka').tap();
  const field=page.locator('.db-receipt input'),confirm=page.locator('.db-receipt .db-primary');
  assert.equal(await field.inputValue(),'');
  for (const invalid of ['0','5.2','1e2','-1','7844']) {
    await field.fill(invalid);
    assert.ok(await confirm.isDisabled());
  }
  await field.fill('53');
  await confirm.tap();
  assert.deepEqual(await page.evaluate(()=>actions.splice(0)),[['retry',53]]);
  await button('Vsadit vše').tap();
  await confirm.tap();
  assert.deepEqual(await page.evaluate(()=>actions.splice(0)),[['retry',7843]]);
  await page.keyboard.press('Escape');
  await page.mouse.move(500,350); await page.mouse.down();
  await page.mouse.move(5,5); await page.mouse.up();
  assert.ok(await button('Nová sázka').isVisible());
  await page.evaluate(()=>{
    const root=document.querySelector('.db-receipt');
    for (const [type,pointerId] of [['pointerdown',1],['pointerup',2],['click',2],
      ['pointerdown',3],['pointercancel',3],['pointerup',3],['click',3]])
      root.dispatchEvent(new PointerEvent(type,{pointerId,clientX:5,clientY:5,bubbles:true}));
  });
  assert.ok(await button('Nová sázka').isVisible());
  await page.mouse.click(5,5);
  assert.deepEqual(await page.evaluate(()=>actions.splice(0)),['leave']);
  for (const state of ['cancel',null,'draw','forfeit']) {
    await open(state,true,100,100);
    assert.equal(await page.locator('.db-receipt .mission-pass').count(),0);
    assert.equal(await page.locator('.db-receipt h2').textContent(),
      state==='draw' ? 'Remíza' : state==='forfeit' ? 'Mise nesplněna' : 'Technická chyba');
  }
  await open('win',true,5782,2891);
  await seek(.48,'finish');
  await seek(1.95,'applause');
  await seek(3.35,'host');
  await seek(5.47,'offer');
  await seek(6.51,'exchange');
  assert.equal(await page.evaluate(()=>__atc.player.mesh.visible),false);
  await seek(7.13,'received');
  await seek(7.93,'winner');
  await seek(8.42);
  await page.waitForTimeout(1000);
  await shot('receipt');
  assert.match(await page.locator('.db-receipt .mp-amount').textContent(),/^\+2\s891\sKč$/);
  assert.match(await page.locator('.db-receipt .mp-guide').textContent(),/Kampaně/);
  assert.match(await page.locator('.db-reckoning').innerText(),/5\s782/);
  const played=await page.evaluate(()=>sound);
  console.log('Voice',played.filter(a=>a[0]>5),'claps',played.filter(a=>a[0]<.2).length);
  assert.ok(played.some(a=>a[0]>5) && played.some(a=>a[0]<.2));
  await button('Pokračovat ve městě').click();
  await seek(9.6);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('atc-dubina-reveal')),null);
  await page.evaluate(()=>window.clean());
  console.log('After first cleanup',await memory());
  await page.evaluate(()=>mix(0,true));
  await open('win',true,700,350);
  await seek(6.53);
  assert.deepEqual(await page.evaluate(()=>sound),[]);
  assert.match(await page.locator('.db-line').innerText(),/slíbil/);
  await page.evaluate(()=>mix(.45,false));
  await open('win',true,700,350);
  await seek(5.32);
  assert.ok(await page.evaluate(()=>sound.length && sound.every(([duration])=>duration<.2)));
  await page.evaluate(()=>mix(.5,true));
  await page.emulateMedia({reducedMotion:'reduce'});
  // The game deliberately suspends drawing in portrait on touch devices.
  await page.setViewportSize({width:390,height:844});
  await page.locator('#atc-rotate[open]').waitFor();
  await page.setViewportSize({width:844,height:390});
  await page.locator('#atc-rotate[open]').waitFor({state:'hidden'});
  await open('win',true,0,0);
  await seek(5.7,'no-stake');
  assert.ok(!await page.evaluate(()=>__atc.scene.getObjectByName('dubina-envelope')!=null));
  assert.match(await page.locator('.db-line').innerText(),/Dobrá jízda/);
  assert.ok(await page.evaluate(()=>sound.some(([duration,offset])=>duration>5 && offset>=4.69)));
  await button('Přeskočit').tap();
  await shot('phone');
  assert.equal(await page.locator('.db-receipt .mp-amount').count(),0);
  assert.equal(await page.locator('.db-receipt .mp-title').textContent(),'Mise splněna');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.setViewportSize({width:1176,height:672});
  await page.evaluate(()=>window.clean());
  console.log('After four wins',await memory());
  await open('win',false,307,47);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.db-receipt .mission-pass').count(),0);
  await page.evaluate(()=>window.accept=true);
  await button('Pokračovat ve městě').tap();
  await seek(.44,'rise');
  await seek(1.2);
  await page.evaluate(()=>window.reveal());
  await seek(0);
  await seek(1.06,'reveal');
  await seek(3.2,'unlocked');
  assert.ok(await page.evaluate(()=>finished()));
  assert.equal(await page.evaluate(()=>again()),null);
  await page.evaluate(()=>window.clean());
  assert.equal(await page.locator('.db-receipt,.db-ceremony,.db-lens,.db-skip').count(),0);
  assert.ok(await page.evaluate(()=>!__atc.scene.getObjectByName('dubina-ceremony') &&
    !sessionStorage.getItem('atc-dubina-reveal') && !document.body.dataset.panelOpen));
  console.log('Final cleanup',await memory());
  assert.deepEqual(failures,[]);
  console.log('PASS');
} catch (error) {
  console.error('Page',await page?.evaluate(()=>document.body.innerText.slice(-460)).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
