// One offline guest. Prepare a parked Fabia and a destination, then use
// the normal doors, driver's camera, ignition, phone and application controls.
// ATC_PUBLIC_CHECK=<release SHA> checks the unmodified public game.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const release=process.env.ATC_PUBLIC_CHECK, dir=process.env.CAPTURE_DIR;
let server, browser, page;
const errors=[];
const press=(key,delay=0)=>page.keyboard.press(key,{delay});
const wait=(fn,timeout=30000)=>page.waitForFunction(fn,null,{timeout});
const gpu=()=>page.evaluate(()=>{
  const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net)
    throw Error('Expected an offline WebGPU session');
  return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
});
const snapshot=async label=>{
  await gpu();
  const state=await page.evaluate(()=>{
    const {game,player,worldMap,navigation,phone,scene}=__atc;
    const handheld=scene.getObjectByName('Mobil v ruce');
    const key=game.car?.mesh.userData.cabin?.getObjectByName('Ignition key');
    return {car:game.car?.kind, seat:player.seat, ignition:game.car?.ignition,
      handheld:!!handheld?.visible, key:key?.position.toArray(),
      cabin:__atc.cam().cabin, mode:game.mode, phone:phone.isOpen && phone.screen.title,
      mounted:phone.isOpen && !!phone.dock, revision:phone.revision,
      route:navigation.route?.length, destination:navigation.destination, pin:worldMap.waypoint,
      panel:document.body.dataset.panelOpen, action:document.getElementById('action-hint')?.textContent};
  });
  console.log(label,JSON.stringify(state));
  if (dir) await page.screenshot({path:join(dir,label+'.jpg'),quality:90});
  return state;
};
const openPhone=async()=>{
  await press('p');
  await wait(()=>__atc.phone.isOpen && document.querySelector('.ph-app'));
};
const dismiss=async()=>{
  await press('Escape');
  await wait(()=>!__atc.phone.isOpen && !document.body.dataset.panelOpen);
};
try {
  if (dir) await mkdir(dir,{recursive:true});
  let url='https://amongthecity.com/';
  if (!release) {
    server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
    await server.listen();
    url=server.resolvedUrls.local[0];
  }
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block'});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{ if (/GPUValidation|Invalid ShaderModule|WGSL reader/.test(m.text())) errors.push(m.text().slice(0,200)); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(), u=req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || !['HEAD','GET'].includes(req.method()) ||
        /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-car-camera-used','1'); // Start outside for the manual camera switch.
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,preset:'medium',
      season:'summer',weather:'clear',mouseLook:false,volume:0,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Marek',realistic:true},look:'1-m06-m06',pos:{x:92774,z:62109,h:-1.9}}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  if (release) assert.equal(await page.locator('meta[name=atc-release]').getAttribute('content'),release);
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:160000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay'),180000);
  console.log('Active GPU',await gpu(),release || 'local');
  await page.evaluate(async local=>{
    if (local) {
      const clock=await import('/js/worldclock.js');
      clock.overrideTod(.54);
      clock.overrideSky(.54);
    }
    const {world,settings,traffic,player,vehicles,parked,fuel,worldMap}=__atc;
    await world.city.ensureTiles(92793,62098);
    settings.traffic=0;
    traffic.resetTrips();
    const h=Math.atan2(60,-6.11), x=92800, z=62083.7;
    const car=window.fabia=vehicles.add('fabia',x,z,h,0x264f7c);
    car.unlocked=true;
    car.ignition='off';
    car.y=world.surfaceY(x,z,player.y).y;
    fuel.fill(car,Infinity);
    parked.push(car);
    const px=x-1.66*Math.cos(h)-.38*Math.sin(h), pz=z+1.66*Math.sin(h)-.38*Math.cos(h);
    Object.assign(player.pos,{x:px,z:pz});
    Object.assign(player,{y:world.walkY(px,pz),heading:h-Math.PI/2,speed:0,vy:0,grounded:true});
    worldMap.setWaypoint(92420,62160);
  },!release);
  await wait(()=>__atc.world.ready(__atc.player.pos) && __atc.navigation.destination?.x===92420,90000);
  await openPhone();
  await wait(()=>__atc.scene.getObjectByName('Displej mobilu')?.visible);
  await page.waitForTimeout(650);
  const initial=await snapshot('pavement');
  assert.equal(initial.mounted,false);
  assert.ok(initial.handheld && initial.revision>0);
  assert.equal(await page.locator('.ph-nav').isVisible(),false);
  await dismiss();
  await press('e');
  await wait(()=>__atc.game.car===fabia && __atc.player.driverAction?.car===fabia && !__atc.player.doorAnim);
  await wait(()=>!__atc.player.driverAction.phone);
  await press('c');
  await wait(()=>__atc.cam().cabin && __atc.navigation.route?.length>1);
  await page.waitForTimeout(450);
  const seated=await snapshot('route');
  assert.equal(seated.ignition,'off');
  assert.equal(seated.handheld,false);
  // Opening the launcher while F is held cancels the gesture. Releasing
  // it over the app must neither start the engine nor toggle the lights.
  const lights=await page.evaluate(()=>fabia.headlights);
  await page.keyboard.down('f');
  await openPhone();
  await page.waitForTimeout(850);
  await page.keyboard.up('f');
  const apps=await snapshot('apps');
  assert.equal(apps.ignition,'off');
  assert.equal(apps.mounted,true);
  assert.equal(apps.handheld,false);
  assert.ok(apps.revision>initial.revision,'The dashboard receives the open phone screen');
  assert.equal(await page.evaluate(()=>fabia.headlights),lights);
  await page.getByRole('button',{name:'Jízdenky',exact:true}).click();
  await wait(()=>__atc.phone.screen===__atc.ticketScreen);
  await page.waitForFunction(v=>__atc.phone.revision>v,apps.revision);
  const tickets=await snapshot('tickets');
  assert.equal(tickets.mounted,true);
  await page.locator('.ph-nav').click();
  await wait(()=>!__atc.phone.isOpen && !document.body.dataset.panelOpen);
  assert.ok(await page.evaluate(()=>!__atc.phone.display && !__atc.phone.dock));
  await press('f');
  assert.equal(await page.evaluate(()=>fabia.ignition),'off');
  assert.notEqual(await page.evaluate(()=>fabia.headlights),lights);
  // Measure just the visual response of the body, excluding the suspension.
  await page.evaluate(()=>{
    const body=fabia.mesh.userData.body, x=fabia.x, z=fabia.z;
    window.startMotion={cranking:0,running:0,peak:0,travel:0};
    function sample() {
      const state=fabia.ignition, tilt=body.userData.bedTilt;
      if (state==='cranking'||state==='running') {
        if (tilt?.active) startMotion[state]=Math.max(startMotion[state],
          Math.hypot(body.rotation.x-tilt.x,body.rotation.z-tilt.z));
        startMotion.peak=Math.max(startMotion.peak,fabia.flare||0);
        startMotion.travel=Math.max(startMotion.travel,Math.hypot(fabia.x-x,fabia.z-z));
        if (state==='running' && !fabia.flare) return;
      }
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await page.keyboard.down('f');
  try {
    await page.waitForTimeout(740);
    const turn=await snapshot('start');
    assert.ok(turn.key?.every(Number.isFinite),'Physical key in the first-person cabin');
    assert.ok(Math.hypot(...turn.key.map((v,i)=>v-seated.key[i]))>.15,'Key moved from pocket into the ignition');
  } finally { await page.keyboard.up('f'); }
  await wait(()=>fabia.ignition==='running');
  await openPhone();
  await press('f',800);
  await dismiss();
  await wait(()=>!fabia.flare && !fabia.mesh.userData.body.userData.bedTilt?.active);
  const motion=await page.evaluate(()=>startMotion);
  console.log('Start motion',JSON.stringify(motion));
  assert.ok(motion.cranking>0 && motion.running>0 && motion.running<.02);
  assert.ok(motion.peak>.45 && motion.peak<=1);
  assert.ok(motion.travel<.02,'Starting must not move the parked car');
  await wait(()=>__atc.cam().cabin && __atc.navigation.route?.length>1);
  const restored=await snapshot('restored');
  assert.equal(restored.ignition,'running');
  assert.deepEqual(restored.pin,initial.pin);
  assert.deepEqual(restored.destination,initial.destination);
  await press('f',830);
  await wait(()=>fabia.ignition==='off');
  await press('e');
  // Open immediately after stepping out, even while the door is swinging
  // shut. The phone must stay open until the hand is free to hold it.
  await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.exiting);
  console.log('Door still closing',await page.evaluate(()=>!!__atc.player.doorAnim));
  await openPhone();
  await wait(()=>!__atc.player.doorAnim);
  await wait(()=>__atc.scene.getObjectByName('Displej mobilu')?.visible);
  assert.equal(await page.evaluate(()=>__atc.phone.isOpen),true);
  const card=await page.locator('.atc-phone').boundingBox();
  assert.ok(card);
  const outside=card.x>100 ? 64 : 1216;
  await page.mouse.move(card.x+card.width/2,card.y+50);
  await page.mouse.down();
  await page.mouse.move(outside,280,{steps:5});
  await page.mouse.up();
  assert.equal(await page.evaluate(()=>__atc.phone.isOpen),true,'Dragging out keeps the phone open');
  await page.mouse.click(outside,280);
  await wait(()=>!__atc.phone.isOpen && !__atc.scene.getObjectByName('Mobil v ruce'));
  await gpu();
  assert.deepEqual(errors,[]);
  console.log('PASS WebGPU, phone, entry, GPS, interrupted start, tickets, lights, restart, exit');
} catch (error) {
  if (page && await gpu().catch(()=>false)) await snapshot('failure').catch(()=>{});
  console.error(errors.slice(-4));
  throw error;
} finally {
  try { await browser?.close(); } finally { await server?.close(); }
}
