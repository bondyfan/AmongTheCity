// Real WebGPU guest handoff and reload from a pre-Kuba free save.
// Simulate the finish by moving the race car. No network or public times.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { FINISH } from '../server-city/races/course.js';
import { STATION_HOST as host } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors = [], races = [];
let server, browser, page;
const button = name=>page.getByRole('button',{name,exact:true});
const ready = async () => {
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' &&
    document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device &&
    __atc.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),null,{timeout:210000});
  const state = await page.evaluate(()=>{
    const {career,wallet,player,graphicsApi} = __atc;
    return {api:graphicsApi,balance:wallet.money(),phase:career.kubaCampaign()?.phase,
      local:!!career.welcome(),pos:player.pos,car:career.debug.state.car?.kind,
      money:JSON.parse(localStorage.getItem('atc-save-free')).money,
      other:localStorage.getItem('atc-save-free-welcome'),ticket:history.state?.welcomeRace};
  });
  console.log('Free character',state);
  assert.equal(state.api,'webgpu');
  assert.equal(state.phase,'explore');
  assert.equal(state.local,false);
  assert.equal(state.balance,state.money);
  assert.equal(state.car,'fabia');
  assert.equal(state.other,null);
  assert.equal(state.ticket,undefined);
  return state;
};

try {
  server = await createServer({server:{host:'127.0.0.1',port:5493,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',hasTouch:true,viewport:{width:844,height:390}});
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  page.on('console',m=>{ if (/\[welcome\]|GPUValidationError|TypeError/.test(m.text())) console.log(m.text().slice(0,320)); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*', route => {
    const request = route.request(), path = request.url();
    if (path.includes('/dubina-v1/')) races.push(path);
    if (path.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!path.startsWith(url) || path.includes('/local-assets/') || !['HEAD','GET'].includes(request.method()))
      return route.abort();
    return route.continue();
  });
  await page.addInitScript(host=>{
    if (sessionStorage.getItem('prepared')) return;
    sessionStorage.setItem('prepared','1');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:3269,savedAt:10,played:147,look:'1-m06-m06',
      pos:{x:host.x,z:host.z-2.1,h:Math.PI},car:{kind:'fabia',color:0xab7635,x:35,z:-114,h:0,fuel:19,damage:.13}}));
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',season:'summer',weather:'clear',volume:0,v:2}));
  },host);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').tap({timeout:60000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  await button('Pokračovat, kde jsem skončil').tap();
  assert.equal((await ready()).money,3269);
  await button('Oslovit').tap();
  const input = page.locator('.db-bet-input');
  await button('Všechno').tap();
  assert.equal(await input.inputValue(),'3269');
  await button('Odmítnout').tap();
  assert.equal((await ready()).money,3269);
  await button('Oslovit').tap();
  await input.fill('721');
  await page.locator('.db-bet .db-primary').tap();
  await page.waitForFunction(()=>document.querySelector('.db-count')?.dataset.cue==='3',null,{timeout:80000});
  const bet = await page.evaluate(()=>JSON.parse(sessionStorage.getItem('atc-welcome-race')).bet);
  assert.deepEqual(bet,{stake:721,mission:false,balance:3269});
  await page.keyboard.down('w');
  try { await page.waitForFunction(()=>__atc.game.car?.speed>1); }
  finally { await page.keyboard.up('w'); }
  assert.equal(await page.evaluate(()=>__atc.graphicsApi),'webgpu');
  console.log('On grid with real wager. Simulating the finish now.');
  await page.evaluate(({x,z})=>Object.assign(__atc.game.car,{x,z,speed:0}) && true,FINISH);
  await button('Pokračovat ve městě').waitFor({timeout:50000});
  const receipt = await page.evaluate(()=>JSON.parse(sessionStorage.getItem('atc-welcome-race')).result);
  assert.deepEqual(receipt,{outcome:'win',mission:false,stake:721,delta:721,balance:3990});
  const origin = await page.evaluate(()=>performance.timeOrigin);
  await button('Pokračovat ve městě').tap();
  await page.waitForFunction(t=>performance.timeOrigin!==t,origin,{timeout:50000});
  const after = await ready();
  assert.equal(after.money,3990);
  assert.ok(Math.hypot(after.pos.x-FINISH.x,after.pos.z-FINISH.z)<10);
  assert.deepEqual(races,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS guest, no prior fare, touch, partial bet, simulated finish, real reload at Lidl, no race service.');
} catch (error) {
  console.error(await page?.evaluate(()=>document.body.innerText.slice(-650)).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
