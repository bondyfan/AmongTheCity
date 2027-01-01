// One disposable offline Frank, Chrome with hardware WebGPU, default quality.
// Run with atc-heavy. No caller injects a passenger, animates a door or sets
// the mission phase. Only the player's initial save, stops and time are fixtures.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { TURN } from '../js/welcome/kuba/route.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server, browser, page;
const errors = [];
const wait = (fn,timeout=45000) => page.waitForFunction(fn,null,{timeout});
const button = name => page.getByRole('button',{name,exact:true});
const press = key => page.keyboard.press(key);
const slot = 'atc-save-free-p-'+'d'.repeat(32);
async function gpu() {
  const hardware = await page.evaluate(()=>{
    const d = document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    const a = d?.adapterInfo;
    if (window.__atc?.graphicsApi!=='webgpu' || !(d instanceof GPUDevice) || !a?.vendor ||
        a.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(a.description)) return false;
    return [a.vendor,a.architecture,a.description];
  });
  assert.ok(hardware,'Hardware WebGPU is mandatory');
  return hardware;
}
async function status(label) {
  await gpu();
  console.log(label,await page.evaluate(()=>{
    const {game:{car},player,career,scene,wanted,worldMap}=__atc;
    const {phase,kuba,elapsed}=career.kubaCampaign();
    return {phase,elapsed,route:kuba.enRoute,called:kuba.called,outcome:kuba.outcome,picked:kuba.picked,
      player:player.pos,car:car && [car.x,car.z,car.speed,car.ignition,car.seats?.[1]?.boarding?.phase],
      actor:scene.getObjectByName('Kuba')?.position.toArray(),gps:worldMap.waypoint,
      stars:wanted.stars(),search:wanted.searching(),trace:window.trace,
      hint:document.querySelector('.kb-trip,.wn-strip:not([hidden]),.kb-failure,.kb-line')?.textContent};
  }));
}

async function place(gap,occupied=0) {
  await gpu();
  return page.evaluate(({gap,occupied})=>{
    const {game:{car},player,world,scene}=__atc;
    if (!car || car!==player.inCar || player.seat!==0) throw Error('Driver required');
    const k=scene.getObjectByName('Kuba').position;
    const x=k.x,z=k.z+gap;
    Object.assign(car,{x,z,y:world.surfaceY(x,z).y,heading:1.93,speed:0,_lat:0,yaw:0});
    Object.assign(player.pos,{x,z});
    if (car.seats[1] && !car.seats[1].fixture) throw Error('Refusing to overwrite an actor');
    car.seats.length=1;
    while (car.seats.length<=occupied) car.seats.push({fixture:true});
    return Math.hypot(car.x-k.x,car.z-k.z);
  },{gap,occupied});
}
async function waiting(gap,occupied) {
  const start = await page.evaluate(()=>__atc.career.kubaCampaign().elapsed);
  await page.waitForFunction(t=>__atc.career.kubaCampaign().elapsed>t+1.6,start);
  const state=await page.evaluate(()=>{
    const {game:{car},career,scene}=__atc, k=scene.getObjectByName('Kuba').position;
    return [career.kubaCampaign().phase,!!career.kubaCampaign().kuba.picked,
      car.seats.slice(1).filter(p=>p?.fixture).length,Math.hypot(car.x-k.x,car.z-k.z)];
  });
  assert.deepEqual(state.slice(0,3),['explore',false,occupied]);
  assert.ok(Math.abs(state[3]-gap)<.05,JSON.stringify(state));
  console.log('wait',state);
}

async function board() {
  await page.evaluate(()=>{
    const {scene,game:{car}}=__atc;
    const k=scene.getObjectByName('Kuba');
    const t=window.trace={phases:[],maxSpeed:0,opened:0,steps:0};
    const origin=k.position.clone();
    function observe() {
      const rider=car.seats[1];
      if (rider?.mesh===k) {
        const phase=rider.boarding?.phase;
        if (phase && !t.phases.includes(phase)) t.phases.push(phase);
        if (phase==='walk') {
          t.steps++;
          t.maxSpeed=Math.max(t.maxSpeed,rider.speed);
          t.ran=Math.max(t.ran||0,origin.distanceTo(k.position));
        }
        if (car._door?.seat===1) t.opened=Math.max(t.opened,car._door.k);
        if (rider.inCar===car && !rider.doorAnim) {
          t.seated=rider.seat===1 && k.parent===(car.mesh.userData.body??car.mesh);
          t.shut=!car._door?.k;
          return;
        }
      }
      requestAnimationFrame(observe);
    }
    observe();
  });
  assert.equal(await place(10),10);
  await wait(()=>window.trace.seated && __atc.career.kubaCampaign().kuba.picked);
  await status('boarded');
  const result=await page.evaluate(()=>[trace,__atc.worldMap.waypoint]);
  assert.ok(result[0].ran>4 && result[0].steps>3 && result[0].maxSpeed>2.5);
  assert.ok(result[0].opened>.8 && result[0].shut);
  assert.deepEqual(result[1],TURN);
}

