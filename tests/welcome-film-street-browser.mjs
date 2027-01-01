// Exercise the real game, loaded map, actors, traffic, sun and film overlay.
// Hold the director at requested marks. Only the location still uses a
// different camera. STREET_SEQUENCE=1 records every 24th of a second.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
const touch = process.env.TOUCH==='1';
const record = dir && process.env.STREET_SEQUENCE==='1';
if (dir) await mkdir(dir,{recursive:true});
const errors = [];
let server, browser, page;
try {
  server = await createServer({
    server:{host:'127.0.0.1',port:5499,hmr:false,watch:null}, logLevel:'error',
    plugins:[{name:'street-marks',enforce:'pre',transform(code,id) {
      if (!id.endsWith('/js/welcome/film/director.js')) return;
      return code.replace('t += step;', 'if (factories.street) t=17.1+window.mark;')
        .replace('rig.frame(view, t);', [
          'if (window.wide) {',
          '  const y=ground(-4.4,-108);',
          '  view={eye:[-10,y+2.42,-112.2],target:[-4.4,y+1.6,-108],fov:48};',
          '}',
          'rig.frame(view, t);',
          'window.ticks++;',
        ].join('\n'));
    }}],
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',hasTouch:touch,isMobile:touch,
    viewport:touch && !record ? {width:844,height:390} : {width:1280,height:720}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{ if (/\[welcome film\]|\[welcome\] film/.test(e.text())) errors.push(e.text().slice(0,400)); });
  await page.route('**/*',r=>{
    const req=r.request();
    if (req.url().startsWith(url+'account/')) return r.fulfill({json:{}});
    return req.url().startsWith(url) && req.method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(settings=>{
    window.ticks = 0;
    window.mark = 0;
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,JSON.stringify(settings));
  },{preset:'low',graphicsApi:process.env.API || 'webgpu',mouseLook:false,v:2,season:'summer',weather:'clear',volume:0});
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:60000});
  await page.locator('.atc-welcome').click();
  await page.waitForFunction(()=>window.ticks>=12,null,{timeout:150000});
  if (touch) await page.waitForFunction(()=>['m03','m04'].every(id=>
    window.__atc.scene.getObjectByName('street-'+id)?.children.find(o=>o.isSkinnedMesh)
      ?.material.map?.image?.width===896));
  const report = await page.evaluate(async ()=>{
    const {Raycaster,Vector3} = await import('/libs/three.module.js');
    const {MOBILE} = await import('/js/mobile.js');
    const {scene,graphicsApi,settings,player,world}=window.__atc;
    const stage = scene.getObjectByName('welcome-film/street').children[0];
    const actors = stage.children.filter(o=>o.isGroup).map(o=>{
      const mesh=o.children.find(c=>c.isSkinnedMesh);
      return [o.name,mesh.skeleton.bones.length,mesh.material.map?.image?.width];
    });
    const stone = [];
    scene.traverseVisible(o=>{ if (o.isMesh && o.geometry?.attributes.uv1 && !o.isSkinnedMesh) stone.push(o); });
    const p = stage.position.clone().add(new Vector3(0,1,0));
    const hits = new Raycaster(p,new Vector3(0,-1,0),0,2).intersectObjects(stone,false);
    return {actors,MOBILE,graphicsApi,preset:settings.preset,at:stage.position.toArray(),
      paving:hits.slice(0,3).map(hit=>hit.point.y),
      terrain:world.terrain.heightAt(-4.4,-108),player:[player.pos.x,player.pos.z]};
  });
  console.log(JSON.stringify(report));
  assert.equal(report.actors.length,2);
  assert.equal(report.MOBILE,touch);
  assert.ok(Math.abs(report.paving[0]-report.at[1])<.003);
  assert.ok(report.actors.every(([,bones,width])=>bones>40 && width>0));
  const frame = async (time,name,wide=false)=>{
    const count = await page.evaluate(({time,wide})=>{
      window.mark = time;
      window.wide = wide;
      return window.ticks;
    },{time,wide});
    await page.waitForFunction(n=>window.ticks>n+1,count);
    if (dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:95});
  };
  await frame(1.38,'context',true);
  for (const time of [.18,.8,1.08,1.38,1.91,2.18,2.38,2.82,3.35,4.14])
    await frame(time,'detail-'+time);
  if (record) {
    for (let i=0;i<108;i++) await frame(i/24,'frame-'+i);
    console.log('Captured 108 in-game frames');
  }
  await page.setViewportSize({width:390,height:844});
  for (const time of [.18,1.38,1.91,2.38,3.35,4.14]) await frame(time,'portrait-'+time);
  if (touch) await page.locator('.welcome-film button').tap();
  else await page.keyboard.press('Escape');
  await page.waitForFunction(()=>window.__atc.career.welcome()?.phase==='explore');
  assert.equal(await page.evaluate(()=>!!__atc.scene.getObjectByName('welcome-film/street')),false);
  assert.deepEqual(errors,[]);
  console.log('Street in game, both viewports and skip OK');
} finally {
  if (errors.length) console.error(errors);
  try { await page?.close(); } finally {
    try { await browser?.close(); } finally { await server?.close(); }
  }
}
