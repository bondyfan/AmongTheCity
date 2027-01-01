// Real Hrát zdarma flow, one game page. A test-only clock holds the cut
// long enough to inspect exact samples. Wide shots change only the lens.
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR:dir, MOTION, API='webgpu' }=process.env;
if (!dir) throw Error('CAPTURE_DIR required');
const desktop={width:1280,height:720};
const errors=[];
let server, browser, page;
try {
  await mkdir(dir,{recursive:true});
  server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:5519,hmr:false,watch:null},
    plugins:[{name:'mason-inspection',enforce:'pre',transform(code,id) {
      if (!id.endsWith('/js/welcome/film/director.js')) return;
      return code.replace('t += step;', 't += step; if (t >= 13.4 && window.shotProbe) t=13.4+Math.min(3.69999,window.shotProbe.time);')
        .replace('set.actor.sample(t - shot.start)',"set.actor.sample(shot.name==='mason' ? window.shotProbe.time : t-shot.start)")
        .replace('rig.frame(view, t);',`
          if (shots[index]?.name === 'mason') {
            const stage=ctx.scene.getObjectByName('mason-pernerka');
            const probe=window.shotProbe;
            const {x,y,z}=stage.position;
            if (probe.mode==='wide') view={eye:[x-6,y+3.1,z+4.4],target:[x,y+1.5,z],fov:48};
            if (probe.mode==='rig') view={eye:[x-2.65,y+1.83,z+1.62],target:[x-.4,y+1.19,z],fov:46};
            window.proof={
              key:probe.key, aspect:ctx.camera.aspect, time:probe.time,
              site:ctx.world.pernerka.root.name, origin:stage.position.toArray(),
              ...stage.userData, eye:view.eye, fov:view.fov,
              citizen:stage.getObjectByName('mason-citizen').children.some(c=>c.isSkinnedMesh),
              api:window.__atc.graphicsApi,
            };
          }
          rig.frame(view,t);`);
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:desktop});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.on('console',m=>{
    if (/\[welcome film\].*mason/.test(m.text())) {errors.push(m.text());console.error(m.text());}
  });
  await page.route('**/*',r=>{
    const req=r.request();
    if (req.url().startsWith(url+'account/')) return r.fulfill({json:{}});
    return req.url().startsWith(url) && req.method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(api=>{
    for(const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset:'low',graphicsApi:api,v:2,weather:'clear',season:'summer',volume:0,mouseLook:false}));
    window.shotProbe={key:'init',time:0};
  },API);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:60000});
  await page.evaluate(async ()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideSky(.47);
    clock.overrideTod(.47);
  });
  await page.locator('.atc-welcome').click();
  await page.waitForFunction(()=>window.proof || window.__atc?.career?.welcome()?.phase==='explore',null,{timeout:160000});
  const first=await page.evaluate(()=>window.proof);
  console.log(first);
  assert.ok(first?.citizen && first.api===API && first.site==='Galerie Pernerka');
  const log=[];
  async function capture(key,time,mode='detail') {
    await page.evaluate(p=>{window.shotProbe=p;},{key,time,mode});
    await page.waitForFunction(k=>window.proof.key===k &&
      Math.abs(window.proof.aspect-innerWidth/innerHeight)<.015,key,{timeout:12000});
    const frame=await page.evaluate(()=>window.proof);
    log.push(frame);
    await page.screenshot({path:join(dir,key+'.jpg'),quality:96});
  }
  for(const mode of ['wide','rig']) await capture(mode,1.85,mode);
  for(const t of [0,.62,1.85,2.52,3.7]) await capture('detail-'+t,t);
  if (MOTION) {
    for(let i=0;i<111;i++) await capture('frame-'+String(i).padStart(3,'0'),i/30);
  }
  await page.setViewportSize({width:390,height:844});
  for(const t of [0,1.85,2.52,3.7]) await capture('portrait-'+t,t);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>window.__atc.career.welcome()?.phase==='explore',null,{timeout:15000});
  const cleared=await page.evaluate(()=>!window.__atc.scene.getObjectByName('mason-pernerka'));
  console.log({captures:log.length,cleared,errors});
  await writeFile(join(dir,'proof.json'),JSON.stringify({log,errors,cleared},null,2));
  assert.ok(cleared);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