async function retryAfterStar(label) {
  await page.evaluate(()=>{__atc.wanted.add(18);});
  const failure=page.locator('.kb-failure');
  await failure.waitFor();
  assert.match(await failure.innerText(),/policie/i);
  await status(label);
  assert.deepEqual(await page.evaluate(()=>[__atc.wallet.money(),__atc.wanted.stars(),
    !!__atc.career.kubaCampaign().kuba.paid,!!__atc.career.kubaCampaign().kuba.picked]),[7350,1,false,false]);
  await button('Opakovat misi').click();
  await wait(()=>__atc.game.car && !__atc.wanted.stars() && __atc.career.kubaCampaign().kuba.enRoute &&
    __atc.scene.getObjectByName('Kuba') && !document.querySelector('.kb-rewind'));
  await status('retry');
  assert.ok(await page.evaluate(()=>{
    const {game:{car},player}=__atc;
    return car===player.inCar && !car.seats[1] && Math.hypot(car.x-892.5,car.z+494.5)<.2;
  }));
}

try {
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block'});
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack?.slice(0,450));});
  page.on('console',m=>{if (/\[welcome\]|GPUValidation|Invalid ShaderModule|WGSL reader/.test(m.text()))
    errors.push(m.text().slice(0,320));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(),u=req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || !['HEAD','GET'].includes(req.method()) ||
        /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(slot=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',mouseLook:false,v:2,season:'summer',weather:'clear'}));
    localStorage.setItem(slot,JSON.stringify({v:3,money:7350,played:50,savedAt:10,tod:.5,
      freeCharacter:{name:'Frank',realistic:true},look:'1-m06-m06',
      pos:{x:893,z:-492.7,h:1.82},car:{kind:'octavia',x:892.5,z:-494.5,h:1.82,color:0x2061aa,fuel:40},
      welcome:{v:1,phase:'explore',elapsed:50}}));
  },slot);
  await page.goto(url+'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:90000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click();
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
    !document.getElementById('enter-overlay'),180000);
  console.log('GPUDevice',await gpu());
  await wait(()=>__atc.career.welcomeReady() && __atc.career.debug.garage.car?.owned,60000);
  assert.ok(await page.evaluate(slot=>!__atc.net && __atc.career.debug.store.key===slot,slot));
  await status('loaded');
  await press('e');
  await wait(()=>__atc.game.car && !__atc.player.doorAnim,22000);
  if (await page.evaluate(()=>__atc.game.car.ignition==='off')) await page.keyboard.press('f',{delay:850});
  await wait(()=>__atc.game.car.ignition==='running',12000);
  await page.evaluate(()=>{
    window.standDown=[];
    __atc.wanted.onStars((stars,prev,why)=>{if (!stars) standDown.push(why);});
    __atc.wanted.add(18);
    __atc.career.kubaCampaign().elapsed=120;
  });
  await page.locator('.kb-banner').waitFor();
  await press('Enter');
  await page.locator('.kb-postponed').waitFor({timeout:8000});
  await status('wanted call');
  await press('x');
  await wait(()=>!__atc.phone.isOpen && __atc.wanted.stars()===1,8000);
  assert.deepEqual(await page.evaluate(()=>{
    const w=__atc.career.kubaCampaign();
    return [w.phase,!!w.kuba.awaitClean,!!w.kuba.origin,!!w.kuba.picked,!!w.kuba.enRoute,!!document.querySelector('.kb-failure')];
  }),['explore',true,false,false,false,false]);
  // Simulate the missing stretch of driving away from the city patrol.
  // Sample real police sight at the refuge and advance just the search
  // clock. Standing at the call site can lead to arrest before it blinks.
  const search=await page.evaluate(()=>{
    const {wanted,police,game:{car}}=__atc;
    const refuge={car,police,onFoot:false,x:car.x+2000,z:car.z};
    let blink=false;
    for (let i=0;i<252 && wanted.stars();i++) {
      wanted.confirmSight(refuge,police);
      wanted.update(.25,refuge);
      blink ||= wanted.searching();
    }
    return [!!police,blink,wanted.stars(),wanted.searching()];
  });
  assert.deepEqual(search,[true,true,0,false]);
  await page.locator('.kb-banner').waitFor();
  assert.deepEqual(await page.evaluate(()=>standDown),['escaped']);
  await press('Enter');
  await page.locator('.kb-line .kb-yes').waitFor();
  await press('1');
  await wait(()=>__atc.career.kubaCampaign().kuba.enRoute && __atc.scene.getObjectByName('Kuba'));
  await status('agreed');
  await place(10.2);
  await waiting(10.2,0);
  await retryAfterStar('police before pickup');
  await place(9,3);
  await waiting(9,3);
  await place(9,1);
  await waiting(9,1);
  await board();
  const before=await page.evaluate(()=>__atc.game.car.x);
  await page.keyboard.down('w');
  try { await page.waitForFunction(x=>__atc.game.car.x<x-3,before,{timeout:16000}); }
  finally { await page.keyboard.up('w'); }
  await status('moving');
  assert.ok(await page.evaluate(()=>__atc.game.car.seats[1]?.inCar===__atc.game.car));
  await retryAfterStar('police during ride');
  await board();
  await page.evaluate(()=>__atc.wanted.add(18));
  await button('Pokračovat ve volné hře').click();
  await wait(()=>!document.querySelector('.kb-failure') && __atc.wanted.stars()>0);
  await status('continued');
  assert.deepEqual(await page.evaluate(()=>[__atc.career.kubaCampaign().phase,__atc.wallet.money(),
    !!__atc.game.car.seats[1],!!document.querySelector('.kb-banner')]),['explore',7350,false,false]);
  assert.deepEqual(errors,[]);
  console.log('PASS');
} catch(error) {
  if (page) await status('diagnostics').catch(()=>{});
  console.error(errors.slice(-6));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
