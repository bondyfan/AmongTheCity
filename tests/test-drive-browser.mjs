// One local game page. A temporary guest with no unlocked inventory or premium.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { checkTrialDrift } from './test-drive-drift-browser.mjs';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const out=process.env.ATC_TEST_DRIVE_FRAMES;
const abroad=process.argv.includes('--liege');
const drift=process.argv.includes('--drift');
const preset=process.argv.includes('--ultra')?'ultra':'medium';
const photos=process.argv.includes('--cuzk');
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
    if(photos && u.startsWith('https://ags.cuzk.gov.cz/arcgis1/services/ORTOFOTO/MapServer/WMSServer?') &&
        r.request().method()==='GET') {
      const params=new URL(u).searchParams;
      const [x,y]=params.get('BBOX').split(',').map(Number);
      if(params.get('WIDTH')==='2400' && x>16.64 && x<16.69 && y>49.07 && y<49.11)return r.continue();
    }
    if(u.startsWith(url+'account/'))return r.fulfill({json:{}});
    if(!u.startsWith(url)||r.request().method()!=='GET'||/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u))return r.abort();
    return r.continue();
  });
  await page.addInitScript(({to,x,z,preset})=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    if(sessionStorage.getItem('trial-setup'))return;
    sessionStorage.setItem('trial-setup','1');
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset,v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    const save={v:3,money:2500,played:130,savedAt:10,pos:{x,z,h:0},onb:{done:true},
      lsd:2,guns:[{slot:1,rounds:3,reserve:6}],
      car:{kind:'octavia',x:x+51,z:z+25,h:0,color:0xbda112,look:7,damage:.22,fuel:23,seed:555}};
    localStorage.setItem(to==='cz'?'atc-save-free':'atc-save-free-'+to,JSON.stringify(save));
    if(to!=='cz')localStorage.setItem('atc-save-free',JSON.stringify({...save,money:3200,pos:null,car:null,lsd:0,guns:[]}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to,from:'cz',
      pose:{x,z,heading:0},carry:{devPlace:to,live:{name:'Test',lsd:save.lsd,guns:save.guns,
        choice:{mode:'single',freeroam:true,realistic:true}}}}));
  },{...seller,preset});
  await page.goto(url+'?devmode&loanCar=off&region='+seller.to,{waitUntil:'domcontentloaded'});
  await page.evaluate(async()=>{const t=await import('/js/worldclock.js');t.overrideTod(.55);t.overrideSky(.55);});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,180000);
  console.log('GPU',await check(),preset);
  if(await page.locator('.welcome-film').count())await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film'));
  await page.evaluate(async({x,z})=>{
    const a=window.__atc;
    Object.assign(a.player.pos,{x,z});
    Object.assign(a.player,{y:a.world.walkY(x,z),speed:0,vy:0,grounded:true});
    window.course=await import('/js/test-drive/course.js');
    window.originPoint={...a.player.pos};
    a.wallet.setMoney(2577); // newer than the disk snapshot
    window.balance=a.wallet.money();
    window.dealerGarage=a.career.debug.garage.snapshot();
  },seller);
  let original;
  async function cross(to) {
    await page.waitForURL(u=>(u.searchParams.get('region')??'cz')===to,{timeout:35000});
    await page.evaluate(async()=>{const t=await import('/js/worldclock.js');t.overrideTod(.55);t.overrideSky(.55);});
    await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
      !document.getElementById('enter-overlay'),null,180000);
    console.log('Region',to,await check());
    await page.evaluate(async()=>{
      window.course=await import('/js/test-drive/course.js');
      window.balance=__atc.wallet.money();
      window.dealerGarage=__atc.career.debug.garage.snapshot();
    });
  }
  async function begin(kind,cancel) {
    await wait(abroad
      ? ()=>[...__atc.world.stores.sales.lots.values()].some(l=>l.shop.stock && l.shop.cars.length)
      : ()=>__atc.world.stores.list.some(r=>r.key===2957877839 && r.full?.shop.cars.length));
    await page.evaluate(({kind,abroad,seller})=>{
      const {world,player}=__atc, stores=world.stores;
      const standAt=({x,z})=>{
        Object.assign(player.pos,{x,z});
        Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,grounded:true});
      };
      const shop=abroad ? [...stores.sales.lots].find(([p])=>p.x===seller.x && p.z===seller.z)[1].shop
        : stores.list.find(r=>r.key===2957877839).full.shop;
      if (abroad) {
        standAt(seller);
        for(let i=1;i<shop.floors && !shop.cars.some(e=>e.car.kind===kind);i++) {
          if (!stores.sales.target()?.desk) throw Error('Missing forecourt control');
          stores.sales.open();
        }
      }
      const {car,st}=shop.cars.find(e=>e.car.kind===kind);
      const point=shop.layout?.points.find(p=>p.slot===st.slot);
      standAt(point ?? {x:car.x-3.25*Math.sin(car.heading),z:car.z-3.25*Math.cos(car.heading)});
      player.heading=Math.atan2(player.pos.x-car.x,player.pos.z-car.z);
      window.originPoint={...player.pos};
    },{kind,abroad,seller});
    await wait(kind=>__atc.world.stores.sales?.target()?.entry?.car.kind===kind && __atc.player.grounded,kind);
    await page.keyboard.press('b');
    await page.locator('.show-detail[data-kind="'+kind+'"]').waitFor({timeout:12000});
    assert.equal(await page.locator('.show-list,.show-studio,[data-model]').count(),0);
    if(kind!=='roadster')await page.locator('[aria-label="Zelená"]').click();
    await shot('panel-'+kind);
    original=await page.evaluate(()=>({originPoint,balance:__atc.wallet.money(),garage:__atc.career.debug.garage.snapshot(),
      guns:__atc.career.debug.snapshot().guns,lsd:__atc.career.debug.snapshot().lsd,
      saves:Object.entries(localStorage).filter(([k])=>k.startsWith('atc-save-free')).sort()}));
    assert.equal(original.garage?.kind,'octavia');
    assert.equal(original.lsd,2);
    assert.deepEqual(original.guns,[{slot:1,rounds:3,reserve:6}]);
    await page.locator('.show-try').click();
    if(abroad)await cross('cz');
    await wait(()=>__atc.game.car?.testDrive==='loan' || /mimo|nedostupná|nepodařilo/.test(document.querySelector('.show-test small')?.textContent));
    const status=await page.evaluate(()=>document.querySelector('.show-test small')?.textContent);
    assert.ok(!status,status);
    if(!abroad) {
      assert.equal(await page.locator('.td-transfer .load-country').count(),1);
      if(cancel) {
        const map=await page.locator('.td-transfer .load-country').boundingBox();
        await page.mouse.move(map.x+20,map.y+20);
        await page.mouse.down();
        await page.mouse.move(8,8);
        await page.mouse.up();
        assert.ok(await page.locator('.td-transfer button').isVisible());
        if(cancel==='esc')await page.keyboard.press('Escape');
        else await page.mouse.click(8,8);
        await wait(()=>!document.querySelector('.td-transfer') && !__atc.game.car && !__atc.world._streamHold,null,90000);
        assert.ok(await page.evaluate(()=>Math.hypot(__atc.player.pos.x-originPoint.x,__atc.player.pos.z-originPoint.z)<2));
        console.log('Cancelled',cancel);
        return;
      }
      await shot('loading');
    }
    await wait(()=>__atc.game.car?.mesh.visible && !!document.querySelector('.td-hud'),null,90000);
    await check();
    const actual=await page.evaluate(()=>{
      const a=__atc,c=a.game.car,g=a.career.debug.garage;
      window.temporary=c;
      return {kind:c.kind,color:c.color,buy:g.buy(c),offer:g.view(c).offer,driver:a.player.inCar===c,
        money:a.wallet.money()-balance,car:g.snapshot(),garage:dealerGarage,save:a.career.debug.snapshot().pos,
        length:a.world.circuit.course.length,full:a.world.readyFull(c,true),grass:a.scene.userData.grass,
        held:a.world._streamHold.cells.size,view:a.world.viewChunks,
        ortho:[...a.world._streamHold.cells.keys()].filter(k=>a.world.built.get(k)?.children.some(m=>
          m.material?.userData?.orthoDetail && m.material.map?.image?.width===2400)).length,
        guessed:[...a.world._streamHold.cells.keys()].filter(k=>!a.world._hadTerrain.get(k)),
        missing:[...a.world._streamHold.cells.keys()].filter(k=>a.world._detail.get(k)!=='full' || a.world._stale.has(k)).length,
        shared:a.scene.getObjectByName('Brno • asfalt').material===a.world.mats.flat};
    });
    console.log('Trial',actual);
    assert.equal(actual.kind,kind);
    assert.ok(actual.shared && actual.full && actual.held>40 && !actual.missing);
    assert.deepEqual(actual.guessed,[]);
    if(photos)assert.equal(actual.ortho,actual.held);
    if(preset==='ultra')assert.ok(actual.view>=6);
    assert.ok(actual.grass.ready && actual.grass.turf>0 && actual.grass.tuft>0);
    assert.ok(Math.hypot(actual.grass.x-64902,actual.grass.z-104078)<25);
    if(kind!=='roadster')assert.equal(actual.color,0x367062);
    assert.equal(actual.buy,false);assert.equal(actual.offer,null);assert.ok(actual.driver);
    assert.equal(actual.money,0);assert.deepEqual(actual.car,actual.garage);
    assert.ok(!actual.save || actual.save.x<50000);
  }
  if(!abroad && process.argv.includes('--cancel')) {
    await begin('silvia','esc');
    await begin('silvia','outside');
  }
  await begin('silvia');
  await page.waitForTimeout(1300);
  assert.ok(await page.evaluate(()=>{
    const hud=document.querySelector('.td-hud').getBoundingClientRect();
    const hint=document.querySelector('.car-camera-hint')?.getBoundingClientRect();
    return !hint || !hint.width || hint.top>hud.bottom || hint.left>hud.right;
  }));
  await shot('start');
  if(drift)await checkTrialDrift(page,'silvia',check,shot);
  await page.keyboard.press('m');
  await wait(()=>__atc.worldMap.open);
  await shot('map');
  await page.keyboard.press('Escape');
  await wait(()=>!__atc.worldMap.open);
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
  if(abroad)await cross(seller.to);
  else await shot('return-loading');
  await wait(()=>!document.querySelector('.td-transfer') && !__atc.game.car && !__atc.player.inCar && __atc.player.grounded,null,90000);
  await check();
  const after=await page.evaluate(()=>{
    const a=__atc;
    return {clean:!a.vehicles.cars.has(window.temporary) && !a.parked.includes(window.temporary) && !a.world._streamHold,
      money:a.wallet.money(),position:a.player.pos,garage:a.career.debug.garage.snapshot(),
      guns:a.career.debug.snapshot().guns,lsd:a.career.debug.snapshot().lsd,
      saves:Object.entries(localStorage).filter(([k])=>k.startsWith('atc-save-free')).sort()};
  });
  assert.ok(after.clean);
  assert.equal(after.money,original.balance);
  assert.equal(after.money,2577);
  assert.equal(after.lsd,original.lsd);
  assert.deepEqual(after.guns,original.guns);
  assert.deepEqual(after.saves,original.saves);
  for(const key of ['kind','color','look','fuel','damage','x','z'])assert.equal(after.garage[key],original.garage[key],key);
  assert.ok(Math.hypot(after.position.x-original.originPoint.x,after.position.z-original.originPoint.z)<2);
  await shot('return');
  console.log('Return verified',after.money,after.garage.kind,after.garage.damage,after.garage.fuel,'inventory',after.lsd,after.guns);
  if(!abroad && process.argv.includes('--visit')) {
    // Visit on foot without the dealer, loan or any preloading assistance.
    // Only the player's pose changes. The game must stream the site itself.
    const move=async pos=>{
      await page.evaluate(({x,y,z})=>{
        const p=__atc.player;
        Object.assign(p.pos,{x,z});
        Object.assign(p,{y,grounded:true,speed:0,vy:0,heading:Math.PI});
      },pos);
      await wait(()=>__atc.world.readyFull(__atc.player.pos,true) && __atc.player.grounded &&
        __atc.scene.userData.grass.ready,null,90000);
      await check();
    };
    const home=await page.evaluate(()=>({...__atc.player.pos,y:__atc.player.y}));
    assert.ok(await page.evaluate(()=>!__atc.world.circuit));
    await move({x:64710,z:103982,y:188});
    const visit=await page.evaluate(()=>!!(__atc.world.circuit && !__atc.game.car && !__atc.world._streamHold &&
      __atc.scene.getObjectByName('Brno • asfalt') && !document.querySelector('.td-hud') && !__atc.wanted.stars()));
    assert.ok(visit);
    await shot('visit');
    await move(home);
    assert.ok(await page.evaluate(()=>!__atc.world.circuit && !__atc.scene.getObjectByName('Brno • asfalt')));
    console.log('Ordinary visit and eviction verified');
  }
  if(drift) {
    await begin('rx7');
    await checkTrialDrift(page,'rx7',check,shot);
    await page.keyboard.press('e');
    if(abroad)await cross(seller.to);
    await wait(()=>!document.querySelector('.td-transfer') && !__atc.game.car && !__atc.player.inCar &&
      __atc.player.grounded && !__atc.world._streamHold,null,90000);
    await check();
    assert.ok(await page.evaluate(p=>Math.hypot(__atc.player.pos.x-p.x,__atc.player.pos.z-p.z)<2,original.originPoint));
  }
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
  try {
    await wait(()=>__atc.wanted.stars()===6);
    await shot('escape');
    await wait(()=>__atc.game.car?.z<course.SITE.z-425);
  } finally {await page.keyboard.up('w');}
  assert.equal(await page.locator('#wanted .wt-star.on').count(),6);
  assert.equal(await page.evaluate(()=>__atc.game.car.testDrive),'stolen');
  await wait(()=>__atc.police.units.length>0 || __atc.police.air.units.length>0);
  await shot('road');
  const pursuit=await page.evaluate(()=>({units:__atc.police.units.length,air:__atc.police.air.units.length,
    tracked:__atc.police._copCtx.tracked,delta:Math.hypot(__atc.police.search.fix.x-temporary.x,__atc.police.search.fix.z-temporary.z),
    stars:__atc.wanted.stars(),z:__atc.game.car.z,hold:!!__atc.world._streamHold,clock:!!document.querySelector('.td-hud'),
    loan:__atc.game.car===temporary,road:__atc.world.surfaceY(course.SITE.x+course.GATE,course.SITE.z-432).road}));
  console.log('Pursuit',pursuit);
  assert.ok(pursuit.loan && pursuit.road && !pursuit.hold && !pursuit.clock && pursuit.stars===6);
  assert.ok(pursuit.tracked && pursuit.delta<1);
  await page.keyboard.press('e');
  await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.vehicles.cars.has(temporary));
  console.log('Flight',await page.evaluate(()=>[__atc.wanted.stars(),__atc.player.pos.x,__atc.wallet.money()-balance]));
  assert.equal(await page.evaluate(()=>__atc.wanted.stars()===6 && __atc.player.pos.x>60000 && !__atc.parked.includes(temporary)),true);
  assert.deepEqual(errors,[]);
  console.log('PASS');
} catch(e) {
  if(page && !page.isClosed()) {
    await shot('error').catch(()=>{});
    console.log(await page.evaluate(()=>[window.__atc?.graphicsApi,__atc?.game.mode,__atc?.player?.pos,
      document.querySelector('.show-test small')?.textContent,document.getElementById('action-hint')?.textContent,
      document.querySelector('.td-transfer .menu-status')?.textContent,__atc?.scene.userData.grass,
      __atc.world?.bootProgress?.(__atc.player.pos),__atc.world?.readyFull(__atc.player.pos,true),__atc.world?._streamHold?.cells.size,
      [...(__atc.world?._streamHold?.cells.keys()??[])].filter(k=>__atc.world._detail.get(k)!=='full' || __atc.world._stale.has(k)).length]).catch(()=>null));
  }
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
