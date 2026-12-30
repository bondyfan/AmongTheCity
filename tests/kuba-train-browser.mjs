// One isolated offline guest. Feed the walker a stick direction only. The
// station, collisions, time, doors, seat, tickets and skip are the real ones.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { STATION_DROPOFF } from '../js/welcome/station-meet.js';
import { fare } from '../js/tickets.js';
import { start } from '../js/welcome/story/m2/drive/site.js';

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
    here:__atc.player.pos,y:__atc.player.y,goal:window.path?.[0] ?? window.marker?.(),
    phone:__atc.phone.screen?.title,ride:__atc.trains.riding?.stopName,
    seat:__atc.trains.seatAction,at:__atc.trains._at,
    trains:[...__atc.trains.trains].filter(t=>t.family).map(t=>[t.id,t.label,Math.round(t.x),t.stopName,t.nextStopName]),
  })));
}
try {
  server = await createServer({server:{host:'127.0.0.1',port:5597,watch:null,hmr:false},logLevel:'error'});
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
      welcome:{v:1,phase:'station',elapsed:220,kuba:{paid:true,outcome:'delivered'},next:{transfer:'train'}}}));
  },STATION_DROPOFF);
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  await button('Pokračovat, kde jsem skončil').click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),180000);
  assert.ok(await api(),'Active WebGPU required');
  console.log('WebGPU active');
  await press('p');
  await button('Kampaně').click();
  await button('Spustit misi 2').click();
  await wait(()=>__atc.scene.getObjectByName('Kuba') && document.querySelector('.kb-objective'));
  await page.evaluate(async () => {
    window.plan = await import('/js/welcome/story/m2/train/station.js');
    window.deck = await import('/js/traindeck.js');
    window.changes = [];
    __atc.wallet.onChange((_,delta,label)=>changes.push([delta,label]));
    window.path = [];
    window.guided = true;
    window.marker = () => {
      const m = __atc.career.debug.marks.at(-1);
      if (guided && !__atc.trains.riding && m?.kind==='story' &&
          m.label===document.querySelector('.kb-pin:not([hidden])')?.textContent?.replace(/[◀▶]/g,'').split(' · ')[0].trim()) return m;
    };
    const {player} = __atc;
    const update = player.update;
    player.update = function(dt,options) {
      const at = path[0] ?? marker();
      if (!at) return update.call(this,dt,options);
      const dx = at.x-this.pos.x, dz = at.z-this.pos.z;
      const d = Math.hypot(dx,dz);
      if (d<.19) path.shift();
      const input = {keys:new Set(d>6?['ShiftLeft']:[]),moveX:0,moveZ:-Math.min(1,d*.85)};
      return update.call(this,dt,{...options,input,camYaw:Math.atan2(-dx,-dz)});
    };
  });
  await report('Parking');
  await wait(()=>!path.length && document.querySelector('.kb-objective')?.textContent.includes('Jízdenky'),70000);
  await press('e');
  await page.locator('.atc-pn-row').filter({hasText:'Rychlík'}).locator('button').click();
  await press('Escape');
  await wait(()=>__atc.tickets.count('r')===1 && !__atc.phone.isOpen);
  await report('Hall');
  await wait(()=>plan.onPlatform(__atc)?.n===4,85000);
  await report('Platform');
  await wait(()=>[...__atc.trains.trains].some(t=>t.express && t.halted && t.closed < .1),160000);
  await wait(()=>__atc.trains.riding);
  await page.evaluate(()=>{
    guided=false;
    const door=plan.nearest(plan.doors(__atc.trains.riding),__atc.player.pos);
    window.path=[door.inside];
  });
  await wait(()=>!path.length);
  await report('Aboard');
  await page.evaluate(()=>{
    const {riding:t,_at:a}=__atc.trains;
    const f=t.frames[a.i];
    window.path=[deck.toWorld(f,Math.sign(a.u)*7.5,0)];
  });
  await wait(()=>!path.length && __atc.trains.seatAction==='sit');
  await press('e');
  await wait(()=>__atc.trains.seated && !__atc.trains.riding.halted);
  await report('Seated');
  await press('n');
  await wait(()=>__atc.trains.riding?.stopName==='Přelouč' && __atc.trains.riding.closed===0,120000);
  await report('Arrival');
  await press('e');
  await wait(()=>!__atc.trains._seat.taken);
  await page.evaluate(()=>{
    const door=plan.nearest(plan.doors(__atc.trains.riding),__atc.player.pos);
    window.path=[door.inside,door.outside];
  });
  await wait(()=>!__atc.trains.riding && __atc.career.kubaCampaign()?.next.transfer==='drive');
  await report('Alighted');
  const end = await page.evaluate(()=>[changes,__atc.tickets.count('r'),!!__atc.scene.getObjectByName('Kuba')]);
  console.log('Wallet',end[0]);
  // Discovering districts can separately unlock the Místní znalec award.
  assert.deepEqual(end[0].filter(([n,why])=>why!=='úspěch' || n<0),[[-fare('r'),'jízdenka']]);
  assert.deepEqual(end.slice(1),[0,false]);
  // Follow the mapped footway around the west wall of the station. The
  // invitation to continue at the cars is on the other side of that wall.
  await page.evaluate(p=>path.push(
    {x:-13007.2,z:-866.6},{x:-13034.1,z:-878.9},{x:-13042.7,z:-866.7},
    {x:-13044.8,z:-862.3},{x:-13047,z:-858.5},p,
  ),start);
  await wait(()=>document.querySelector('.kb-objective')?.textContent.includes('Mazd'),65000);
  await report('Forecourt');
  assert.deepEqual(errors,[]);
  console.log('WebGPU train handoff OK',end);
} catch(error) {
  console.error(errors.slice(-5));
  if (page && !page.isClosed() && await api().catch(()=>false)) await report('Failure').catch(()=>{});
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
