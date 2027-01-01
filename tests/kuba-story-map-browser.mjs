// One offline guest in Přelouč. Use the actual mission, map and input handlers.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { start } from '../js/welcome/story/m2/drive/site.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {default:puppeteer} = await import(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const touch = process.env.TOUCH==='1';
const errors = [];
let server, browser, page;
const press = key => page.keyboard.press(key);
const wait = (fn,timeout=45000) => page.waitForFunction(fn,{timeout});
const gpu = async () => assert.ok(await page.evaluate(() => window.__atc?.graphicsApi==='webgpu' &&
  document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice),
  'Active WebGPU device required');
try {
  server = await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error',
    plugins:[{name:'map-mission',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code+'\nwindow.welcomeTest = () => welcome; window.storyMaps = () => [worldMap,minimap];';
    }}]});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await puppeteer.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio'],
    defaultViewport:touch ? {width:844,height:390,isMobile:true,hasTouch:true,isLandscape:true} : {width:1080,height:620}});
  [page] = await browser.pages();
  page.on('pageerror',err => errors.push(err.message));
  page.on('console',m => {
    if (/GPUValidationError|Invalid ShaderModule|\[welcome\]/.test(m.text())) errors.push(m.text());
  });
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request',r => {
    const u = r.url();
    if (u.startsWith(url+'account/')) return r.respond({contentType:'application/json',body:'{}'});
    if (!u.startsWith(url) || r.method()!=='GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u))
      return r.abort();
    return r.continue();
  });
  await page.evaluateOnNewDocument(pos => {
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({graphicsApi:'webgpu',preset:'low',v:2,
        season:'summer',weather:'clear',mouseLook:false,chatter:false,volume:0}));
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      pos,look:'1-m06-m06',freeCharacter:{name:'Marek Test',initial:true},
      welcome:{v:1,revision:'map',phase:'station',kuba:{outcome:'delivered',paid:true},next:{transfer:'drive'}}}));
  },start);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:110000});
  await page.waitForSelector('.atc-welcome:enabled',{timeout:85000});
  await page.click('.atc-welcome');
  await page.waitForSelector('.fp-stage canvas[data-api=webgpu]',{timeout:80000});
  await page.evaluate(() => document.querySelector('.fp-profile[aria-label="Marek Test"]')?.click());
  await wait(() => [...document.querySelectorAll('button')].some(b=>b.offsetWidth && !b.disabled &&
    (b.matches('.fp-go') || b.textContent.includes('Pokračovat, kde jsem skončil'))));
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b=>b.offsetWidth && !b.disabled &&
    (b.matches('.fp-go') || b.textContent.includes('Pokračovat, kde jsem skončil'))).click());
  await wait(() => window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
    !document.getElementById('enter-overlay') && __atc.career.welcomeReady() && __atc.player.grounded,180000);
  await gpu();
  assert.ok(await page.evaluate(() => !__atc.net && welcomeTest().campaign().train()));
  await wait(()=>__atc.scene.getObjectByName('Kuba'));
  await page.evaluate(()=>{
    const {scene,player,world}=__atc;
    const {x,z}=scene.getObjectByName('Kuba').position;
    Object.assign(player.pos,{x:x-1,z});
    player.y=world.walkY(x-1,z);
  });
  await wait(()=>[...document.querySelectorAll('.wn-strip button')].some(b=>b.offsetWidth && b.textContent==='Začít'));
  assert.ok(await page.evaluate(()=>!welcomeTest().campaign()?.continuation?.number && welcomeTest().use()));
  await wait(() => welcomeTest().campaign()?.continuation?.hint?.includes('klíčky'));
  await page.evaluate(async () => {
    const {offset} = await import('/js/welcome/story/m2/drive/site.js');
    const {world,player,scene,vehicles,career} = __atc;
    const car = kind => [...vehicles.cars].find(c => c.story && c.kind===kind);
    window.mazda = car('rx7');
    window.lead = car('silvia');
    window.kuba = scene.getObjectByName('Kuba').position;
    window.elapsed = () => career.kubaCampaign().elapsed;
    window.stand = forward => {
      const {x,z,h} = offset(mazda,-1.82,forward);
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),heading:h-Math.PI/2,vy:0,grounded:true});
    };
  });

  // Start with a held direction, then try another key while the map is up.
  await page.keyboard.down('w');
  if (touch) await page.tap('.touch-controls [data-control="KeyM"]');
  else await press('m');
  await wait(() => __atc.worldMap.open);
  await gpu();
  await page.keyboard.down('a');
  await press('e');
  await page.evaluate(() => {
    window.before = kuba.clone();
    window.since = elapsed();
    stand(Math.hypot(kuba.x-lead.x,kuba.z-lead.z)>7 ? 8 : -6);
  });
  await wait(() => kuba.distanceTo(before)>1 && elapsed()>since+.4);
  assert.ok(await page.evaluate(() => storyMaps().every(map => {
    const p = map.kubaPosition?.();
    return p && Math.hypot(p.x-kuba.x,p.z-kuba.z)<.5;
  })), 'Both maps follow Kuba on foot');
  assert.ok(await page.evaluate(() => __atc.worldMap.open && !__atc.input.moveX && !__atc.input.moveZ &&
    !__atc.player.boarding && !__atc.game.car && !welcomeTest().use()));
  if (touch) assert.ok(await page.evaluate(() => document.querySelector('.touch-controls').hidden && !__atc.input.touch.active));
  console.log('WebGPU,',touch ? 'touch' : 'M','walk (m)',await page.evaluate(() => kuba.distanceTo(before)));
  await page.keyboard.up('a');
  await page.keyboard.up('w');
  await press('Escape');
  await wait(() => !__atc.worldMap.open);
  await page.evaluate(() => stand(1.21));
  await wait(() => welcomeTest().campaign()?.continuation?.hint?.includes('Vezmi'));
  await press('e');
  await wait(() => mazda.unlocked && !__atc.player.doorAnim);
  await press('e');
  await wait(() => __atc.game.car===mazda && !__atc.player.doorAnim && lead.speed>1);

  // A normal phone screen still pauses the convoy. Maps resumes it.
  await press('p');
  await wait(() => __atc.phone.isOpen);
  await page.evaluate(() => { window.since = elapsed(); window.originCar = {x:lead.x,z:lead.z}; });
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve,450)));
  assert.ok(await page.evaluate(() => elapsed()===since && lead.x===originCar.x && lead.z===originCar.z));
  if (touch) await page.tap('.ph-app[data-app="route"]');
  else await page.evaluate(() => [...document.querySelectorAll('.ph-app')].find(b=>b.textContent.includes('Mapy')).click());
  await wait(() => __atc.worldMap.open && !__atc.phone.isOpen);
  await gpu();
  await page.evaluate(() => { window.originCar = {x:lead.x,z:lead.z}; });
  await page.keyboard.down('w');
  await press('e');
  await wait(() => Math.hypot(lead.x-originCar.x,lead.z-originCar.z)>2);
  assert.ok(await page.evaluate(() => storyMaps().every(map => map.kubaPosition?.()===lead)),
    'Both maps follow the moving Nissan');
  assert.ok(await page.evaluate(() => __atc.worldMap.open && !__atc.input.moveZ &&
    __atc.game.car===mazda && !__atc.player.exiting && lead.seats[0]?.mesh?.name==='Kuba'));
  console.log('WebGPU, phone, drive (m)',await page.evaluate(() => Math.hypot(lead.x-originCar.x,lead.z-originCar.z)));
  await page.keyboard.up('w');
  await press('m');
  await wait(() => !__atc.worldMap.open);
  await page.keyboard.down('w');
  await wait(() => mazda.speed>1);
  await page.keyboard.up('w');
  await gpu();
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error(errors.slice(-4));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
