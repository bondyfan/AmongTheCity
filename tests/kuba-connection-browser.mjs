// Exit from a saved Přelouč platform. Follow the station footway to the
// phone waypoint and meet the waiting passenger before starting the drive.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
const errors = [];
const press = key => page.keyboard.press(key);
const button = name => page.getByRole('button',{name,exact:true});
const wait = (fn,timeout=30000) => page.waitForFunction(fn,null,{timeout});
const api = () => page.evaluate(() => window.__atc?.graphicsApi === 'webgpu' &&
  !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device);
async function report(label) {
  assert.ok(await api(),'Active WebGPU required');
  console.log(label,await page.evaluate(() => ({
    hint:document.querySelector('.kb-objective')?.textContent,
    pin:document.querySelector('.kb-pin:not([hidden])')?.textContent,
    here:__atc.player.pos,y:__atc.player.y,goal:window.marker?.(),
    toast:document.querySelector('#toasts')?.innerText,
    cars:[...__atc.vehicles.cars].filter(c=>Math.hypot(c.x+13025,c.z+844)<36 && c.mesh.visible && !c.gone)
      .map(c=>[c.kind,c.x,c.z,c.len,c.speed,__atc.traffic.cars.has(c),__atc.parked.includes(c)]),
  })));
}
try {
  server = await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648}});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{ if (/\[welcome\]|GPUValidationError/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(), u=req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || u.includes('/local-assets/') || !['HEAD','GET'].includes(req.method())) return route.abort();
    return route.continue();
  });
  await page.addInitScript(p=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',mouseLook:false,preset:'low',
      season:'summer',weather:'clear',volume:0,chatVoice:false,v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:850,played:220,savedAt:10,
      freeCharacter:{name:'Zkušební řidič',realistic:true},pos:{...p,h:1.55},look:'1-m01-m01',
      welcome:{v:1,phase:'station',elapsed:220,kuba:{paid:true,outcome:'delivered'},next:{transfer:'drive'}}}));
  },{x:-12994.85,z:-861.06});
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  await button('Pokračovat, kde jsem skončil').click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),180000);
  assert.ok(await api(),'Active WebGPU required');
  console.log('WebGPU active');
  await press('p');
  await button('Kampaně').click();
  await button('Navigovat k autům v Přelouči').click();
  assert.equal(await page.locator('.kb-objective').count(),0);
  await page.evaluate(async()=>{
    const {towardsCars}=await import('/js/welcome/story/m2/forecourt.js');
    const {start}=await import('/js/welcome/story/m2/drive/site.js');
    const {x,z}=__atc.worldMap.waypoint;
    if (x!==start.x || z!==start.z) throw Error('Wrong destination');
    window.visited=[];
    window.marker=()=>{
      const m=towardsCars(__atc.player.pos);
      if (m!==start) return m;
      return __atc.scene.getObjectByName('Kuba')?.position;
    };
    const {player}=__atc;
    const update=player.update;
    player.update=function(dt,options){
      const at=marker();
      if (!at || document.querySelector('.kb-objective') ||
        [...document.querySelectorAll('.wn-strip button')].some(b=>b.offsetWidth && b.textContent==='Začít'))
        return update.call(this,dt,options);
      if (visited.at(-1)!==at.label) visited.push(at.label);
      const dx=at.x-this.pos.x, dz=at.z-this.pos.z;
      const d=Math.hypot(dx,dz);
      const input={keys:new Set(d>6?['ShiftLeft']:[]),moveX:0,moveZ:-Math.min(1,d*.85)};
      return update.call(this,dt,{...options,input,camYaw:Math.atan2(-dx,-dz)});
    };
  });
  await report('Platform');
  await button('Začít').waitFor({timeout:65000});
  assert.equal(await page.locator('.kb-objective').count(),0);
  await button('Začít').click();
  await wait(()=>document.querySelector('.kb-objective')?.textContent.includes('Mazd'),65000);
  await report('Forecourt');
  assert.match(await page.locator('.kb-objective').innerText({timeout:1500}),/Mazd/);
  const end=await page.evaluate(()=>[visited,__atc.wallet.money(),__atc.tickets.count('r')]);
  assert.ok(end[0].includes('Za roh'));
  assert.ok(end[1]>=850 && end[2]===0);
  assert.deepEqual(errors,[]);
  console.log('Walk around the station OK',end);
} catch(error) {
  console.error(errors.slice(-5));
  if (page && !page.isClosed() && await api().catch(()=>false)) await report('Failure').catch(()=>{});
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
