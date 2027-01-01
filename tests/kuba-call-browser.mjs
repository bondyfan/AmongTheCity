// One offline, disposable save. Set TOUCH=1 to cover tap, drag and rotation.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { lines } from '../js/welcome/kuba/dialogue.js';
import { FARE, PALAC, PAVEMENT } from '../js/welcome/kuba/route.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const touch = !!process.env.TOUCH;
const viewport = touch ? {width:844,height:390} : {width:1160,height:680};
const errors = [];
let server, browser, page;
const press = key => page.keyboard.press(key);
const hit = control => touch ? control.tap() : control.click();
const button = name => page.getByRole('button',{name,exact:true});
const phone = () => page.locator('.atc-phone-back.atc-open .kb-line');
const wait = (fn,arg) => page.waitForFunction(fn,arg,{timeout:25000});

async function ring() {
  // Only reset invitation metadata in this throwaway save.
  await page.evaluate(()=>{
    const state = __atc.career.kubaCampaign();
    delete state.kuba.called;
    delete state.kuba.outcome;
    state.elapsed = 120;
  });
  await page.locator('.kb-banner').waitFor();
}

async function callback() {
  await ring();
  await hit(page.locator('.kb-banner .kb-yes'));
  await phone().waitFor();
}

async function checkChoices() {
  assert.ok(await phone().evaluate(el=>{
    const buttons = el.querySelectorAll('.kb-action');
    return buttons.length===2 && [...buttons].every(button=>{
      const {x,y,width,height} = button.getBoundingClientRect();
      return height>=44 && document.elementFromPoint(x+width/2,y+height/2)===button;
    });
  }), 'Both choices must stay within reach throughout the dialogue');
}

async function checkPickup() {
  assert.equal(await page.evaluate(()=>__atc.career.kubaCampaign().phase),'explore');
  assert.deepEqual(await page.evaluate(()=>__atc.worldMap.waypoint),PAVEMENT);
  await page.evaluate(({x,z})=>{
    const {player,world}=__atc;
    Object.assign(player.pos,{x:x+1.6,z});
    player.y=world.walkY(x+1.6,z);
  },PAVEMENT);
  await hit(button('Začít'));
  await wait(()=>__atc.career.kubaCampaign().phase==='kuba' && document.querySelector('.kb-trip'));
  assert.equal(await phone().count(),0);
  assert.deepEqual(await page.evaluate(()=>__atc.worldMap.waypoint),PALAC);
  await wait(()=>__atc.worldMap.markers.some(m=>m.label==='Kuba · vyzvednutí'));
}

