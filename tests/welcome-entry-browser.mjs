// One local game page, with a disposable profile and all remote traffic blocked.
import { createServer } from 'vite';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { STATION_HOST } from '../js/welcome/station-meet.js';
import { PALAC } from '../js/welcome/kuba/route.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR, FULL, TOUCH, ROUTE, WATCH_FILM } = process.env;
const errors = [], loaded = new Set();
let page, server, browser, profile = {};
const activeGpu = () => page.evaluate(()=>window.__atc?.graphicsApi==='webgpu' &&
  !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device);
const shot = async name => {
  if (await page.evaluate(()=>!!window.__atc)) assert.ok(await activeGpu(),'WebGPU required for captures');
  if (CAPTURE_DIR) await page.screenshot({path:join(CAPTURE_DIR,name+'.jpg'),quality:90});
};
const old = JSON.stringify({v:3,money:77777,played:130,savedAt:10,pos:{x:-95668,z:-6192,h:1}});
const saved = () => page.evaluate(()=>JSON.parse(localStorage.getItem('atc-save-free-welcome')));
const checkOld = async () => assert.deepEqual(await page.evaluate(()=>[
  localStorage.getItem('atc-save-free'),localStorage.getItem('atc-save'),
  localStorage.getItem('atc-bag-free'),localStorage.getItem('atc-start'),localStorage.getItem('atc-look-free')]),
  [old,old,'[]','praha',null]);
