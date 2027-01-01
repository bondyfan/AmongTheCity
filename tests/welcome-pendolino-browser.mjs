// Run via atc-heavy. Single fresh game, local requests only. Hold film time
// at stills after the first cut, never the asset load or city clock.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR: dir, MOBILE } = process.env;
const times = MOBILE ? [3.36,4.4,6.45] : [3.36,4.325,4.4,6.45];
let server, browser, page;
const errors = [];
try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({
    server:{host:'127.0.0.1',port:5519,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'pendolino-observer',enforce:'pre',transform(code,id) {
      if (id.endsWith('/js/welcome/film/director.js')) return code
        .replace('function afterCamera() {','$& t = Math.min(t,window.holdAt);')
        .replace('sound.sync(t);','$& window.sampleCar(t,ctx);');
      if (id.endsWith('/arrival/train/asset.js')) return code
        .replace('export const preload', 'window.carRequest = performance.now(); $&')+
        '\npreload.then(()=>{if (preparedCar()) window.carReady = performance.now();});';
    }}],
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',reducedMotion:'no-preference',
    isMobile:!!MOBILE,hasTouch:!!MOBILE,
    viewport:MOBILE ? {width:390,height:844} : {width:1280,height:720}});
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message);});
  page.on('console',m=>{
    if (/Pendolino 681|\[welcome film\]|GPUValidationError/i.test(m.text())) {
      errors.push(m.text().slice(0,200));
      console.log(errors.at(-1));
    }
  });
  await page.route('**/*',r=>{
    const req=r.request();
    if (req.url().startsWith(url+'account/')) return r.fulfill({json:{}});
    return req.url().startsWith(url) && req.method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(hold=>{
    const settings = {graphicsApi:'webgpu',preset:'high',mouseLook:false,v:2,
      season:'summer',weather:'clear',volume:0};
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,JSON.stringify(settings));
    window.holdAt = hold;
    window.gpu = () => {
      const c = document.querySelector('#atc-webgpu');
      return window.__atc?.graphicsApi==='webgpu' && __atc.settings.preset==='high' &&
        c?.isConnected && c.clientWidth && c.clientHeight && c.width && c.height && [c.width,c.height];
    };
    window.sampleCar = (t,{scene,camera})=>{
      const canvas = gpu();
      if (!canvas) { window.failure = 'WebGPU High not active'; return; }
      // Revisit the recorded pose nearest WebGPU frame 179 on 26 Dec.
      // The other stills use the current director without a pose override.
      if (t===4.325) {
        camera.position.set(104.15291703112555,222.68286442421777,-9.943660587497412);
        camera.quaternion.set(.023089905163397238,.5560402284106427,-.015455709635215704,.8306908219718439);
        camera.fov = 33.24735996326905;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      }
      const set = scene.getObjectByName('arrival-pendolino');
      if (t>=6.6) {
        window.releasedAtCut ??= !set;
        window.over = true;
        return;
      }
      const model = set?.children[0].getObjectByName('681-blender');
      const now = performance.now();
      window.first ??= {t,now,model:!!model};
      if (model) window.fitted ??= {t,now};
      if (t>=3.3) {
        window.cut ??= {t,now};
        if (!set?.visible || set.children.length!==7 || !model?.visible ||
            set.children[0].getObjectByName('shell').visible) window.failure = 'Missing 681 at '+t;
      }
      window.frame = {t,canvas,eye:camera.position.toArray(),rot:camera.quaternion.toArray(),fov:camera.fov};
    };
  },times[0]);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:60000});
  await page.locator('.atc-welcome').click();
  const frames = [];
  for (let i=0;i<times.length;i++) {
    await page.waitForFunction(t=>window.failure || window.frame?.t===t,times[i],{timeout:150000});
    const result = await page.evaluate(()=>({gpu:gpu(),failure:window.failure,frame:window.frame}));
    assert.ok(result.gpu && !result.failure, result.failure || 'Missing WebGPU canvas');
    frames.push(result.frame);
    if (dir) await page.screenshot({path:join(dir,'t'+times[i]+'.jpg'),quality:96});
    await page.evaluate(next=>{window.holdAt=next;},times[i+1]??Infinity);
  }
  await page.waitForFunction(()=>window.over || window.failure);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>__atc.career.welcome()?.phase==='explore');
  const summary = await page.evaluate(()=>{
    if (!gpu()) throw Error('Missing active WebGPU canvas');
    const {graphicsApi,settings,scene} = __atc;
    return {graphicsApi,preset:settings.preset,first,fitted,cut,
      loadMs:carReady-carRequest,leadMs:cut.now-carReady,releasedAtCut,
      released:!scene.getObjectByName('arrival-pendolino') && !scene.getObjectByName('681-blender'),
      failure:window.failure};
  });
  const result = JSON.stringify({...summary,frames,errors},null,2);
  console.log(result);
  if (dir) await writeFile(join(dir,'report.json'),result);
  assert.ok(summary.leadMs>0 && summary.fitted.t<3.3 && summary.releasedAtCut && summary.released && !summary.failure);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
