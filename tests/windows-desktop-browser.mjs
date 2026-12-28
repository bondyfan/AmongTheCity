// One game tab via atc-heavy. Simulate the OS and slow frame timestamps only.
// The actual renderer, download and pointer events must work in the browser.
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let browser, page, server;
const errors = [];
const shot = async name => {
  if (process.env.CAPTURE_DIR) await page.screenshot({path:join(process.env.CAPTURE_DIR, name+'.jpg'), quality:90});
};
try {
  server = await createServer({server:{host:'127.0.0.1',port:55329,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1366,height:768}});
  page.setDefaultTimeout(45000);
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message.slice(0,250)); });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || u.startsWith(url+'local-assets/') || r.request().method() !== 'GET') return r.abort();
    return r.continue();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    Object.defineProperty(navigator,'platform',{value:'Win32'});
    Object.defineProperty(navigator,'userAgentData',{value:{platform:'Windows',mobile:false}});
    const configure = GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure = function(options) {
      configure.call(this, options);
      if (this.canvas.id==='atc-webgpu') window.activeDevice = options.device;
    };
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',resScale:.75,graphicsApi:'webgpu',
      mouseLook:false,volume:0,showFps:false,season:'summer',weather:'clear',v:2}));
    if (location.search.includes('devmode')) {
      localStorage.setItem('atc-look-free','1-m06-m06');
      sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
        pose:{x:-6645.57,z:-7275.70,heading:0},
        carry:{devPlace:'Kontrola',live:{name:'Test',choice:{mode:'single',freeroam:true}}}}));
    }
  });
  await page.goto(url,{waitUntil:'domcontentloaded'});
  const menu = page.locator('#atc-menu .atc-win-download');
  await menu.waitFor();
  assert.equal(await page.locator('#atc-menu .atc-menu-card > button').count(),2);
  await shot('windows-menu');
  await page.locator('#atc-gear').click();
  await page.locator('#atc-set .atc-win-download').waitFor();
  const native = page.locator('#atc-set .atc-win-native');
  assert.match(await native.getAttribute('href'), /\/AmongTheCity-Native\.exe$/);
  assert.ok(await native.isVisible());
  await shot('windows-graphics');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1024,height:576});
  await shot('windows-compact');
  await page.setViewportSize({width:1366,height:768});
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay'),null,{timeout:180000});
  const device = await page.evaluate(async () => {
    if (__atc.graphicsApi!=='webgpu' || !(window.activeDevice instanceof GPUDevice) ||
       !document.querySelector('#atc-webgpu')?.isConnected) throw Error('Active WebGPU required');
    const {GameDisplay} = await import('/js/gamedisplay.js');
    const frame = GameDisplay.prototype.frame;
    GameDisplay.prototype.frame = function(stamp, show, sampling) {
      if (this.api==='webgpu' && sampling && Number.isFinite(stamp)) {
        window.samples = (window.samples || 0) + 1;
        if (window.samples === 1) this.monitor?.(null);
        stamp = window.samples * 100;
      }
      return frame.call(this,stamp,show,sampling);
    };
    return [__atc.graphicsApi,activeDevice.adapterInfo.vendor,activeDevice.adapterInfo.architecture];
  });
  console.log('active',device);
  const offer = page.locator('.atc-win-low');
  await offer.waitFor();
  assert.equal(await offer.locator('b').textContent(),'10 FPS');
  assert.equal(await page.locator('#fps-meter').isVisible(),false);
  await page.mouse.move(15,420);
  await shot('windows-10fps');
  await page.evaluate(async () => {
    const {toast} = await import('/js/toasts.js');
    toast('Objeveno', {sub:'Nové místo', urgent:true});
  });
  const box = await offer.boundingBox();
  const event = await page.locator('#toasts .atc-toast').first().boundingBox();
  assert.ok(event.y >= box.y + box.height, 'event must not cover the download');
  await shot('windows-notifications');
  await page.mouse.move(box.x+22,box.y+55);
  await page.mouse.down();
  await page.mouse.move(box.x-50,box.y+55);
  await page.mouse.up();
  assert.ok(await offer.isVisible(),'dragging out must keep the offer open');
  const [download] = await Promise.all([page.waitForEvent('download'), offer.locator('a').click()]);
  assert.equal(download.suggestedFilename(),'AmongTheCity.exe');
  assert.deepEqual(readFileSync(await download.path()),readFileSync('public/downloads/AmongTheCity.exe'));
  await offer.waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('atc-win-offer')),'1');
  console.log('offer, drag and download verified');
  await page.goto(url+'?desktop=windows',{waitUntil:'domcontentloaded'});
  await page.locator('#atc-menu .atc-win-adapter').waitFor();
  assert.equal(await page.locator('.atc-win-download').count(),0);
  assert.equal(await page.locator('.atc-install').isVisible(),false);
  await shot('windows-desktop');
  assert.deepEqual(errors,[]);
  console.log('desktop menu verified');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