const button = name => page.getByRole('button',{name,exact:true});
const chooseProfile = async () => {
  await page.locator('.atc-welcome:enabled').click({timeout:60000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:65000});
  await button('Eliška Nová').click();
};
const ready = async () => {
  await page.waitForFunction(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcome()?.revision,null,{timeout:150000});
  assert.ok(await activeGpu(),'WebGPU required for play');
};
const play = async () => {
  await chooseProfile();
  await page.locator('.fp-go').click();
  await ready();
};
try {
  if (CAPTURE_DIR) await mkdir(CAPTURE_DIR,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:5487,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:TOUCH ? {width:844,height:390} : {width:1280,height:720},
    hasTouch:!!TOUCH,isMobile:!!TOUCH});
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,500)); });
  page.on('console', m => {
    if (m.text().includes('[welcome') || m.type()==='error' && !m.text().startsWith('Failed to load resource'))
      console.log(m.text().slice(0,350));
  });
  page.on('response', r => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/js/welcome/') && path.endsWith('index.js') && r.ok()) loaded.add(path);
  });
  await page.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:profile});
    if (u.includes('/dubina-v1/')) return route.fulfill({json:{top:[],best:null},headers:{'Access-Control-Allow-Origin':'*'}});
    return u.startsWith(url) ? route.continue() : route.abort();
  });
  await page.addInitScript(old=>{
    if (sessionStorage.getItem('prepared')) return;
    sessionStorage.setItem('prepared','1');
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',season:'summer',weather:'clear',volume:0,v:2}));
    localStorage.setItem('atc-save-free',old);
    // Exercise the original local welcome address, now selected by name.
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,savedAt:1,look:'1-m01-m01',
      freeCharacter:{name:'Eliška Nová',initial:true},welcome:{v:1,phase:'film',revision:'first'}}));
    localStorage.setItem('atc-save',old);
    localStorage.setItem('atc-bag-free','[]');
    localStorage.setItem('atc-look','1-1-1');
    localStorage.setItem('atc-start','praha');
  },old);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:60000});
  await page.waitForTimeout(2400);
  await shot('menu');
  if (await page.locator('.atc-premium-entry').count()) {
    await page.locator('.atc-premium-entry').click();
    await page.locator('.atc-premium.atc-open').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.atc-premium.atc-open').waitFor({state:'hidden'});
  }
  await chooseProfile();
  await button('Začít v Pardubicích').waitFor();
  await page.keyboard.press('Escape');
  await checkOld();
  await play();
  console.log('mounted files', [...loaded]);
  assert.equal(await page.locator('.atc-premium-css, .atc-premium').count(),0);
  if ((await saved()).welcome.phase === 'film') {
    await page.keyboard.press('w');
    await page.keyboard.press('e');
    await page.waitForTimeout(1600);
    await shot('film');
    assert.ok(await page.evaluate(()=>document.body.classList.contains('story-cinema') &&
      !__atc.game.car && !__atc.player.boarding && !__atc.input.keys.size));
    if (WATCH_FILM) {
      const shots = ['kitchen','mason','street','terminal'];
      for (const scene of shots) {
        // The director can legitimately cut past a scene still in development.
        await page.waitForFunction(({shots,scene})=> {
          const film = document.querySelector('.welcome-film');
          return !film || shots.indexOf(film.dataset.shot)>=shots.indexOf(scene);
        },{shots,scene},{timeout:20000});
        if (!await page.locator('.welcome-film[data-shot="'+scene+'"]').count()) {
          console.log('skipped scene',scene);
          continue;
        }
        await page.waitForTimeout(750);
        console.log(scene,await page.evaluate(()=>__atc.fps));
        await shot(scene);
        if (scene==='terminal') {
          console.log('terminal vicinity',await page.evaluate(()=>{
            const {camera,traffic,parked} = __atc;
            const {x,z} = camera.position;
            return {x,z,cars:[...traffic.cars,...parked].filter(c=>Math.hypot(c.x-x,c.z-z)<8)
              .map(c=>[c.kind,c.x,c.z])};
          }));
          await page.waitForTimeout(1700);
          await shot('bus');
          await page.waitForTimeout(2750);
          await shot('arrival');
        }
      }
    } else if (TOUCH) await page.locator('.welcome-film button').tap();
    else await page.keyboard.press(process.env.SKIP || 'Space');
  }
  await page.waitForFunction(()=>__atc.career.welcome()?.phase==='explore' && __atc.career.welcome().elapsed>2,
    null,{timeout:process.env.WATCH_FILM ? 125000 : 30000});
  await shot('explore');
  const status = await page.evaluate(()=>{
    const {career,player,parked,wallet,game,fps,graphicsApi} = __atc;
    const car = parked.find(c=>c.kind==='golf4' && c.color===0x2061aa &&
      Math.hypot(c.x-player.pos.x,c.z-player.pos.z)<48);
    return {start:player.pos,mode:game.mode,story:career.activeStory(),realistic:career.live().choice.realistic,
      money:wallet.money(),phase:career.welcome().phase,car:car && [car.x,car.z],fps,graphicsApi,
      hud:getComputedStyle(document.getElementById('hud')).visibility};
  });
  console.log('handover',status);
  assert.equal(status.story,null);
  assert.ok(status.realistic && status.money===2500 && status.car && status.hud==='visible');
  assert.ok(Math.hypot(status.start.x-25,status.start.z+122)<2);
  if (loaded.has('/js/welcome/discovery/index.js')) assert.ok((await saved()).welcome.discovery.seen);
  await page.keyboard.press('m');
  await page.waitForFunction(()=>__atc.worldMap.open && document.body.dataset.panelOpen);
  const elapsed = () => page.evaluate(()=>__atc.career.welcome().elapsed);
  await page.waitForFunction(t=>__atc.worldMap.open && __atc.career.welcome().elapsed>t,await elapsed());
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!__atc.worldMap.open);
  await page.keyboard.press('p');
  await button('Mapy').click();
  await page.waitForFunction(()=>__atc.worldMap.open && !document.querySelector('.atc-phone-back.atc-open'));
  await page.keyboard.press('Escape');
  await checkOld();
  if (process.env.BOARD) {
    await page.keyboard.press('e');
    await page.waitForFunction(()=>__atc.game.car?.kind==='golf4' && __atc.game.car.color===0x2061aa);
    console.log('entered loan car');
  }
  if (ROUTE) {
    if (process.env.REALTIME) {
      const since = performance.now(), start = await elapsed();
      const samples = [];
      await page.exposeFunction('entryFps', fps=>samples.push(fps));
      await page.waitForFunction(()=>{
        window.entryFps(__atc.fps);
        return document.querySelector('.kb-banner');
      },null,{polling:1000,timeout:180000});
      console.log('real-time call', {seconds:(performance.now()-since)/1000,from:start,
        called:(await saved()).welcome.kuba.called,samples:samples.length,
        fps:samples.reduce((n,x)=>n+x,0)/samples.length});
    } else {
      // Advance only the disposable invitation timer. Drive real UI from here.
      await page.evaluate(()=>{ __atc.career.welcome().elapsed=119; });
      await page.locator('.kb-banner').waitFor();
    }
    await shot('call');
    assert.ok((await saved()).welcome.kuba.called>=120);
    if (ROUTE==='callback') {
      await page.waitForFunction(()=>__atc.career.welcome().kuba.outcome==='missed');
      await page.keyboard.press('p');
      await button('Zprávy').click();
      await button('Navigovat ke Kubovi').click();
    } else {
      if (TOUCH) await page.locator('.kb-banner .kb-yes').tap();
      else await page.keyboard.press('p');
      await page.locator('.kb-line').waitFor();
      await page.keyboard.press('e');
      assert.ok(await page.evaluate(()=>!__atc.player.boarding && !__atc.player.bike));
    }
    if (ROUTE.startsWith('mission') || ROUTE==='callback') {
      if (ROUTE!=='callback') await page.locator('.kb-line .kb-yes').click();
      assert.equal(await page.evaluate(()=>__atc.career.welcome().phase),'explore');
      if (await page.evaluate(()=>!!__atc.game.car)) {
        await page.keyboard.press('e');
        await page.waitForFunction(()=>!__atc.game.car && !__atc.player.exiting);
      }
      await page.evaluate(()=>{
        const {player,world,worldMap}=__atc;
        const {x,z}=worldMap.waypoint;
        Object.assign(player.pos,{x:x+1.6,z});
        player.y=world.walkY(x+1.6,z);
      });
      await button('Začít').click();
      await page.locator('.kb-trip').waitFor();
      const before = await saved();
      assert.equal(before.welcome.phase,'kuba');
      await page.reload({waitUntil:'domcontentloaded'});
      await play();
      assert.equal(await page.evaluate(()=>__atc.career.welcome().kuba.deadline),undefined);
      await page.locator('.kb-trip').waitFor({timeout:60000});
      assert.equal(await page.evaluate(()=>__atc.career.welcome().phase),'kuba');
      console.log('restored mission',await page.locator('.kb-trip').innerText());
      await shot('mission');
      await page.keyboard.press('p');
      await button('Kampaně').click();
      await button('Navigovat ke Kubovi').click();
      assert.deepEqual(await page.evaluate(()=>__atc.worldMap.waypoint),PALAC);
    } else {
      await page.locator('.kb-line .kb-no').click();
      assert.equal((await saved()).welcome.kuba.outcome,'declined');
      await page.keyboard.press('p');
      await button('Kampaně').click();
      await button('Navigovat ke Kubovi').waitFor();
      await button('Navigovat k pořadateli').click();
      assert.deepEqual(await page.evaluate(()=>__atc.worldMap.waypoint),STATION_HOST);
    }
    if (ROUTE==='finish' || ROUTE==='drive') {
      // Only shorten the walk. Approach the in-world host with the invitation
      // declined, then verify an unrelated race preserves the callback.
      if (await page.evaluate(()=>!!__atc.game.car)) {
        await page.keyboard.press('e');
        await page.waitForFunction(()=>!__atc.game.car && !__atc.player.exiting);
      }
      await page.evaluate(({x,z})=>{
        const {player,world}=__atc;
        Object.assign(player.pos,{x:x-1.6,z});
        player.y=world.walkY(player.pos.x,z);
      },STATION_HOST);
      await button('Oslovit').click();
      await button('Časovka, žebříček a přátelé').click();
      await page.locator('.db-music').waitFor({timeout:90000});
      await shot('radio');
      await page.locator('.db-input').first().fill('Test');
      await button('Start závodu').click();
      await page.locator('.db-hud').waitFor({timeout:150000});
      assert.ok(await page.evaluate(()=>!__atc.career.welcome()));
      if (ROUTE==='finish') {
        // Simulate the drive's successful callback. Do not generate any race time.
        await page.evaluate(async () => {
          const {returnToWelcome} = await import('/js/welcome/return.js');
          if (!returnToWelcome(true)) throw Error('Return failed');
        });
      } else {
        await page.keyboard.press('e');
        await page.getByRole('button',{name:'Zpět k nádraží'}).click();
      }
      await ready();
      assert.equal((await saved()).welcome.phase,'explore');
      assert.equal((await saved()).welcome.kuba.outcome,'declined');
      if (ROUTE==='finish') {
        await page.waitForFunction(()=>__atc.career.welcomeReady() && __atc.player.grounded);
        const {x,z} = await page.evaluate(()=>__atc.player.pos);
        assert.ok(Math.hypot(x-3455.1,z+1403.2)<3);
        console.log('returned at finish',x,z);
        await shot('finish');
      } else {
        await button('Oslovit').waitFor();
        console.log('returned to station',ROUTE);
      }
    }
    await checkOld();
    console.log('campaign', (await saved()).welcome.phase);
  }
  if (FULL) {
    const checkpoint = await page.evaluate(()=>{
      __atc.wallet.setMoney(1287);
      return __atc.career.saveWelcome();
    });
    assert.ok(checkpoint);
    const before = await saved();
    await page.reload({waitUntil:'domcontentloaded'});
    await chooseProfile();
    await button('Začít znovu v Pardubicích').click();
    await page.keyboard.press('Escape');
    assert.deepEqual(await saved(),before);
    await page.waitForTimeout(1100);
    await shot('continue');
    await play();
    assert.ok(await page.evaluate(phase=>__atc.wallet.money()===1287 && __atc.career.welcome().phase===phase,
      before.welcome.phase));
    await checkOld();
    console.log('resumed', (await saved()).welcome.phase);
  }
  if (process.env.RESTART) {
    const before = await saved();
    await page.reload({waitUntil:'domcontentloaded'});
    await chooseProfile();
    await button('Začít znovu v Pardubicích').click();
    await button('Potvrdit nový začátek').click();
    await ready();
    await page.locator('.welcome-film').waitFor({timeout:150000});
    assert.notEqual((await saved()).welcome.revision,before.welcome.revision);
    await page.keyboard.press('Space');
    await page.waitForFunction(()=>__atc.career.welcome()?.phase==='explore');
    const fresh = await saved();
    assert.equal(fresh.money,2500);
    assert.deepEqual(fresh.welcome.kuba,{});
    assert.deepEqual(fresh.welcome.next,{});
    await checkOld();
    console.log('confirmed new game and space skip');
  }
  if (process.env.LINKS) {
    const before = await saved();
    await page.goto(url+'?region=mahe',{waitUntil:'domcontentloaded'});
    await page.locator('.atc-welcome').waitFor();
    assert.equal(await page.locator('.atc-premium-entry').count(),0);
    profile = {uid:'fake',saves:{},character:{name:'Test'}};
    await page.goto(url+'#dubina',{waitUntil:'domcontentloaded'});
    await page.locator('.db-music').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.atc-account.signed').waitFor();
    assert.equal((await saved()).welcome.revision,before.welcome.revision);
    profile = {};
    await page.evaluate(async () => (await import('/js/account.js')).restoreAccount());
    await page.locator('.atc-account:not(.signed)').waitFor();
    assert.deepEqual(await saved(),before);
    await page.goto(url+'?region=cz#kampan',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__atc?.career?.activeStory() && !location.hash);
    assert.equal(await page.evaluate(()=>__atc.career.welcome()),null);
    assert.deepEqual(await saved(),before);
    await checkOld();
    console.log('standalone links, region and profile switch verified');
  }
  assert.deepEqual(errors,[]);
} catch (error) {
  console.log(await page?.evaluate(()=>document.body.innerText.slice(0,380)).catch(()=>null));
  await shot('failure').catch(()=>{});
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
