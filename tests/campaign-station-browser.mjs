// One disposable guest. Use real UI, mission and ticket handlers, and skip
// only the walk to the station. Also runs against a pinned production release.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { STATION_DROPOFF as station } from '../js/welcome/station-meet.js';
import { fare } from '../js/tickets.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const release = process.env.ATC_PUBLIC_CHECK;
const start = {x:110.4, z:-159};
let server, browser, page;
const errors = [];
const button = name => page.getByRole('button',{name,exact:true});
const press = key => page.keyboard.press(key);
const wait = (fn,timeout=30000) => page.waitForFunction(fn,null,{timeout});
async function active() {
  assert.ok(await page.evaluate(()=>window.__atc?.graphicsApi === 'webgpu' &&
    document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice),
  'An active WebGPU device is required');
}
function snapshot() {
  return page.evaluate(()=>{
    const {game,player,worldMap,scene,wallet,tickets,trains,career}=__atc;
    const {x,z}=player.pos;
    const pin=worldMap.waypoint;
    return {x,z,pin:pin && {x:pin.x,z:pin.z},money:wallet.money(),mode:tickets.fareMode(),
      held:tickets.count('r'),stage:career.kubaCampaign()?.next?.transfer,aboard:!!trains.riding,
      car:!!(game.car || player.inCar),kuba:scene.getObjectsByProperty('name','Kuba').length,
      objective:document.querySelector('.kb-objective')?.textContent ?? '',
      failure:document.querySelector('.kb-failure')?.textContent ?? ''};
  });
}
async function route() {
  await press('p');
  await button('Kampaně').click();
  const action = page.locator('.atc-phone').getByRole('button',{name:'Navigovat ke Kubovi na hlavák'});
  const label = await action.innerText();
  assert.match(label,/Navigovat|Trasa|Ukázat cestu/i);
  await action.click();
  await wait(()=>!__atc.phone.isOpen);
  const state = await snapshot();
  console.log(label,state);
  assert.ok(Math.hypot(state.pin.x-station.x,state.pin.z-station.z)<4);
  assert.equal(state.objective,'');
  assert.equal(state.failure,'');
  assert.equal(state.mode,'restricted');
  assert.equal(state.stage,'train');
  return state;
}
async function blocked() {
  const block = await page.evaluate(()=>{
    const {tickets,wallet}=__atc, before=wallet.money();
    return {bought:tickets.buy('r').ok, paid:before-wallet.money(),
      board:tickets.canBoard({id:42,express:true}), actions:tickets.rail?.actions?.()?.length ?? 0};
  });
  assert.deepEqual(block,{bought:false,paid:0,board:false,actions:0});
}

try {
  let url='https://amongthecity.com/';
  if (!release) {
    server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
    await server.listen();
    url=server.resolvedUrls.local[0];
  }
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648}});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{ if (/\[welcome\]|GPUValidationError/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(), u=req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || /\/(local-assets|assets\/(music|radio|club-music))\//.test(u) ||
        !['HEAD','GET'].includes(req.method())) return route.abort();
    return route.continue();
  });
  await page.addInitScript(pos=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',mouseLook:false,preset:'low',
      season:'summer',weather:'clear',volume:0,chatVoice:false,v:2}));
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:850,played:220,savedAt:10,
      freeCharacter:{name:'Zkušební řidič',realistic:true},pos:{...pos,h:1.55},look:'1-m01-m01',
      welcome:{v:1,phase:'station',elapsed:220,kuba:{paid:true,outcome:'delivered'},next:{transfer:'train'}}}));
  },start);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  if (release) assert.equal(await page.locator('meta[name=atc-release]').getAttribute('content'),release);
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:100000});
  await button('Pokračovat, kde jsem skončil').click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),180000);
  await active();
  console.log(url,release ?? 'local','WebGPU active');
  const before = await snapshot();
  assert.ok(Math.hypot(before.x-station.x,before.z-station.z)>60);
  await blocked();
  const far=await route();
  assert.ok(Math.hypot(far.x-before.x,far.z-before.z)<1);
  await blocked();
  await page.evaluate(({x,z})=>{
    const {player,world}=__atc;
    Object.assign(player.pos,{x,z});
    player.y=world.walkY(x,z);
  },station);
  await wait(()=>__atc.scene.getObjectByName('Kuba'));
  // The actual waypoint must be close enough to interact with Kuba.
  await button('Začít').waitFor();
  const close=await route();
  assert.equal(close.kuba,1);
  await blocked();
  await button('Začít').waitFor();
  await press('e');
  await wait(()=>/vchodu|haly/.test(document.querySelector('.kb-objective')?.textContent));
  await active();
  const entered=await snapshot();
  console.log('On site',entered);
  assert.equal(entered.kuba,1);
  assert.equal(entered.mode,'tickets');
  assert.equal(entered.aboard,false);
  await press('p');
  await page.locator('[data-app=tickets]').click();
  await page.locator('.atc-pn-row').filter({hasText:'Rychlík'}).locator('button').click();
  await press('Escape');
  await wait(()=>!__atc.phone.isOpen && __atc.tickets.count('r')===1);
  const paid=await snapshot();
  assert.equal(paid.money,entered.money-fare('r'));
  await page.evaluate(()=>{
    __atc.player.pos.x+=21;
    __atc.wanted.add(25,'rychlost');
  });
  await wait(()=>document.querySelector('.kb-failure'));
  await wait(()=>__atc.career.welcomeReady());
  await active();
  const failed=await snapshot();
  console.log('After failure',failed);
  assert.ok(Math.hypot(failed.x-paid.x-21,failed.z-paid.z)<.5);
  assert.equal(failed.car,false);
  assert.equal(failed.aboard,false);
  assert.equal(failed.mode,'restricted');
  assert.equal(failed.money,paid.money);
  assert.equal(failed.held,1);
  await blocked();
  assert.ok(await page.evaluate(()=>__atc.wanted.stars()>0));
  await page.getByRole('button',{name:/Opakovat misi|Zkusit znovu/}).click();
  await wait(()=>/vchodu|haly/.test(document.querySelector('.kb-objective')?.textContent));
  const retry=await snapshot();
  console.log('Retry',retry);
  assert.ok(Math.hypot(retry.x-entered.x,retry.z-entered.z)<.5);
  assert.equal(await page.evaluate(()=>__atc.wanted.stars()),0);
  assert.equal(retry.kuba,1);
  assert.equal(retry.mode,'tickets');
  assert.equal(retry.money,paid.money);
  assert.equal(retry.held,1);
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error(errors);
  if (page && await active().then(()=>true,()=>false)) {
    console.error(await snapshot().catch(()=>null));
    console.error(await page.locator('button:visible').allTextContents());
  }
  throw error;
} finally {
  await browser?.close();
  await server?.close();
}
