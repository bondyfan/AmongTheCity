// Isolated one-page touch fixture. No city, accounts or real game saves.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createServer } from 'vite';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const captures = process.env.CAPTURE_DIR;
let server, browser, page;
try {
  server = await createServer({server:{host:'127.0.0.1',port:5369,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0], errors=[];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(7500);
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',route=>{
    const u=route.request().url();
    if (u===url+'security') return route.fulfill({contentType:'text/html',body:
      '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/css/style.css"><body><canvas width="16" height="16"></canvas>'});
    return u.startsWith(url) ? route.continue() : route.abort();
  });
  await page.goto(url+'security');
  const gpu=await page.evaluate(async()=>{
    const adapter=await navigator.gpu?.requestAdapter();
    if (!adapter) return null;
    const device=await adapter.requestDevice();
    const context=document.querySelector('canvas').getContext('webgpu');
    context.configure({device,format:navigator.gpu.getPreferredCanvasFormat()});
    const ok=context.getConfiguration()?.device===device;
    return ok ? 'webgpu' : null;
  });
  assert.equal(gpu,'webgpu');
  console.log('Active API',gpu);
  const energy=await page.evaluate(async()=>{
    const {makePhone}=await import('/js/phone.js');
    const {makePhoneHome}=await import('/js/phone-home.js');
    const {createTheftSecurity}=await import('/js/theft/security/index.js');
    const {sweep}=await import('/js/theft/security/alarm.js');
    const {makeCarMesh}=await import('/js/vehicles.js');
    const {Bag}=await import('/js/stores/cart.js');
    const {withTrunkFinds}=await import('/js/hunting/trunk-finds.js');
    const wallet=await import('/js/wallet.js');
    wallet.setMoney(13000);
    const phone=makePhone({clock:()=>'14:32'});
    const phoneHome=makePhoneHome({phone,campaign:()=>null,balance:wallet.money});
    const car={kind:'octaviaCombi',owned:true,color:0xbbbbbb,look:1,_buySeed:42,x:22,y:3,z:12,heading:0};
    car.mesh=makeCarMesh(car.color,car.kind,car.look).group;
    const map={setWaypoint(x,z){this.waypoint={x,z};}};
    const bag=new Bag(withTrunkFinds(localStorage),'fixture');
    const net={online:true,uid:'owner',net:{joined:1},peers:new Set(),remotes:new Map()};
    const parked=[car], vehicles={cars:new Set(parked)};
    const security=createTheftSecurity({phone,phoneHome,owned:()=>car,bag,map,net,vehicles,
      parked:()=>parked,hasCargo:()=>false,player:{pos:{x:50,z:30},y:3}});
    window.fixture={phone,phoneHome,car,map,wallet,security,net};
    phone.show(phoneHome);
    const ctx=new OfflineAudioContext(2,24000,48000);
    sweep(car,{ctx,exterior:ctx.destination});
    const out=(await ctx.startRendering()).getChannelData(0);
    return {peak:Math.max(...out), tail:Math.max(...out.slice(17000).map(Math.abs))};
  });
  assert.ok(energy.peak>.01 && energy.peak<.25 && energy.tail===0);
  console.log('Offline alarm sweep',energy);
  const button=(name)=>page.getByRole('button',{name});
  await button('Ochrana').tap();
  const buttons=page.locator('.guard-item button');
  assert.equal(await buttons.count(),4);
  const balance=()=>page.evaluate(()=>fixture.wallet.money());
  const check=async()=>{
    const m=await page.evaluate(()=>{
      const body=document.querySelector('.atc-pn-body');
      return {overflow:body.scrollWidth-body.clientWidth,
        target:Math.min(...Array.from(body.querySelectorAll('button:not([hidden])'),b=>b.getBoundingClientRect().height))};
    });
    assert.ok(!m.overflow && m.target>=44,JSON.stringify(m));
  };
  await check();
  await buttons.nth(1).tap();
  assert.equal(await balance(),13000);
  if(captures) await page.screenshot({path:join(captures,'portrait.png')});
  await buttons.nth(1).tap();
  assert.equal(await balance(),11350);
  await button('Navigovat k vozu').tap();
  assert.deepEqual(await page.evaluate(()=>fixture.map.waypoint),{x:22,z:12});
  await page.setViewportSize({width:844,height:390});
  await page.evaluate(()=>fixture.phone.show(fixture.phoneHome));
  await button('Ochrana').tap();
  await buttons.nth(3).tap();
  await check();
  if(captures) await page.screenshot({path:join(captures,'landscape.png')});
  await buttons.nth(3).tap();
  assert.equal(await balance(),8450);
  await buttons.nth(0).tap();
  await buttons.nth(0).tap();
  assert.equal(await balance(),7500);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>fixture.phone.isOpen),false);
  const transfer=await page.evaluate(()=>{
    const {phone,phoneHome,security,car,net,map}=fixture;
    security.step(.15);
    const row=net.theftSecurity.packet().guard;
    const state={sync:1,joined:2,x:23,y:3,z:13,takeCar:{u:net.uid,id:row.id,n:11,stage:0}};
    net.peers.add('visitor');
    net.remotes.set('visitor',{uid:'visitor',state,lastSeen:performance.now()});
    const body=car.mesh.userData.body, before=body.children.length;
    security.step(.15);
    const lights=body.children.length-before;
    state.takeCar.stage=2;
    state.takeCar.grant=net.theftSecurity.packet().guard.grant;
    state.veh={k:'car',kd:car.kind,st:0,ride:'ride:1-2-3',x:22,z:12,cl:car.color+2**24};
    security.step(.15);
    state.x=state.veh.x=182;
    security.step(.2);
    security.step(1.7);
    phone.show(phoneHome);
    return {lights,visible:car.mesh.visible,x:map.waypoint.x,lit:!!document.querySelector('.ph-security.ph-missed')};
  });
  assert.deepEqual(transfer,{lights:2,visible:false,x:182,lit:true});
  await button('Ochrana').tap();
  await page.locator('.guard-id').waitFor();
  assert.match(await page.locator('.guard-state').innerText(),/Návrat/);
  assert.match(await page.locator('.guard-log').innerText(),/odcizen/);
  await check();
  if(captures) await page.screenshot({path:join(captures,'alert.png')});
  assert.deepEqual(await page.evaluate(()=>{
    const {net,security,car,map}=fixture;
    map.setWaypoint(-4,7);
    net.remotes.clear();
    security.step(2);
    return [car.mesh.visible,map.waypoint.x];
  }),[true,-4]);
  await page.touchscreen.tap(22,25);
  assert.equal(await page.evaluate(()=>fixture.phone.isOpen),false);
  assert.deepEqual(errors,[]);
  console.log('Touch, scrolling, confirmations, navigation, Escape and backdrop OK');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
