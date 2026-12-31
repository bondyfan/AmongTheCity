// Temporary local Premium account with no external traffic.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const out=process.env.CAPTURE_DIR;
const station={to:'cz',x:1292,z:300};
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
  page.on('console',m=>{ if(/WebGPU:|GPUValidation|Invalid ShaderModule/.test(m.text())) {
    errors.push(m.text()); console.error(m.text().slice(0,320));
  }});
  await page.routeWebSocket('**/*',ws=>ws.close());
  const uid='p'+'1'.repeat(32);
  let paid=true;
  const profile={uid,character:null,positions:{},premiumBilling:'test',saves:{
    'atc-save-free':{revision:'abc',state:{v:3,money:2500,played:130,savedAt:10,pos:{x:1292,z:300,h:0}}}
  }};
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u===url+'account/profile')return r.fulfill({json:profile});
    if(u===url+'account/premium/status')return r.fulfill({json:{uid,active:paid,mode:'test',plan:'monthly',serverTime:Date.now(),expiresAt:Date.now()+600000}});
    if(u===url+'account/save')return r.fulfill({json:{revision:r.request().postDataJSON().revision}});
    if(u.startsWith(url+'account/'))return r.fulfill({json:{}});
    if(!u.startsWith(url)||r.request().method()!=='GET'||/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u))return r.abort();
    return r.continue();
  });
  await page.addInitScript(({to,x,z,uid})=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem(uid+':atc-settings-world',JSON.stringify({season:'spring',weather:'clear',traffic:60,policeOff:true}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to,from:'cz',
      pose:{x,z,heading:0},carry:{devPlace:to,live:{name:'Test',choice:{mode:'single',freeroam:true,realistic:true}}}}));
  },{...station,uid});
  await page.goto(url+'?loanCar=off&region='+station.to,{waitUntil:'domcontentloaded'});

  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,180000);
  console.log('GPU',await check());
  if(await page.locator('.welcome-film').count())await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film'));
  await page.evaluate(async()=>{
    window.clim=(await import('/js/climate.js')).climate;
    window.rules=await import('/js/playrules.js');
    window.rooms=await import('/js/premium/rooms/environment.js');
    window.paidAccess=await import('/js/premium/access.js');
    let t=await import('/js/worldclock.js');t.overrideTod(.55);t.overrideSky(.55);
  });
  const state=()=>page.evaluate(()=>{
    const a=__atc,s=a.settings;
    return {season:s.season,weather:s.weather,snow:clim.flakes,fog:clim.fog,rain:clim.rain,
      density:s.traffic,cars:a.traffic.cars.size,policeOff:s.policeOff,stars:a.wanted.stars(),
      patrols:a.traffic.patrols.size,units:a.police?.units.length,station:a.world.stationParking?.live.size};
  });
  const tab='.atc-set-tab[data-tab="world"]', panel='.atc-set-page[data-tab="world"] ';
  const click=sel=>page.locator(sel).click({timeout:15000});
  const tile=(field,v)=>click(panel+'.sw-'+field+' button[value="'+v+'"]');
  const toggle=()=>click(panel+'.sw-toggle');
  console.log('start',JSON.stringify(await state()));
  assert.deepEqual(await page.evaluate(()=>[paidAccess.hasPremium(),__atc.settings.season,__atc.settings.traffic,
    __atc.traffic.patrolP,!!__atc.crimeLaw,__atc.traffic.patrols.size]),[true,'spring',60,0,false,0]);
  await click('#atc-gear');
  await click(tab);
  await toggle();
  await tile('season','summer');
  assert.equal((await state()).season,'summer');
  await tile('weather','rain');
  assert.equal((await state()).rain,1);
  await tile('weather','snow');
  await tile('traffic',240);
  await wait(()=>__atc.traffic.maxCars>0 && __atc.world.stationParking.live.size>0,null,18000);
  assert.equal((await state()).density,240);
  console.log('snow',JSON.stringify(await state()));
  assert.equal((await state()).season,'winter');
  assert.ok((await state()).snow>.9);
  await page.evaluate(()=>{
    window.beforeLaw=__atc.crimeLaw;
    beforeLaw.report('prepadeni',-5000,0,{x:-5000,z:0});
    __atc.wanted.add(80,'kradez');
  });
  await wait(()=>__atc.wanted.stars()>=1&&__atc.police.units.length>0,null,30000);
  console.log('active',JSON.stringify(await state()));
  await toggle();
  console.log('disabled',JSON.stringify(await state()));
  assert.doesNotMatch(await page.locator('#toasts').innerText(),/volá policii/i);
  assert.deepEqual(await page.evaluate(()=>[__atc.wanted.stars(),__atc.police.units.length,__atc.traffic.patrols.size,
    __atc.crimeLaw,beforeLaw.calls.length,__atc.world.stationParking.live.size,__atc.wanted.add(80,'kradez'),rules.charge(250)]),[0,0,0,null,0,0,0,250]);
  await shot('world-engine');
  await tile('season','autumn');
  assert.equal((await state()).weather,'auto');
  await tile('weather','fog');
  assert.equal((await state()).fog,1);
  await tile('traffic',0);
  await wait(()=>__atc.traffic.maxCars===0 && __atc.traffic._densK===0);
  console.log('zero',JSON.stringify(await state()));
  assert.equal(await page.evaluate(()=>[...__atc.traffic.cars].filter(car=>!car.ai?.fixed).length),0);
  // Simulate the confirmed private-room transition without connecting to a server.
  await page.evaluate(()=>rooms.applyRoomRules({police:true,traffic:true,weather:'rain',hour:12},Date.now()));
  await wait(()=>__atc.settings.traffic===120 && __atc.traffic.maxCars>0);
  console.log('private',JSON.stringify(await state()));
  assert.deepEqual(await page.evaluate(()=>[__atc.settings.policeOff,__atc.traffic.patrolP,!!__atc.crimeLaw,clim.rain]),[false,.7,true,1]);
  await page.evaluate(()=>rooms.applyRoomRules(null));
  await wait(()=>__atc.settings.traffic===0);
  console.log('solo again',JSON.stringify(await state()));
  assert.deepEqual(await page.evaluate(()=>[__atc.settings.policeOff,__atc.traffic.patrolP,!!__atc.crimeLaw,clim.fog]),[true,0,false,1]);
  await click(tab);
  await toggle();
  await wait(()=>__atc.world.stationParking.live.size>0);
  assert.deepEqual(await page.evaluate(()=>[__atc.crimeLaw===beforeLaw,__atc.wanted.stars(),__atc.crimeLaw.calls.length]),[true,0,0]);
  assert.ok(await page.evaluate(()=>__atc.wanted.add(80,'kradez')>0));
  await toggle();
  paid=false;
  await page.evaluate(()=>paidAccess.refreshPremium());
  await wait(()=>!__atc.settings.policeOff);
  console.log('free',JSON.stringify(await state()));
  assert.deepEqual(await page.evaluate(()=>[__atc.settings.season,__atc.settings.weather,__atc.settings.traffic,
    __atc.traffic.patrolP,!!__atc.crimeLaw,!!document.querySelector('.sw-locked')]),['auto','auto',120,.7,true,true]);
  await click(panel+'.sw-locked');
  const dialog=page.locator('dialog[open]:has(.premium-topic)');
  await dialog.waitFor({state:'visible',timeout:15000});
  assert.equal(await dialog.locator('.premium-benefit[aria-pressed=true]').getAttribute('data-feature'),'world');
  assert.doesNotMatch(await dialog.innerText(),/připravujeme/i);
  await shot('world-pricing');
  await dialog.getByRole('button',{name:'Zaplatit'}).click();
  assert.match(await dialog.innerText(),/připravujeme/i);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden',timeout:5000});
  assert.ok(await page.locator('#atc-set.atc-open .sw-locked').isVisible());
  paid=true;
  await page.evaluate(()=>paidAccess.refreshPremium());
  assert.deepEqual(await page.evaluate(()=>[__atc.settings.season,__atc.settings.weather,__atc.settings.traffic,
    __atc.traffic.patrolP,!!__atc.crimeLaw]),['autumn','fog',0,0,false]);
  console.log('restored',JSON.stringify(await state()));
  assert.deepEqual(errors,[]);
  console.log('PASS WebGPU solo Premium including saved preferences, climate, traffic, police, room isolation, Free and pricing');
} catch(error) {
  console.error(error);
  if(page) console.log((await page.locator('body').innerText({timeout:1000}).catch(()=>'' )).slice(-600));
  process.exitCode=1;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
