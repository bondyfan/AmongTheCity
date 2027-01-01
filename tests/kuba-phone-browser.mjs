// Exercise the other free-play character on an offline, disposable browser profile.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { PALAC, PAVEMENT } from '../js/welcome/kuba/route.js';
import { STATION_HOST } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
const errors = [];
let server, browser, page;
const button = name => page.getByRole('button',{name,exact:true});
const key = k => page.keyboard.press(k);
const pin = () => page.evaluate(()=>__atc.worldMap.waypoint);
const play = async () => {
  await page.locator('.atc-welcome:enabled').waitFor({timeout:80000});
  await page.locator('.atc-welcome:enabled').click();
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:65000});
  await button('Pokračovat, kde jsem skončil').click();
  await page.waitForFunction(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),null,{timeout:150000});
  assert.ok(await page.evaluate(()=>__atc.graphicsApi==='webgpu' &&
    document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice),'WebGPU required');
  assert.ok(await page.evaluate(()=>__atc.career.freeMeet() && !__atc.career.welcome()));
  console.log('WebGPU, ordinary character',await page.evaluate(()=>__atc.career.kubaCampaign()?.phase));
};
const shot = async name => {
  if (dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:90});
};
async function arrive() {
  // Skip the walk in the test only. Reselecting the pin beside Kuba should
  // leave the player in control until they press the physical start button.
  await page.evaluate(({x,z})=>{
    const {player,world}=__atc;
    Object.assign(player.pos,{x:x+1.6,z});
    player.y=world.walkY(x+1.6,z);
  },PAVEMENT);
  await button('Začít').waitFor({timeout:30000});
  const replay=await page.evaluate(()=>__atc.career.kubaCampaign().phase==='life');
  await key('p');
  await button('Kampaně').click();
  await button(replay?'Navigovat k Paláci · opakovat odvoz':'Navigovat ke Kubovi').click();
  await button('Začít').waitFor();
  assert.equal(await page.locator('.kb-trip,.kb-objective,.kb-failure').count(),0);
  assert.equal(await page.evaluate(()=>__atc.career.kubaCampaign().phase),replay?'life':'explore');
  await button('Začít').click();
  await page.locator('.kb-trip').waitFor();
  assert.equal(await page.evaluate(()=>__atc.scene.getObjectsByProperty('name','Kuba').length),1);
}
try {
  if (dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.setDefaultTimeout(11000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,350));});
  page.on('console',m=>{ if(m.text().includes('[welcome]')) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.includes('/local-assets/')) return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    return u.startsWith(url) ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    if (sessionStorage.getItem('prepared')) return;
    sessionStorage.setItem('prepared','1');
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',
      season:'summer',weather:'clear',volume:0,v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:118,savedAt:10,
      freeCharacter:{name:'Marek Test',realistic:true},pos:{x:25,z:-122,h:1},look:'1-m01-m01',
      welcome:{v:1,phase:'explore',elapsed:118,kuba:{outcome:'missed'}}}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await play();
  await page.waitForFunction(()=>__atc.career.kubaCampaign().kuba.outcome==='missed',null,{timeout:32000});
  await key('p');
  await button('Zprávy').waitFor();
  assert.deepEqual(await page.locator('.ph-app .ph-label').allTextContents().then(labels => labels.slice(0, 6)),
    ['Mapy','Kampaně','Zprávy','Kontakty','Jízdenky','Banka']);
  if (dir) await page.waitForTimeout(600);
  await shot('phone');
  await button('Mapy').click();
  await page.waitForFunction(()=>__atc.worldMap.open);
  await key('m');
  await page.waitForFunction(()=>!__atc.worldMap.open);
  await key('p');
  await button('Kampaně').click();
  assert.equal(await page.locator('.ph-missions li').count(),3);
  if (dir) await page.waitForTimeout(600);
  await shot('missions');
  await button('Navigovat k pořadateli').click();
  assert.deepEqual(await pin(),STATION_HOST);
  await key('p');
  await key('m');
  await page.waitForFunction(()=>__atc.worldMap.open);
  await key('p');
  await button('Banka').click();
  await button('Zpět na plochu').click();
  await button('Zprávy').click();
  await button('Navigovat ke Kubovi').click();
  assert.deepEqual(await pin(),PAVEMENT);
  assert.equal(await page.evaluate(()=>__atc.career.kubaCampaign().phase),'explore');
  await arrive();
  assert.deepEqual(await pin(),PALAC);
  await page.waitForFunction(()=>__atc.worldMap.markers.some(m=>m.label==='Kuba · vyzvednutí'));
  console.log('Missed call, app launcher, M, organizer, navigation, pickup OK');
  await page.reload({waitUntil:'domcontentloaded'});
  await play();
  await page.locator('.kb-trip').waitFor();
  await page.evaluate(()=>__atc.worldMap.setWaypoint(115,-153));
  await key('p');
  await button('Kampaně').click();
  await button('Navigovat ke Kubovi').click();
  assert.deepEqual(await pin(),PALAC);
  await key('p');
  await button('Kampaně').click();
  await button('Odložit odvoz').click();
  assert.deepEqual(await pin(),{x:115,z:-153});
  assert.equal(await page.evaluate(()=>__atc.career.kubaCampaign().kuba.outcome),'declined');
  console.log('Saved pickup, manual waypoint, route restoration and defer OK');
  // Simulate a completed free save to test replay without a leaderboard.
  await page.evaluate(()=>{
    const save=JSON.parse(localStorage.getItem('atc-save-free'));
    save.welcome={v:1,phase:'life',kuba:{outcome:'delivered',paid:true},next:{completed:true,won:true,prizePaid:true}};
    save.pos={x:25,z:-122,h:1};
    save.savedAt+=1;
    localStorage.setItem('atc-save-free',JSON.stringify(save));
  });
  await page.reload({waitUntil:'domcontentloaded'});
  await play();
  await key('p');
  await button('Kampaně').click();
  await button('Navigovat k Paláci · opakovat odvoz').click();
  assert.deepEqual(await pin(),PAVEMENT);
  const state=await page.evaluate(()=>({w:__atc.career.kubaCampaign(),pos:__atc.player.pos,money:__atc.wallet.money(),
    other:localStorage.getItem('atc-save-free-welcome')}));
  assert.ok(state.w.kuba.paid && state.w.next.prizePaid);
  assert.equal(state.other,null);
  assert.equal(state.money,2500);
  assert.ok(Math.hypot(state.pos.x-25,state.pos.z+122)<2);
  assert.equal(state.w.phase,'life');
  await arrive();
  assert.deepEqual(await pin(),PALAC);
  console.log('Replay at the Palác only after interaction OK');
  await key('p');
  await button('Kampaně').click();
  await button('Ukončit opakování').click();
  await key('p');
  await button('Kampaně').click();
  await button('Navigovat k Paláci · opakovat odvoz').waitFor();
  assert.equal(await page.evaluate(()=>__atc.career.kubaCampaign().phase),'life');
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error(errors,await page?.evaluate(()=>document.body.innerText.slice(-600)).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