try {
  server = await createServer({server:{host:'127.0.0.1',port:5514,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport,hasTouch:touch,isMobile:touch});
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.message);});
  page.on('console',m=>{ if (/\[welcome\]|GPUValidationError/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req = route.request(), path = req.url();
    if (path.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!path.startsWith(url) || path.includes('/local-assets/') || !['HEAD','GET'].includes(req.method()))
      return route.abort();
    return route.continue();
  });
  await page.addInitScript(()=>{
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',season:'summer',weather:'clear',
        volume:.5,chatVoice:true,v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:70,savedAt:10,
      freeCharacter:{name:'Zkušební řidič',realistic:true},
      pos:{x:25,z:-122,h:1},look:'1-m01-m01',welcome:{v:1,phase:'explore',elapsed:70}}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await hit(page.locator('.atc-welcome:enabled'));
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  await hit(button('Pokračovat, kde jsem skončil'));
  console.log('Loading disposable campaign');
  await page.waitForFunction(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),null,{timeout:180000});
  assert.ok(await page.evaluate(()=>__atc.graphicsApi==='webgpu' &&
    !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device),'WebGPU required');
  console.log('WebGPU active',viewport);
  await page.evaluate(async()=>{
    const {cachedSound} = await import('/js/audio.js');
    const {isSpeaking} = await import('/js/welcome/kuba/speech.js');
    window.speaking = isSpeaking;
    // Observe actual starts, independently of preloading and caption fallback.
    const start = AudioBufferSourceNode.prototype.start;
    window.voices = [];
    AudioBufferSourceNode.prototype.start = function(...args) {
      start.apply(this,args);
      for (const id of ['call','callback','declined','accepted']) {
        if (this.buffer && this.buffer===cachedSound('dubina/mise/'+id)) voices.push(id);
      }
    };
  });

  await ring();
  await hit(page.locator('.kb-banner .kb-no'));
  assert.deepEqual(await page.evaluate(()=>[speaking(),voices]),[false,[]]);
  await ring();
  await page.evaluate(()=>{ __atc.career.kubaCampaign().elapsed += 13; });
  await wait(()=>__atc.career.kubaCampaign().kuba.outcome==='missed');
  assert.deepEqual(await page.evaluate(()=>[speaking(),voices]),[false,[]]);
  await callback();
  await wait(()=>voices.includes('call'));
  await press('Escape');
  assert.deepEqual(await page.evaluate(()=>[speaking(),voices]),[false,['call']]);
  console.log('Unanswered call, missed call and Escape OK');

  await page.evaluate(async()=>{ (await import('/js/settings.js')).getSettings().chatVoice=false; });
  await callback();
  await wait(text=>document.querySelector('.kb-words')?.textContent===text,lines.call[1][2]);
  const {x,y} = await phone().locator('.kb-words').boundingBox();
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    for (const [type,touchPoints] of [['touchStart',[{x:x+10,y:y+5}]],['touchMove',[{x:6,y:6}]],['touchEnd',[]]])
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await cdp.detach();
  } else {
    await page.mouse.move(x+10,y+5);
    await page.mouse.down();
    await page.mouse.move(6,6);
    await page.mouse.up();
  }
  assert.ok(await phone().isVisible());
  if (touch) await page.touchscreen.tap(6,6);
  else await page.mouse.click(6,6);
  assert.equal(await phone().count(),0);
  assert.deepEqual(await page.evaluate(()=>[speaking(),voices]),[false,['call']]);
  await page.evaluate(async()=>{ (await import('/js/settings.js')).getSettings().chatVoice=true; });
  console.log('Voice disabled, timed captions, drag and outside click OK');

  await ring();
  if (touch) await hit(page.locator('.kb-banner .kb-yes'));
  else await press('p');
  await phone().waitFor();
  assert.match(await phone().innerText(),new RegExp(FARE+' Kč'));
  await wait(()=>speaking());
  await press('2');
  await wait(()=>voices.at(-1)==='declined');
  assert.equal(await phone().count(),0);
  await callback();
  await wait(()=>voices.at(-1)==='call');
  await press('1');
  await checkPickup();
  await wait(()=>voices.at(-1)==='accepted');
  await press('p');
  await hit(button('Kampaně'));
  assert.match(await page.locator('.ph-missions').innerText(),/Paláce.*volným místem/);
  await hit(button('Odložit odvoz'));
  assert.equal(await page.evaluate(()=>speaking()),false);
  console.log('Fast choices, physical pickup, navigation and cancellation OK');

  await callback();
  for (const [,who,words] of lines.call) {
    await wait(([who,words])=>document.querySelector('.kb-speaker')?.textContent===who &&
      document.querySelector('.kb-words')?.textContent===words,[who,words]);
    if (who==='Kuba') await checkChoices();
  }
  await wait(()=>document.querySelector('.kb-words')?.textContent==='Svezeš Kubu?');
  if (touch) {
    await page.setViewportSize({width:390,height:844});
    await page.locator('#atc-rotate[open]').waitFor();
    await page.setViewportSize(viewport);
    await page.locator('#atc-rotate[open]').waitFor({state:'hidden'});
  }
  await checkChoices();
  await hit(button('Přijedu'));
  for (const [,who,words] of lines.accepted) await wait(([who,words])=>
    document.querySelector('.kb-subtitle b')?.textContent===who &&
    document.querySelector('.kb-subtitle span')?.textContent===words,[who,words]);
  await wait(()=>!speaking());
  await checkPickup();
  assert.deepEqual(await page.evaluate(()=>voices.slice(-2)),['call','accepted']);
  console.log('Full phone and hands-free exchanges OK',lines.call.length,lines.accepted.length);

  await press('p');
  await hit(button('Kampaně'));
  await hit(button('Odložit odvoz'));
  await page.evaluate(()=>{ __atc.career.kubaCampaign().kuba.paid=true; });
  await callback();
  await wait(()=>voices.at(-1)==='callback');
  assert.doesNotMatch(await phone().innerText(),/Kč|pade/);
  await hit(button('Teď ne'));
  await wait(()=>voices.at(-1)==='declined');
  await wait(()=>!speaking());
  assert.deepEqual(errors,[]);
  console.log('Paid callback without a second fare and explicit decline OK');
} catch (error) {
  if (page && !page.isClosed()) console.error('Last phone state',await page.evaluate(()=>({
    api:window.__atc?.graphicsApi, voices:window.voices, phone:document.querySelector('.atc-phone-back.atc-open')?.innerText,
    caption:document.querySelector('.kb-subtitle')?.innerText,
  })).catch(()=>null),errors.slice(0,2));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
