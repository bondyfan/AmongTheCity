// Disposable save in the local city. Stage the walk between encounters to
// make the sweep reproducible. Real phone, E, driver and passenger controllers.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { HALL } from '../js/welcome/story/m4/site.js';
import { HIDEOUT } from '../js/welcome/story/m5/site.js';
import { CAR, at, tags } from '../js/welcome/story/m5/layout.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
const errors=[];
const finish=process.argv.includes('--finish');
const button=name=>page.getByRole('button',{name,exact:true});
const key=k=>page.keyboard.press(k);
const wait=(fn,timeout=30000)=>page.waitForFunction(fn,null,{timeout});
const api=()=>page.evaluate(()=>window.__atc?.graphicsApi==='webgpu' &&
  !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device);
async function shot(name) {
  assert.ok(await api(),'Active WebGPU required');
  if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.jpg',quality:90});
}
async function stand(p) {
  await page.evaluate(({x,z})=>{
    const {player,world}=__atc;
    Object.assign(player.pos,{x,z});
    player.y=world.walkY(x,z);
    player.vy=0;
    player.grounded=true;
    player.mesh.position.set(x,player.y,z);
  },p);
}
const objective=async text=>{
  await page.waitForFunction(s=>document.querySelector('.kb-objective')?.textContent.includes(s),text,{timeout:42000});
  console.log(text);
};
try {
  server=await createServer({server:{host:'127.0.0.1',port:5575,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if (/\[welcome\]|GPUValidationError|\[Noční směna\]/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const req=r.request(), u=req.url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (!u.startsWith(url) || u.includes('/local-assets/') || !['HEAD','GET'].includes(req.method())) return r.abort();
    return r.continue();
  });
  await page.addInitScript(pos=>{
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',graphicsApi:'webgpu',mouseLook:false,
      season:'summer',weather:'clear',volume:.5,chatVoice:true,v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:5782,played:220,savedAt:10,
      freeCharacter:{name:'Zkušební řidič',realistic:true},pos,look:'1-m01-m01',
      welcome:{v:1,phase:'life',elapsed:220,kuba:{paid:true,outcome:'delivered'},
        next:{completed:true,won:true,offered:true,story:{through:4}}}}));
  },HALL);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  await button('Pokračovat, kde jsem skončil').click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),180000);
  assert.ok(await api(),'Active WebGPU required');
  console.log('WebGPU active');
  await key('p');
  await button('Kampaně').click();
  await button('Navigovat na začátek mise 5').click();
  await stand(at(-12.15,2.4));
  await button('Začít').waitFor();
  assert.equal(await page.locator('.kb-objective').count(),0);
  await button('Začít').click();
  await objective('K vratům 05');
  const plate=await page.evaluate(()=>{
    const car=__atc.parked.find(c=>c.story && c.kind==='bmw');
    window.testBMW=car;
    return car.mesh.userData.registration;
  });
  console.log('BMW',plate,await page.evaluate(()=>__atc.tod));
  await wait(()=>document.querySelector('.kb-subtitle')?.textContent.includes('Červený'));
  await shot('m5-car');
  await stand(at(-3.7,6.1));
  await wait(()=>document.querySelector('.kb-subtitle')?.textContent.includes('světlo'));
  await shot('m5-beam');
  console.log('Door sill',await page.evaluate(()=>{
    const root=__atc.scene.getObjectByName('Noční směna · výdej');
    return root.position.y-__atc.world.walkY(root.position.x,root.position.z);
  }));
  // Wait for the beam to move away from the handle.
  await wait(()=>Math.abs(__atc.scene.getObjectByName('Kamera 05').position.x)<.2);
  await wait(()=>Math.abs(__atc.scene.getObjectByName('Kamera 05').position.x)>1.9);
  await stand(at(0,1.08));
  await objective('Zvedni');
  await key('e');
  await objective('Vejdi do haly');
  await page.waitForTimeout(1200);
  await page.keyboard.down('w');
  await objective('Najdi doklady');
  await page.keyboard.up('w');
  await shot('m5-entry');
  await stand(at(-3.97,-5.7));
  await objective('Prohledej šanony');
  await shot('m5-bay');
  await key('e');
  await wait(()=>document.querySelector('aside[aria-label="Doklady z haly"]')?.textContent.includes('SPZ'));
  await shot('m5-list');
  await stand(at(3,-4.7));
  await objective('Prohlédni stůl');
  await key('e');
  await wait(()=>document.querySelector('aside[aria-label="Doklady z haly"]')?.textContent.includes('Náhrada za Kubu'));
  await shot('m5-drivers');
  await objective('Otoč fotku');
  await key('e');
  await wait(()=>document.querySelector('aside[aria-label="Doklady z haly"] img')?.naturalWidth>0);
  await shot('m5-photo');
  const i=tags(plate).indexOf(plate);
  await stand(at((i-1)*3.6,-10.65));
  await objective('Vzít klíč '+plate);
  await shot('m5-keys');
  await key('e');
  await objective('Nastup do červeného');
  assert.ok(await page.evaluate(()=>__atc.wanted.stars()>0),'Alarm must start a search');
  await shot('m5-alarm');
  await wait(()=>window.testBMW.seats?.[1]?.inCar===window.testBMW,15000);
  await stand({x:CAR.x-Math.cos(CAR.h)*1.95,z:CAR.z+Math.sin(CAR.h)*1.95});
  await key('e');
  await wait(()=>__atc.game.car===window.testBMW);
  await objective('Nastartuj');
  await wait(()=>!__atc.player.doorAnim);
  await page.waitForTimeout(300);
  await page.keyboard.down('f');
  await wait(()=>__atc.game.car?.ignition==='running',12000);
  await page.keyboard.up('f');
  await shot('m5-escape');
  if (finish) {
    await page.keyboard.down('w');
    await page.waitForFunction(p=>Math.hypot(testBMW.x-p.x,testBMW.z-p.z)>7,CAR,{timeout:15000});
    await page.keyboard.up('w');
    await page.keyboard.down(' ');
    await wait(()=>Math.abs(testBMW.speed)<.1,15000);
    await page.keyboard.up(' ');
    console.log('BMW drove out of its stall');
    // Isolate the ending. This does not benchmark the chase, the journey
    // or police AI. Only in this disposable, offline browser profile.
    await page.evaluate(async ({x,z,h})=>{
      const {world,wanted}=__atc;
      await world.city.ensureTiles(x,z);
      world.terrain.ensure(x,z,2400);
      const y=world.surfaceY(x,z).y;
      Object.assign(testBMW,{x,y,z,heading:h,speed:0,_lat:0});
      testBMW.mesh.position.set(x,y,z);
      testBMW.mesh.rotation.y=h;
      wanted.clear();
    },HIDEOUT);
    await objective('Vystup a zamkni');
    await shot('m5-stop');
    await key('e');
    await objective('Zamkni BMW na noc');
    await key('e');
    await objective('BMW je v bezpečí');
    await page.waitForTimeout(2400);
    await shot('m5-outro');
    await wait(()=>__atc.career.kubaCampaign()?.next.story.through===5);
  } else {
    await key('p');
    await button('Kampaně').click();
    await button('Ukončit misi').click();
  }
  await wait(()=>!document.querySelector('.kb-objective'));
  assert.ok(await api());
  const result=await page.evaluate(()=>({
    money:__atc.wallet.money(),through:__atc.career.kubaCampaign().next.story.through,
    removed:!__atc.vehicles.cars.has(testBMW) && !__atc.parked.includes(testBMW) && !testBMW.mesh.parent,
    parked:__atc.vehicles.cars.has(testBMW) && __atc.parked.filter(c=>c===testBMW).length===1 &&
      !!testBMW.mesh.parent && testBMW.delivered===5 && !testBMW.unlocked && !testBMW.owned,
    clean:!testBMW.seats?.some(Boolean) && !__atc.scene.getObjectByName('Noční směna · výdej') && !__atc.world.storyCoach,
    onFoot:!__atc.player.inCar && !__atc.game.car,
  }));
  assert.deepEqual(result,{money:5782,through:finish ? 5 : 4,removed:!finish,parked:finish,clean:true,onFoot:true});
  assert.equal(await page.evaluate(()=>__atc.wanted.heat()),0);
  if (finish) {
    await key('p');
    await button('Kampaně').click();
    await button('Navigovat na začátek mise 6').waitFor();
    await shot('m5-next');
  }
  assert.deepEqual(errors,[]);
  console.log('WebGPU, phone, evidence, passenger, ignition, '+(finish ? 'staged arrival' : 'cancellation'),result);
} catch(error) {
  console.error(errors.slice(-5));
  if (page && !page.isClosed() && await api().catch(()=>false)) {
    await shot('m5-error').catch(()=>{});
    console.error(await page.evaluate(()=>({
      hint:document.querySelector('.kb-objective')?.textContent, foot:__atc.player?.pos,
      engine:testBMW?.ignition, speed:testBMW?.speed, yaw:testBMW?.yaw, door:!!__atc.player?.doorAnim,
      subtitle:document.querySelector('.kb-subtitle')?.textContent, story:__atc.career?.kubaCampaign()?.next?.story,
      kuba:window.testBMW?.seats?.[1]?.boarding?.phase, msg:document.body.innerText.slice(-330),
    })).catch(()=>{}));
  }
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
