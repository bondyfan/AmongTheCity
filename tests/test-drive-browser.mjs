// One local game page. A temporary guest with no unlocked inventory or premium.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const out=process.env.ATC_TEST_DRIVE_FRAMES;
const abroad=process.argv.includes('--liege');
const seller=abroad?{to:'be-liege',x:-2334,z:-138624.7}:{to:'cz',x:1172,z:-2861.7};
if(out)await mkdir(out,{recursive:true});
let server,browser,page;
const wait=(fn,arg,timeout=30000)=>page.waitForFunction(fn,arg,{timeout});
const errors=[];
const check=()=>page.evaluate(()=>{
  const d=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  if(window.__atc?.graphicsApi!=='webgpu' || !(d instanceof GPUDevice) || __atc.net) throw Error('WebGPU inactive');
  return [__atc.graphicsApi,d.constructor.name,d.adapterInfo.vendor];
});
async function shot(name) {
  await check();
  if(out)await page.screenshot({path:join(out,name+'.jpg'),quality:88,timeout:14000});
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.on('console',m=>{ if(/WebGPU:|GPUValidation|Invalid ShaderModule|\[test-drive\]/.test(m.text())) {
    errors.push(m.text()); console.error(m.text().slice(0,320));
  }});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/'))return r.fulfill({json:{}});
    if(!u.startsWith(url)||r.request().method()!=='GET'||/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u))return r.abort();
    return r.continue();
  });
  await page.addInitScript(({to,x,z})=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x,z,h:0}}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to,from:'cz',
      pose:{x,z,heading:0},carry:{devPlace:to,live:{name:'Test',choice:{mode:'single',freeroam:true,realistic:true}}}}));
  },seller);
  await page.goto(url+'?devmode&loanCar=off&region='+seller.to,{waitUntil:'domcontentloaded'});
  await page.evaluate(async()=>{const t=await import('/js/worldclock.js');t.overrideTod(.55);t.overrideSky(.55);});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,180000);
  console.log('GPU',await check());
  if(await page.locator('.welcome-film').count())await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film'));
  await page.evaluate(async({x,z})=>{
    const a=window.__atc;
    Object.assign(a.player.pos,{x,z});
    Object.assign(a.player,{y:a.world.walkY(x,z),speed:0,vy:0,grounded:true});
    window.course=await import('/js/test-drive/course.js');
    window.originPoint={...a.player.pos};
    window.balance=a.wallet.money();
    window.dealerGarage=a.career.debug.garage.snapshot();
  },seller);
  async function begin(kind) {
    await wait(()=>__atc.world.stores.sales?.current() && __atc.player.grounded);
    await page.keyboard.press('b');
    await page.locator('[data-model='+kind+']').click({timeout:12000});
    if(kind!=='roadster')await page.locator('[aria-label="Zelená"]').click();
    await shot('panel-'+kind);
    await page.locator('.show-try').click();
    await wait(()=>__atc.game.car?.testDrive==='loan' || /mimo|nedostupná|nepodařilo/.test(document.querySelector('.show-test small')?.textContent));
    const status=await page.evaluate(()=>document.querySelector('.show-test small')?.textContent);
    assert.ok(!status,status);
    await wait(()=>__atc.game.car?.mesh.visible && !!document.querySelector('.td-hud'));
    await check();
    const actual=await page.evaluate(()=>{
      const a=__atc,c=a.game.car,g=a.career.debug.garage;
      window.temporary=c;
      return {kind:c.kind,color:c.color,buy:g.buy(c),offer:g.view(c).offer,driver:a.player.inCar===c,
        money:a.wallet.money()-balance,car:g.snapshot(),garage:dealerGarage,save:a.career.debug.snapshot().pos,
        length:a.world.circuit.course.length};
    });
    console.log('Trial',actual);
    assert.equal(actual.kind,kind);
    if(kind!=='roadster')assert.equal(actual.color,0x367062);
    assert.equal(actual.buy,false);assert.equal(actual.offer,null);assert.ok(actual.driver);
    assert.equal(actual.money,0);assert.deepEqual(actual.car,actual.garage);
    assert.ok(!actual.save || actual.save.x<50000);
  }
  await begin('silvia');
  await page.waitForTimeout(1300);
  assert.ok(await page.evaluate(()=>{
    const hud=document.querySelector('.td-hud').getBoundingClientRect();
    const hint=document.querySelector('.car-camera-hint')?.getBoundingClientRect();
    return !hint || !hint.width || hint.top>hud.bottom || hint.left>hud.right;
  }));
  await shot('start');
  await page.keyboard.down('w');
  try {
    await wait(()=>__atc.game.car.speed>10 && __atc.game.car.x>course.START.x+36,null,42000);
    console.log('W',await page.evaluate(()=>[__atc.game.car.speed,__atc.game.car.x,document.querySelector('.td-times b').textContent]));
  } finally { await page.keyboard.up('w'); }
  await shot('straight');
  await page.keyboard.press('r');
  await wait(()=>Math.abs(__atc.game.car.x-course.START.x)<1);
  const position=async(s,offset)=>{
    await page.evaluate(([s,offset])=>{
      const a=__atc,c=a.game.car,q=a.world.circuit.course.point(s,offset);
      const x=course.SITE.x+q.x,z=course.SITE.z+q.z;
      Object.assign(c,{x,z,y:a.world.surfaceY(x,z).y,heading:Math.atan2(-q.nz,q.nx),speed:0,yaw:0,_lat:0});
    },[s,offset]);
    await page.waitForTimeout(900);
  };
  await position(503,-14);
  assert.equal(await page.evaluate(()=>__atc.wanted.stars()),0);
  await shot('runoff');
  if(out) {
    for (const [s,name] of [[535,'stoupani'],[1440,'vlásenka'],[1702,'tribuna'],[2270,'dalnicni']]) {
      await position(s,0);
      await page.keyboard.press('c');
      await page.keyboard.press('c');
      await page.waitForTimeout(700);
      await shot(name);
    }
  }
  if(out && !abroad) {
    // Alternate camera for the overview only. Use the same WebGPU scene.
    await page.evaluate(()=>{
      const {camera}=__atc;
      const lookAt=window.restoreAim=camera.lookAt;
      camera.lookAt=function() {
        this.position.set(course.SITE.x,846,course.SITE.z+161);
        return lookAt.call(this,course.SITE.x,196,course.SITE.z);
      };
    });
    await page.waitForTimeout(1100);
    await shot('overview');
    await page.evaluate(()=>{__atc.camera.lookAt=window.restoreAim;});
    const trunks=await page.evaluate(()=>{
      const {world}=__atc;
      const obstacles=[],out=[];
      for(let s=0;s<world.circuit.course.length;s+=6) {
        const q=world.circuit.course.point(s);
        if(world.trunks.near(course.SITE.x+q.x,course.SITE.z+q.z,10,undefined,out))obstacles.push(s);
      }
      return obstacles;
    });
    console.log('Tree obstacles in loaded track chunks',trunks);
    assert.deepEqual(trunks,[]);
  }
  await page.keyboard.press('e');
  await wait(()=>!__atc.game.car && !__atc.player.inCar && __atc.player.grounded && __atc.world.stores.sales.current());
  assert.equal(await page.evaluate(()=>{
    const a=__atc;
    return !a.vehicles.cars.has(temporary) && !a.parked.includes(temporary) && a.wallet.money()===balance &&
      Math.hypot(a.player.pos.x-originPoint.x,a.player.pos.z-originPoint.z)<2;
  }),true);
  console.log('Return verified');
  await begin('roadster');
  if(out) {
    await page.evaluate(()=>{
      const a=__atc,c=a.game.car,x=course.SITE.x+course.GATE,z=course.SITE.z-272;
      Object.assign(c,{x,z,y:a.world.surfaceY(x,z).y,heading:0,speed:0,yaw:0,_lat:0});
    });
    await page.keyboard.press('c');
    await page.keyboard.press('c');
    await page.waitForTimeout(1000);
    await shot('gate');
  }
  await page.evaluate(()=>{
    const a=__atc,c=a.game.car,x=course.SITE.x+course.GATE,z=course.SITE.z-304;
    Object.assign(c,{x,z,y:a.world.surfaceY(x,z).y,heading:0,speed:14,yaw:0,_lat:0});
  });
  await page.keyboard.down('w');
  try { await wait(()=>__atc.wanted.stars()===6); }
  finally {await page.keyboard.up('w');}
  await shot('escape');
  assert.equal(await page.locator('#wanted .wt-star.on').count(),6);
  if(!abroad) {
    assert.equal(await page.evaluate(()=>__atc.game.car.testDrive),'stolen');
    await page.keyboard.press('e');
  }
  assert.equal(await page.evaluate(()=>__atc.wanted.victims()),0);
  await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.vehicles.cars.has(temporary));
  console.log('Flight',await page.evaluate(()=>[__atc.wanted.stars(),__atc.player.pos.x,__atc.wallet.money()-balance]));
  assert.equal(await page.evaluate(abroad=>__atc.wanted.stars()===6 &&
    (abroad?__atc.player.pos.z< -130000:__atc.player.pos.x>60000) && !__atc.parked.includes(temporary),abroad),true);
  assert.deepEqual(errors,[]);
  console.log('PASS');
} catch(e) {
  if(page && !page.isClosed()) {
    await shot('error').catch(()=>{});
    console.log(await page.evaluate(()=>[window.__atc?.graphicsApi,__atc?.game.mode,__atc?.player?.pos,
      document.querySelector('.show-test small')?.textContent,document.getElementById('action-hint')?.textContent]).catch(()=>null));
  }
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
