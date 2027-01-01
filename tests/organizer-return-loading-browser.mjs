// One offline WebGPU page. Exercise the real reload of a named free character
// after an all-in win. Hold the character catalogue long enough to see the map.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'vite';
import { FINISH } from '../server-city/races/course.js';
import { STATION_HOST } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors=[];
let server, browser, page, delayed=false;
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:844,height:390},hasTouch:true});
  page.on('pageerror',error=>errors.push(error.message));
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',async route=>{
    const request=route.request(), href=request.url();
    if (href===url+'fixture') return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
    if (href.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!href.startsWith(url) || href.includes('/local-assets/') || !['HEAD','GET'].includes(request.method()))
      return route.abort();
    if (href===url+'js/launch.js') await delay(600);
    if (href===url+'assets/people/manifest.json') {
      delayed=true;
      await delay(3500);
    }
    return route.continue();
  });
  await page.goto(url+'fixture');
  await page.evaluate(async station=>{
    const { startVisit, settleOrganizerBet, returnToWelcome }=await import('/js/welcome/return.js');
    const { markReveal }=await import('/js/race/organizer-reveal.js');
    const { freeSlot }=await import('/js/free-slots.js');
    const { welcomeState }=await import('/js/savegame.js');
    history.replaceState({},'','/hra');
    const freeId='f'.repeat(32), freeOwner=freeSlot(freeId);
    localStorage.setItem(freeOwner,JSON.stringify({v:3,money:2891,savedAt:10,played:147,look:'1-m06-m06',
      freeCharacter:{name:'Zkušební jezdec',realistic:true},pos:{...station,h:0},
      welcome:welcomeState({phase:'station',kuba:{outcome:'delivered',paid:true}})}));
    for (const key of ['atc-settings','atc-settings-mobile'])
      localStorage.setItem(key,JSON.stringify({v:2,graphicsApi:'webgpu',mouseLook:false,volume:0}));
    const visit={uid:null,mode:'single',freeroam:true,realistic:true,freeId,freeOwner};
    const choice={organizerBet:{stake:2891,mission:true}};
    if (!startVisit(visit,()=>true,choice)) throw Error('Invalid station checkpoint');
    if (settleOrganizerBet('win')?.balance!==5782 ||
        settleOrganizerBet('forfeit')?.outcome!=='win') throw Error('Invalid receipt');
    markReveal();
    window.continueRace=()=>returnToWelcome(true);
  },STATION_HOST);

  // Sample the loading UI before the game renderer exists. Check the samples
  // only after confirming the first in-world frame used the WebGPU device.
  await page.addInitScript(()=>{
    const samples=window.samples={landing:false,footer:false,roster:'',lens:false,menu:false};
    function visible(selector) {
      const el=document.querySelector(selector);
      return el?.checkVisibility({opacityProperty:true,visibilityProperty:true}) && el.getClientRects().length;
    }
    function sample() {
      samples.menu ||= !!document.querySelector('#atc-menu');
      if (document.documentElement?.classList.contains('db-returning')) {
        samples.landing ||= !!visible('#enter-overlay:not(.fp-loading) .load-title');
        samples.footer ||= !!(visible('#enter-label') && visible('#load-percent'));
        if (visible('#enter-overlay.fp-loading .menu-status'))
          samples.roster=document.querySelector('.menu-status').textContent;
      }
      if (!document.querySelector('#enter-overlay') && visible('.db-lens[role=status]') &&
          window.__atc?.graphicsApi==='webgpu') samples.lens=true;
      if (!samples.lens) requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.evaluate(()=>window.continueRace())]);
  await page.waitForFunction(()=>{
    if (document.querySelector('#enter-overlay.load-error')) throw Error(document.querySelector('#enter-label').textContent);
    return window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
      document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice &&
      __atc.career.welcomeReady() && !document.querySelector('#enter-overlay,.db-lens,.db-skip') && !__atc.input.suspended();
  },null,{timeout:210000});
  const state=await page.evaluate(async()=>{
    const { freeSlot }=await import('/js/free-slots.js');
    const saved=JSON.parse(localStorage.getItem(freeSlot('f'.repeat(32))));
    const { career, player, game, wallet, graphicsApi }=__atc;
    return {api:graphicsApi,samples:window.samples,money:wallet.money(),saved:saved.money,pos:player.pos,
      phase:career.kubaCampaign()?.phase,won:saved.welcome.next.won,completed:saved.welcome.next.completed,
      walking:!game.car && !player.inCar,clean:!history.state?.welcomeRace && !sessionStorage.getItem('atc-welcome-race') &&
        !sessionStorage.getItem('atc-dubina-reveal') && !document.documentElement.classList.contains('db-returning')};
  });
  console.log(state);
  assert.equal(state.api,'webgpu');
  assert.ok(delayed && state.samples.landing && state.samples.footer && state.samples.lens && !state.samples.menu);
  assert.match(state.samples.roster,/Načítám postavy · \d+ %/);
  assert.equal(state.money,5782);
  assert.equal(state.saved,5782);
  assert.equal(state.phase,'life');
  assert.ok(state.won && state.completed && state.walking && state.clean);
  assert.ok(Math.hypot(state.pos.x-FINISH.x,state.pos.z-FINISH.z)<10);
  // Isolate missing camera tiles without changing the live world's terrain.
  for (const method of ['tap','Escape']) {
    await page.evaluate(async()=>{
      const { markReveal, beginCityReveal }=await import('/js/race/organizer-reveal.js');
      const { camera, game, player, world }=__atc;
      markReveal();
      const shot=beginCityReveal({camera:camera.clone(),game,player,world:{walkY:(x,z)=>world.walkY(x,z)}});
      shot.compose();
      shot.update(.05);
    });
    const skip=page.locator('.db-skip');
    assert.ok(await skip.isVisible());
    if (method==='tap') await skip.tap();
    else await page.keyboard.press('Escape');
    assert.equal(await page.locator('.db-lens,.db-skip').count(),0);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS slow return to Lidl, visible progress and one payout');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
