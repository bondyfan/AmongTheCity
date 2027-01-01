// One local game page, reached through the actual Welcome button and director.
// Run with atc-heavy. Set CAPTURE_DIR for stills and PLAYWRIGHT_MODULE if needed.
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const {CAPTURE_DIR, API='webgpu', PRESET='low', MOBILE, REDUCED, HOUR='14'} = process.env;
let browser, page, server;
const errors = [];
try {
  if (CAPTURE_DIR) await mkdir(CAPTURE_DIR,{recursive:true});
  server = await createServer({
    server: {host:'127.0.0.1', port:5463, hmr:false, watch:null}, logLevel:'error',
    plugins:[{name:'arrival-probe',enforce:'pre',transform(code,id) {
      if (id.endsWith('/js/welcome/film/director.js')) return code.replace('sound.sync(t);',
        'sound.sync(t); window.observeArrival(t, shots[index].name, ctx);');
    }}],
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block', viewport:MOBILE ? {width:390,height:844} : {width:1280,height:720},
    isMobile:!!MOBILE,hasTouch:!!MOBILE,reducedMotion:REDUCED ? 'reduce' : 'no-preference'});
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  page.on('console', m => {
    if (/\[welcome film\]/.test(m.text()) ||
        m.type()==='error' && !/Failed to load resource|blocked by CORS/.test(m.text()) && errors.length<5)
      errors.push(m.text().slice(0,320));
  });
  await page.route('**/*', route => {
    const r = route.request();
    if (r.url().startsWith(url+'account/')) return route.fulfill({json:{}});
    return r.url().startsWith(url) && r.method()==='GET' ? route.continue() : route.abort();
  });
  await page.addInitScript(({preset,graphicsApi})=>{
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset,graphicsApi,v:2,season:'summer',weather:'clear',volume:0,mouseLook:false}));
    window.samples = [];
    window.observeArrival = (t,name,{scene,camera,player,trains}) => {
      const shot = scene.getObjectByName('welcome-film/arrival');
      const train = shot?.getObjectByName('arrival-pendolino');
      const people = shot?.getObjectsByProperty('isSkinnedMesh',true).map(m=>m.name);
      samples.push({t,name,eye:camera.position.toArray(),player:[player.pos.x,player.pos.z],
        platform:!!scene.getObjectByName('Pardubice hl. n. • nástupiště'),
        live:trains?.trains?.size, visible:!!shot?.visible && !!train?.visible,
        cars:train?.children.map(o=>o.name),cab:train?.children[0].position.toArray(),people});
    };
  },{preset:PRESET,graphicsApi:API});
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:60000});
  if (HOUR) await page.evaluate(async hour=>{
    const clock = await import('/js/worldclock.js');
    clock.overrideTod(hour/24);
    clock.overrideSky(hour/24);
  },Number(HOUR));
  await page.locator('.atc-welcome').click();
  await page.waitForFunction(()=>window.samples.length,null,{timeout:150000});
  for (const at of [.4,1.65,2.77,3.38,4.35,5.75]) {
    await page.waitForFunction(t=>samples.at(-1).t>=t,at);
    if (CAPTURE_DIR) await page.screenshot({path:join(CAPTURE_DIR,at+'.jpg'),quality:94});
  }
  await page.waitForFunction(()=>samples.at(-1).name!=='arrival');
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>__atc.career.welcome()?.phase==='explore');
  const report = await page.evaluate(()=>{
    const {graphicsApi,settings,scene,game} = __atc;
    return {api:graphicsApi,preset:settings.preset,mode:game.mode,samples,
      released:!scene.getObjectByName('welcome-film/arrival')};
  });
  if (CAPTURE_DIR) await writeFile(join(CAPTURE_DIR,'report.json'),JSON.stringify({...report,errors}));
  const {samples,...summary} = report;
  const here = samples.filter(s=>s.name==='arrival');
  console.log(summary,here.length,here[0],here.at(-1),errors);
  assert.equal(report.api,API);
  assert.equal(report.mode,'play');
  assert.ok(report.released && here.length && here[0].t<3.3 && here.at(-1).t>5.75);
  assert.ok(here.every(f=>f.visible && f.platform && f.cars.length===7 && f.people.length===3));
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
