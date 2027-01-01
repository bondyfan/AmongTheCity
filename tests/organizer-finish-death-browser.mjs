// One offline WebGPU page. Real wager, start and high-speed crossing.
// Inject a separate fatal injury while the organizer is speaking.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { FINISH } from '../server-city/races/course.js';
import { STATION_HOST } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors=[];
let server,browser,page;
const button=name=>page.getByRole('button',{name,exact:true});
const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:150000});
async function checkApi() {
  assert.ok(await page.evaluate(()=>__atc.graphicsApi==='webgpu' &&
    !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device));
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{
    if (/GPUValidationError|\[vitals\] listener|\[Dubina\] Dojezd/.test(m.text())) errors.push(m.text());
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(),u=req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || u.includes('/local-assets/') || !['HEAD','GET'].includes(req.method())) return route.abort();
    return route.continue();
  });
  await page.addInitScript(host=>{
    if (sessionStorage.getItem('prepared')) return;
    sessionStorage.setItem('prepared','1');
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2891,played:147,savedAt:10,
      look:'1-m06-m06',freeCharacter:{name:'Zkušební jezdec',realistic:true},
      pos:{x:host.x,z:host.z-2.1,h:Math.PI},car:{kind:'fabia',color:0xab7635,x:35,z:-114,h:0,fuel:19,damage:.13},
      welcome:{v:1,phase:'station',revision:'fixture',kuba:{outcome:'delivered',paid:true},next:{}}}));
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',volume:.3,v:2}));
  },STATION_HOST);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:60000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  const profile=page.locator('.fp-profile[aria-label="Zkušební jezdec"]');
  if (await profile.isVisible()) await profile.click();
  await button('Pokračovat, kde jsem skončil').click();
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
    !document.getElementById('enter-overlay') && __atc.career.welcomeReady());
  await checkApi();
  await button('Oslovit').click();
  await page.locator('.db-bet .db-primary').click();
  await wait(()=>document.querySelector('.db-count')?.dataset.cue==='go');
  await checkApi();
  await page.evaluate(f=>{
    const {game,world}=__atc;
    const heading=-.83,x=f.x+Math.sin(heading)*16,z=f.z+Math.cos(heading)*16;
    world.terrain.ensure(x,z);
    Object.assign(game.car,{heading,x,z,y:world.walkY(x,z),speed:0});
  },FINISH);
  await wait(f=>__atc.world.terrain.ready(f.x,f.z) && __atc.scene.getObjectByName('dubina-finish')?.visible,FINISH);
  await checkApi();
  await page.evaluate(()=>{
    const {vitals,game}=__atc;
    // Prime the approach velocity after placing the car near the finish.
    vitals.update(0,{onFoot:true});
    game.car.speed=38;
    vitals.update(0,{car:game.car});
    vitals.damage(17);
    window.beforeHP=vitals.hp();
  });
  await wait(()=>document.querySelector('.db-ceremony .db-line')?.textContent);
  await checkApi();
  const state=await page.evaluate(()=>{
    const {scene,game,player,vitals}=__atc, car=game.car;
    const ticket=()=>JSON.parse(sessionStorage.getItem('atc-welcome-race')).result;
    const balance=()=>JSON.parse(localStorage.getItem('atc-save-free-welcome')).money;
    const before={hp:vitals.hp(),approach:window.beforeHP,seated:!!car && car.seats[0]===player && player.inCar===car,
      stopped:!!car && [car.speed,car.vGround,car._lat,car.yaw].every(v=>v===0),
      scene:!!scene.getObjectByName('dubina-ceremony'),receipt:ticket(),money:balance()};
    vitals.damage(250,'havárie');
    return {before,origin:performance.timeOrigin,down:vitals.down(),detached:!player.inCar && !game.car,
      closed:!scene.getObjectByName('dubina-ceremony') && !document.querySelector('.db-ceremony,.db-receipt,.db-line'),
      receipt:ticket(),money:balance()};
  });
  console.log('WebGPU finish and fatal injury',state);
  assert.ok(state.before.stopped && state.before.seated && state.before.scene);
  assert.ok(state.before.hp>0 && state.before.hp===state.before.approach);
  assert.equal(state.before.receipt.outcome,'win');
  assert.equal(state.before.money,5782);
  assert.ok(state.down && state.detached && state.closed);
  assert.equal(state.money,state.before.money);
  assert.deepEqual(state.receipt,state.before.receipt);
  // The death timer returns the player to the real save. A second settlement
  // or a stranded race screen can only be detected across this navigation.
  await wait(origin=>performance.timeOrigin!==origin && window.__atc?.graphicsApi==='webgpu' &&
    __atc.game.mode==='play' && __atc.career.welcomeReady() && !document.getElementById('enter-overlay'),state.origin);
  await checkApi();
  const resumed=await page.evaluate(()=>({
    hp:__atc.vitals.hp(),money:__atc.wallet.money(),won:__atc.career.kubaCampaign()?.next.won,
    ticket:sessionStorage.getItem('atc-welcome-race'),
    blocked:!!(__atc.input.suspended() || document.querySelector('.db-ceremony,.db-receipt,.db-line')),
  }));
  console.log('After recovery',resumed);
  assert.ok(resumed.hp>0 && resumed.won && !resumed.blocked);
  assert.equal(resumed.money,state.money);
  assert.equal(resumed.ticket,null);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
