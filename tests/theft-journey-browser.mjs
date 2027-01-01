// One temporary guest under atc-heavy. The fixture positions the actor at
// each location, with real controls for shopping, contracts and both puzzles.
import { createServer } from 'vite';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const touch = process.argv.includes('--touch');
const errors = [];
let server, browser, page, session;
const wait = (fn,arg,timeout=24000) => page.waitForFunction(fn,arg,{timeout});
const click = node => touch ? node.tap() : node.click();
const button = name => click(page.getByRole('button',{name}).first());
const key = k => page.keyboard.press(k);
const control = code => page.locator('.touch-actions [data-control="'+code+'"]');
const use = () => touch ? click(control('KeyE')) : key('e');
const shortcut = async (k,name) => {
  if (!touch) return key(k);
  await click(page.locator('.touch-tools [data-control="more"]'));
  await button(name);
};
const shot = async name => {
  if (!process.env.CAPTURE_DIR) return;
  await page.evaluate(()=>Promise.allSettled([...document.querySelectorAll('.atc-open .atc-phone')]
    .flatMap(el=>el.getAnimations().map(a=>a.finished))));
  await page.screenshot({path:join(process.env.CAPTURE_DIR,(touch?'touch-':'desktop-')+name+'.jpg'),quality:90,timeout:12000});
};
async function press(node,until) {
  await node.waitFor({state:'visible'});
  const box=await node.boundingBox();
  assert.ok(box);
  const x=box.x+box.width/2,y=box.y+box.height/2;
  if (touch) await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  else { await page.mouse.move(x,y); await page.mouse.down(); }
  try { await wait(until,null,8500); } finally {
    if (touch) await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await page.mouse.up();
  }
}
async function contacts() {
  await shortcut('p','Mobil');
  await button(/Kontakty/);
}
async function rotatePuzzle(selector, name) {
  await page.setViewportSize({width:390,height:844});
  await wait(()=>innerHeight>innerWidth && document.querySelector('#atc-rotate[open]'));
  await key('Escape');
  await shot(name);
  assert.ok(await page.locator(selector).count());
  await page.setViewportSize({width:844,height:390});
  await wait(()=>innerHeight<innerWidth && !document.querySelector('#atc-rotate[open]'));
  await page.locator(selector).waitFor({state:'visible'});
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',hasTouch:touch,
    viewport:touch?{width:844,height:390}:{width:1152,height:648}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,320));});
  page.on('console',m=>{if(/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text()))
    errors.push(m.text().slice(0,320));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:.35,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,look:'1-m06-m06',freeCharacter:{name:'Adam',realistic:true},
      money:2500,played:130,savedAt:10,pos:{x:92774,z:62109,h:1.67}}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:25000});
  console.log('Loading city');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,180000);
  console.log('GPU',await page.evaluate(async()=>{
    function check() {
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) ||
          device.adapterInfo?.isFallbackAdapter !== false || __atc.net) throw Error('Expected offline hardware WebGPU');
      return device;
    }
    const device=check();
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {dealer,player,world,settings,traffic,game,wallet}=__atc;
    if ((await import('/js/playrules.js')).relaxed) throw Error('Expected realistic play');
    const p=window.probe={frames:0,check};
    const draw=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if (this.device===device && frame.camera===__atc.camera) p.frames++;
      return draw.call(this,frame);
    };
    (await import('/js/worldclock.js')).overrideTod(.6);
    settings.traffic=0;traffic.resetTrips();
    p.place=(x,z,y=world.walkY(x,z))=>{
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y,speed:0,vy:0,grounded:true});
    };
    p.state=()=>({frames:p.frames,api:__atc.graphicsApi,mode:game.mode,player:player.pos,
      onFoot:!player.inCar,boarding:player.boarding?.phase,door:!!player.doorAnim,
      car:p.c && [p.c.x,p.c.y,p.c.z,p.c.theftAccess,p.c.ignition,p.c.speed],money:wallet.money(),
      dealer:[!!dealer.trade,dealer.valid(),dealer.ready],hint:document.querySelector('#action-hint').textContent,
      screen:document.querySelector('.atc-pn-back.atc-open')?.innerText.slice(0,350)});
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
  }));
  session=await page.context().newCDPSession(page);
  page.setDefaultTimeout(11000);
  await wait(()=>probe.frames>12 && __atc.world.ready(__atc.player.pos),null,90000);
  console.log('Playing',await page.evaluate(()=>probe.state()));
  await page.evaluate(async () => {
    const {dealer,player,world}=__atc;
    const {findMeeting}=await import('/js/dealer-place.js');
    const {x,z}=player.pos;
    const cars=dealer.cars();
    for (const [dx,dz] of [[0,0],[22,-23],[26,-20],[-23,-21],[34,-25],[35,19],[-31,27]]) {
      const p={x:x+dx,z:z+dz};
      if (!findMeeting(world,p,cars)) continue;
      probe.place(p.x,p.z);
      return;
    }
    throw Error('No accessible dealer parking near the test spawn');
  });
  await wait(()=>__atc.player.grounded);
  await contacts();
  await click(page.locator('.dc-dial'));
  await wait(()=>!!__atc.dealer.place);
  await button('Zavěsit');
  await page.evaluate(()=>{
    const {door,y}=__atc.dealer.place;
    probe.place(door.x,door.z,y);
  });
  await wait(()=>__atc.dealer.valid());
  await use();
  await wait(()=>__atc.dealer.ready);
  await button('Nářadí');
  await shot('shop');
  await click(page.locator('.tt-buy').first());
  await wait(()=>__atc.wallet.money()===2150);
  await click(page.locator('.atc-open .atc-pn-close').first());
  const peaks=await page.evaluate(async()=>{
    const {vehicles,world,player,parked,fuel}=__atc;
    const {Lock}=await import('/js/theft/lock/mechanism.js');
    const {puzzleSeed}=await import('/js/theft/access.js');
    const c=probe.c=vehicles.add('fabia',92800,62087.1,Math.atan2(60,-6.11),0x2061aa);
    Object.assign(c,{_lockDraw:.73,cid:'k:9280000,6208710',y:world.surfaceY(c.x,c.z,player.y).y});
    fuel.fill(c,Infinity);
    parked.push(c);
    probe.place(c.x-1.6*Math.cos(c.heading),c.z+1.6*Math.sin(c.heading));
    return new Lock({tier:1,tool:'pick',skill:0,seed:puzzleSeed(c,'lock')}).steps.map(v=>v.peak);
  });
  await wait(()=>__atc.player.grounded);
  if (touch) {
    await wait(()=>document.querySelector('#action-hint').textContent.includes('Zprávy · Překupník'));
    await shortcut('p','Mobil');
    await button(/Zprávy/);
    await shot('message');
    await button('Zobrazit zakázky');
  } else {
    await contacts();
    await click(page.locator('.tt-contact'));
  }
  await shot('offers');
  await click(page.locator('.tt-order').filter({hasText:'Fabia'}).getByRole('button',{name:/Přijmout/}));
  await wait(()=>!__atc.phone.isOpen);
  await use();
  await wait(()=>probe.c._lockTried && !__atc.player.boarding);
  console.log('Locked',await page.evaluate(()=>probe.state()));
  await use();
  await wait(()=>document.querySelector('.atc-lock.atc-open'));
  const frames=await page.evaluate(()=>probe.frames);
  await wait(n=>probe.frames>n+34,frames);
  const gaps=await page.evaluate(async()=>{
    const {doorSpec}=await import('/js/cardoor.js');
    const {player}=__atc, {c}=probe;
    const h=doorSpec(c.kind,0).handle;
    const {handL,handR}=player._cit.joints();
    return [handL,handR].map(v=>c.mesh.worldToLocal(v).distanceTo(h));
  });
  console.log('Wrist to handle (m)',gaps);
  assert.ok(gaps.every(n=>n<.28));
  await shot('lock');
  if (touch) await rotatePuzzle('.atc-lock.atc-open','portrait');
  await key('Escape');
  await wait(()=>!document.body.dataset.panelOpen && !probe.c.unlocked);
  await use();
  await wait(()=>document.querySelector('.atc-lock.atc-open'));
  for (const [i,peak] of peaks.entries()) {
    await wait(i=>document.querySelector('.alk-step b')?.textContent.startsWith((i+1)+'/'),i);
    const rail=await page.locator('.alk-rail').boundingBox();
    const x=rail.x+rail.width*(peak+72)/144,y=rail.y+rail.height/2;
    if (touch) await page.touchscreen.tap(x,y);
    else await page.mouse.click(x,y);
    await wait(()=>document.querySelector('.atc-lock')?.dataset.tone==='good');
    await press(page.locator('.alk-action'),()=>document.querySelector('.atc-lock')?.dataset.zone==='true');
  }
  await wait(()=>probe.c.theftAccess==='open' && !document.body.dataset.panelOpen);
  await page.evaluate(()=>{
    const {c}=probe, cos=Math.cos(c.heading), sin=Math.sin(c.heading), rear=c.len*.5+.97;
    probe.place(c.x+cos*.47+sin*rear,c.z-sin*.47+cos*rear);
    __atc.player.heading=c.heading;
  });
  await wait(()=>document.querySelector('#action-hint').textContent.includes('Otevřít kufr'));
  await use();
  await wait(()=>probe.c.mesh.getObjectByName('trunk-hinge') &&
    /Zavřít kufr|popruhy|upínací/i.test(document.querySelector('#action-hint').textContent));
  assert.equal(await page.evaluate(()=>probe.c.ignition),'off');
  await shot('trunk');
  await page.evaluate(()=>{
    const {c}=probe;
    probe.place(c.x-1.6*Math.cos(c.heading),c.z+1.6*Math.sin(c.heading));
  });
  await wait(()=>!document.querySelector('#action-hint').textContent.includes('kufr'));
  await use();
  await wait(()=>__atc.game.car===probe.c && !__atc.player.doorAnim);
  const state=await page.evaluate(()=>probe.state());
  console.log('Cabin',state);
  assert.equal(state.car[4],'off');
  await shortcut('b','Auto');
  await shot('cabin');
  const loot=await page.evaluate(async()=>(await import('/js/theft/cabin.js')).cabinFind(probe.c));
  await click(page.locator('.atc-pn-back.atc-open .atc-pn-body button').nth(loot.slot));
  await wait(id=>__atc.world.stores.bag.store.finds.has(id),loot.id);
  if (touch) await press(control('KeyF'),()=>document.querySelector('.atc-start'));
  else await page.keyboard.press('f',{delay:850});
  await wait(()=>document.querySelector('.atc-start'));
  await shot('start');
  if (touch) await rotatePuzzle('.atc-start.atc-open','start-portrait');
  for (let i=0;i<3;i++) {
    await wait(i=>document.querySelector('.atc-start')?.dataset.phase==='ready' &&
      document.querySelectorAll('.ats-ok').length===i,i);
    await press(page.locator('.ats-pad.ats-aim'),()=>document.querySelector('.atc-start')?.dataset.zone==='true');
  }
  await wait(()=>probe.c.ignition==='running' && probe.c.theftAccess==='started');
  console.log('Running',await page.evaluate(()=>probe.state()));
  await wait(()=>Math.hypot(__atc.worldMap.waypoint.x-probe.c.x,__atc.worldMap.waypoint.z-probe.c.z)>70);
  if (touch) {
    const box=await page.locator('.touch-pad').boundingBox();
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',
      touchPoints:[{x:box.x+box.width*.5,y:box.y+box.height*.13}]});
  } else await page.keyboard.down('w');
  try { await wait(()=>Math.hypot(probe.c.x-92800,probe.c.z-62087.1)>5); }
  finally {
    if (touch) await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await page.keyboard.up('w');
  }
  console.log('Driving',await page.evaluate(()=>probe.state()));
  await page.evaluate(()=>{
    const {x,z}=__atc.worldMap.waypoint,c=probe.c;
    Object.assign(c,{x,z,y:__atc.world.surfaceY(x,z,c.y).y,speed:0,_lat:0,yaw:0,vGround:0});
    c.mesh.position.set(x,c.y,z);
  });
  await wait(()=>__atc.world.ready(__atc.player.pos) && Math.abs(probe.c.speed)<.035,null,65000);
  await use();
  await wait(()=>!__atc.game.car && !__atc.player.exiting && !__atc.player.doorAnim);
  await contacts();
  await click(page.locator('.tt-contact'));
  await shot('delivery');
  await button(/Předat za/);
  await wait(()=>!__atc.vehicles.cars.has(probe.c) && !__atc.parked.includes(probe.c) && __atc.wallet.money()>2150);
  await shot('receipt');
  console.log('Sold',await page.evaluate(()=>{probe.check();return probe.state();}));
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error(error,errors.slice(0,3));
  if (page) {
    console.error(await page.evaluate(()=>window.probe?.state?.() ?? document.body.innerText.slice(0,500)).catch(()=>null));
    await shot('failed').catch(()=>{});
  }
  process.exitCode=1;
} finally {
  await session?.detach().catch(()=>{});
  await page?.close().catch(()=>{});
  await browser?.close();
  await server?.close();
}
