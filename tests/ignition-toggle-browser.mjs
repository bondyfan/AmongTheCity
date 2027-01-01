// One temporary guest. Run under atc-heavy, optionally with --touch and
// PLAYWRIGHT_MODULE pointing to the local playwright-core/index.mjs.
import { createServer } from 'vite';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const touch = process.argv.includes('--touch');
const errors = [];
let server, browser, page;
const wait = (fn,arg,timeout=24000) => page.waitForFunction(fn,arg,{timeout});
const key = k => page.keyboard.press(k);
const control = code => page.locator('.touch-actions [data-control="'+code+'"]');
const tap = () => touch ? control('KeyF').tap() : key('f');
const hold = async (letter='f', ms=820) => {
  if (!touch) return page.keyboard.press(letter,{delay:ms});
  const rect=await control('Key'+letter.toUpperCase()).boundingBox();
  assert.ok(rect);
  const cdp=await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',
      touchPoints:[{x:rect.x+rect.width/2,y:rect.y+rect.height/2}]});
    await page.waitForTimeout(ms);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  } finally { await cdp.detach(); }
};
const state = async label=>{
  const result=await page.evaluate(()=>probe.state());
  console.log(label,JSON.stringify(result));
  return result;
};
const shot = async (name,view) => {
  if (!process.env.CAPTURE_DIR) return;
  const n=await page.evaluate(v=>{probe.check();probe.view=v;return probe.frames;},view);
  await wait(n=>probe.frames>n+4,n);
  await page.screenshot({path:join(process.env.CAPTURE_DIR,(touch?'touch-':'')+name+'.jpg'),quality:92,
    style:view?'body > *:not(#atc-webgpu):not(script):not(style){visibility:hidden!important}#atc-webgpu{visibility:visible!important}':undefined});
  await page.evaluate(()=>{probe.view=null;});
};
const photos=async (label,on)=>{
  await wait(on=>probe.last?.on===on && probe.last.beams===+on,on);
  await shot(label+'-front',[[3.7,1.35,-6.8],[0,.8,-1],31]);
  await shot(label+'-road',[[5,4.7,5],[0,.25,-6],49]);
};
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
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Řidič',realistic:true},pos:{x:92774,z:62109,h:1.67}}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:45000});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,180000);
  console.log('GPU',await page.evaluate(async()=>{
    function check() {
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
      return device;
    }
    const device=check();
    const clock=await import('/js/worldclock.js');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {carAudioState}=await import('/js/caraudio.js');
    const {world,camera,player,traffic,settings,game,vehicles,wallet,fuel}=__atc;
    const p=window.probe={frames:0,check,samples:[],paid:0};
    p.time=t=>{clock.overrideTod(t);clock.overrideSky(t);};
    p.time(.54);
    settings.traffic=0;traffic.resetTrips();
    const c=p.car=vehicles.add('octavia',92800,62087.1,Math.atan2(60,-6.11),0x2061aa);
    c.unlocked=true;c.ignition='off';c.y=world.surfaceY(c.x,c.z,player.y).y;
    fuel.fill(c,Infinity);c._fuel=20;
    game.car=c;player.setInCar(c);
    wallet.onChange((_, delta, label)=>{ if (label==='palivo') p.paid-=delta; });
    p.hint=()=>document.getElementById('action-hint').textContent;
    p.state=()=>{
      check();
      return {ignition:c.ignition,speed:c.speed,lat:c._lat,yaw:c.yaw,ground:c.vGround,lights:c.headlights,
        fuel:c._fuel,paid:p.paid,damage:c.damage,seat:player.seat,driver:c.seats[0]===player,
        rpm:carAudioState().drivetrain?.rpm??0,radio:document.getElementById('radio').dataset.state,
        hint:p.hint(),frame:p.last};
    };
    const local=(x,y,z)=>c.mesh.localToWorld(camera.position.clone().set(x,y,z));
    const draw=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if(this.device!==device || frame.camera!==camera) return draw.call(this,frame);
      const old=p.view && [camera.position.clone(),camera.quaternion.clone(),camera.fov];
      if(p.view) {
        const [eye,at,angle]=p.view;
        camera.position.copy(local(...eye)); camera.lookAt(local(...at));
        camera.fov=angle;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      try {
        const result=draw.call(this,frame);
        p.frames++;
        let beams=0;
        for(let i=0;i<this.frame[47];i++) if(this.frame[91+12*i]>0 && this.frame[84+12*i]>0) beams++;
        p.last={on:c.mesh.userData.carState.body.userData.headlights,beams,brake:c.mesh.userData.carState.brake,
          night:__atc.sky.nightK};
        if(p.samples.length<600)p.samples.push(p.last);
        return result;
      } finally {
        if(old) {
          camera.position.copy(old[0]);camera.quaternion.copy(old[1]);camera.fov=old[2];
          camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
        }
      }
    };
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
  }));
  await wait(()=>probe.frames>12 && __atc.world.ready(__atc.player.pos),null,65000);
  await state('seated');
  if (touch) assert.equal(await control('KeyU').isVisible(),false);
  await shot('hud');
  await tap();
  assert.equal((await state('day tap')).ignition,'off');
  await photos('day-on',true);
  await tap(); await photos('day-off',false);
  await page.evaluate(()=>{probe.time(.001);});
  await wait(()=>probe.last.night>.95);
  await photos('night-off',false);
  await tap();await photos('night-on',true);
  await page.evaluate(()=>{probe.samples=[];});
  await hold('f',1750);
  await wait(()=>probe.car.ignition==='running');
  assert.ok(await page.evaluate(()=>probe.samples.length>1 && probe.samples.every(s=>s.on && s.beams===1)));
  await state('held through firing');
  await page.keyboard.down('f');
  await key('m');await wait(()=>__atc.worldMap.open);
  await page.waitForTimeout(730);
  await key('m');await wait(()=>!__atc.worldMap.open);
  await page.keyboard.up('f');
  assert.equal((await state('map during hold')).ignition,'running');
  // Instant seating skips the usual auto-tune. External streams stay blocked.
  await key('r');
  await wait(()=>document.querySelector('#radio [data-radio="power"]').getAttribute('aria-pressed')==='true');
  await photos('before-shutdown',true);
  await hold();
  await wait(()=>probe.car.ignition==='off' && document.getElementById('radio').dataset.state==='off');
  await photos('after-shutdown',false);
  assert.equal((await state('engine, lights and radio off')).lights,false);
  await hold();await wait(()=>probe.car.ignition==='running');
  assert.equal((await state('restart while seated')).radio,'off');
  await tap();await photos('manual-lights',true);
  await page.evaluate(async()=>{
    const {indexPumps,pumpAt}=await import('/js/pumps.js');
    const {x,z}=probe.car;
    const pump={t:'fuel',n:'Benzina',p:[x,z],cv:[x,z,0,1,6,6]};
    indexPumps([pump]);
    if(pumpAt(__atc.world.city,x,z)!==pump)throw Error('Missing fixture');
  });
  await wait(label=>probe.hint().includes(label),touch?'Doplnit':'doplnění');
  await shot('pump');
  await tap();
  const before=await state('pump tap');
  assert.equal(before.ignition,'running');
  assert.equal(before.lights,false);
  await page.evaluate(()=>{probe.samples=[];});
  await hold();await wait(()=>probe.car.ignition==='off');
  const off=await state('pump engine off');
  assert.equal(off.fuel,before.fuel);
  assert.equal(off.paid,0);
  assert.ok(await page.evaluate(()=>probe.samples.every(s=>!s.on && !s.beams)));
  await page.keyboard.down('w');await page.waitForTimeout(370);await page.keyboard.up('w');
  assert.equal((await state('no drive')).speed,0);
  await hold('u',1400);
  const after=await state('fuel');
  assert.ok(after.fuel>off.fuel && after.paid>0);
  assert.equal(after.ignition,'off');
  await wait(label=>probe.hint().includes('nastartování') && probe.hint().includes(label),touch?'Doplnit':'doplnění');
  await shot('pump-off');
  await page.keyboard.down('f');
  await key('e');
  await wait(()=>!__atc.game.car && !__atc.player.exiting && !__atc.player.doorAnim);
  await page.keyboard.up('f');
  assert.equal((await state('exit during hold')).ignition,'off');
  await key('e');
  await wait(()=>__atc.game.car===probe.car && !__atc.player.doorAnim);
  await hold();await wait(()=>probe.car.ignition==='running');
  assert.equal((await state('restart')).fuel,after.fuel);
  await page.keyboard.down('w');
  await wait(()=>probe.car.speed>4);
  await tap();
  await wait(()=>probe.last.on===false && !probe.last.beams);
  await hold();
  const moving=await state('moving hold');
  assert.ok(moving.speed>0 && moving.ignition==='running' && !moving.lights);
  await page.keyboard.up('w');await page.keyboard.down('s');
  await wait(()=>probe.last.brake && !probe.last.on && !probe.last.beams);
  await state('brake only');
  await page.keyboard.up('s');
  assert.deepEqual(errors,[]);
  console.log('PASS',touch?'touch':'keyboard','WebGPU, tap, hold, day/night, radio, map, pump, exit, motion, brake');
} catch(error) {
  console.error(errors.slice(0,5),await page?.evaluate(()=>window.probe?.state?.() ?? document.body.innerText.slice(-350)).catch(()=>null));
  throw error;
} finally {
  try {await browser?.close();} finally {await server?.close();}
}
