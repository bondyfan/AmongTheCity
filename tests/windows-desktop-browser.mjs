// One game tab via atc-heavy. Simulate the OS and slow frame timestamps only.
// Confirm GPU help and the absence of Windows downloads.
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { join } from 'node:path';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let browser, page, server;
const errors = [];
const live = process.env.PUBLIC_CHECK === '1';
const flag = 'chrome://flags/#force-high-performance-gpu';
async function noInstaller() {
  assert.equal(await page.locator('.atc-install, .atc-win-download, a[href*=".exe" i], a[download$=".exe" i]').count(),0);
}
const shot = async name => {
  if (process.env.CAPTURE_DIR) await page.screenshot({path:join(process.env.CAPTURE_DIR, name+'.jpg'), quality:90});
};
try {
  if (!live) {
    server = await createServer({server:{host:'127.0.0.1',port:55329,watch:null,hmr:false},logLevel:'error'});
    await server.listen();
  }
  const url = live ? 'https://amongthecity.pages.dev/' : server.resolvedUrls.local[0];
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
    if (location.search.includes('other-platform')) {
      Object.defineProperty(navigator,'platform',{value:'MacIntel'});
      Object.defineProperty(navigator,'userAgentData',{value:{platform:'macOS',mobile:false}});
      return;
    }
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    Object.defineProperty(navigator,'platform',{value:'Win32'});
    const brand = location.search.includes('edge-test') ? 'Microsoft Edge' : 'Google Chrome';
    Object.defineProperty(navigator,'userAgentData',{value:{platform:'Windows',mobile:false,brands:[{brand}]}});
    // Exercise both clipboard paths without changing the system clipboard.
    Object.defineProperty(navigator,'clipboard',{value:{writeText: async text => {
      if (window.denyCopy) throw Error('Clipboard blocked');
      window.copied = text;
    }}});
    const configure = GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure = function(options) {
      configure.call(this, options);
      if (this.canvas.id==='atc-webgpu') window.activeDevice = options.device;
    };
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',resScale:.75,graphicsApi:'webgpu',
      mouseLook:false,volume:0,showFps:false,season:'summer',weather:'clear',v:2}));
    if (location.search.includes('devmode')) {
      sessionStorage.removeItem('atc-win-gpu-help');
      sessionStorage.setItem('atc-win-native-offer','1');
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = cb => window.slowTest ? setTimeout(()=>raf(cb),95) : raf(cb);
      localStorage.setItem('atc-look-free','1-m06-m06');
      sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
        pose:{x:-6645.57,z:-7275.70,heading:0},
        carry:{devPlace:'Kontrola',live:{name:'Test',choice:{mode:'single',freeroam:true}}}}));
    }
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  const menu = page.locator('#atc-menu .atc-welcome');
  await menu.waitFor();
  assert.equal(await page.locator('#atc-menu .atc-menu-card > button').count(),2);
  const install = page.locator('#atc-menu .atc-install');
  await page.evaluate(()=>{
    const prompt = new Event('beforeinstallprompt',{cancelable:true});
    prompt.prompt = () => { throw Error('Windows must not install a PWA'); };
    window.dispatchEvent(prompt);
    window.dispatchEvent(new Event('appinstalled'));
  });
  await noInstaller();
  await shot('windows-menu');
  await page.locator('#atc-gear').click();
  const entry = page.locator('#atc-set .atc-win-entry');
  await entry.locator(':scope > summary').click();
  assert.equal(await entry.locator('code').innerText(),flag);
  await noInstaller();
  await shot('windows-graphics');
  await page.setViewportSize({width:1024,height:576});
  await entry.locator('.atc-gpu-address button').click();
  assert.equal(await page.evaluate(()=>window.copied),flag);
  await shot('windows-compact');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1366,height:768});
  console.log('Windows menu, settings and copy verified');
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>{
    if (document.querySelector('#enter-overlay.load-error')) throw Error(document.querySelector('#enter-label').textContent);
    return window.__atc?.game.mode==='play' && __atc.graphicsApi==='webgpu' && !document.getElementById('enter-overlay');
  },null,{timeout:180000});
  const device = await page.evaluate(async live => {
    if (__atc.graphicsApi!=='webgpu' || !(window.activeDevice instanceof GPUDevice) ||
       !document.querySelector('#atc-webgpu')?.isConnected) throw Error('Active WebGPU required');
    if (live) {
      window.slowTest = true;
      return [__atc.graphicsApi,activeDevice.adapterInfo.vendor,activeDevice.adapterInfo.architecture];
    }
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
  },live);
  console.log('active',device);
  const notice = page.locator('.atc-win-low');
  await notice.waitFor();
  const fps = parseInt(await notice.locator('b').textContent());
  assert.ok(live ? fps>0 && fps<25 : fps===10);
  assert.equal(await page.locator('#fps-meter').isVisible(),false);
  await page.mouse.move(15,420);
  await shot('windows-10fps');
  if (!live) await page.evaluate(async () => {
    const {toast} = await import('/js/toasts.js');
    toast('Objeveno', {sub:'Nové místo', urgent:true});
  });
  const box = await notice.boundingBox();
  if (!live) {
    const event = await page.locator('#toasts .atc-toast').first().boundingBox();
    assert.ok(event.y >= box.y + box.height, 'event must not cover the notice');
  }
  await shot('windows-notifications');
  await page.mouse.move(box.x+22,box.y+55);
  await page.mouse.down();
  await page.mouse.move(box.x-50,box.y+55);
  await page.mouse.up();
  assert.ok(await notice.isVisible(),'dragging out must keep the notice open');
  assert.match(await notice.innerText(),/Force High Performance GPU/);
  const adapter = await notice.locator('.atc-win-adapter').innerText();
  assert.match(adapter,/WebGPU · .+/);
  await noInstaller();
  await notice.locator('.atc-win-help').click();
  await notice.waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('atc-win-gpu-help')),'1');
  const dialog = page.getByRole('dialog',{name:'Výkonnější grafika v Chromu'});
  await dialog.waitFor();
  assert.equal(await dialog.locator('code').innerText(),flag);
  assert.match(await dialog.innerText(),/Enabled[\s\S]*Relaunch/);
  await shot('windows-chrome-help');
  await page.evaluate(()=>window.denyCopy = true);
  await dialog.locator('.atc-gpu-address button').click();
  assert.equal(await page.evaluate(()=>String(getSelection())),flag);
  await dialog.locator('summary').click();
  assert.match(await dialog.innerText(),/chrome\.exe[\s\S]*Vysoký výkon/);
  await shot('windows-fallback');
  const bounds = await dialog.boundingBox();
  await page.mouse.move(bounds.x+40,bounds.y+45);
  await page.mouse.down();
  await page.mouse.move(20,40);
  await page.mouse.up();
  assert.ok(await dialog.isVisible(),'dragging out must keep the dialog open');
  await page.mouse.click(20,40);
  await dialog.waitFor({state:'detached'});
  assert.equal(await notice.count(),0);
  await page.locator('#atc-gear').click();
  await entry.locator(':scope > summary').click();
  assert.equal(await entry.locator('.atc-win-adapter').innerText(),adapter);
  assert.equal(await entry.locator('code').innerText(),flag);
  await page.keyboard.press('Escape');
  if (!live) {
    await page.evaluate(async () => {
      const {openGpuGuide} = await import('/js/windows-gpu-help.js');
      openGpuGuide(true);
    });
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
  }
  console.log('WebGPU notice, adapter, both guides, clipboard fallback, drag and dismissal verified');
  await page.goto(url+'hra?edge-test',{waitUntil:'domcontentloaded'});
  await menu.waitFor();
  await page.locator('#atc-gear').click();
  await entry.locator(':scope > summary').click();
  assert.equal(await entry.locator('code').count(),0);
  assert.match(await entry.innerText(),/Vysoký výkon/);
  await noInstaller();
  await page.goto(url+'?desktop=windows',{waitUntil:'domcontentloaded'});
  await page.locator('#atc-menu .atc-win-adapter').waitFor();
  await noInstaller();
  await shot('windows-desktop');
  await page.goto(url+'hra?other-platform',{waitUntil:'domcontentloaded'});
  await page.locator('#atc-menu .atc-welcome').waitFor();
  await page.evaluate(()=>{
    const prompt = new Event('beforeinstallprompt',{cancelable:true});
    prompt.prompt = () => { window.prompted = true; };
    prompt.userChoice = Promise.resolve({outcome:'accepted'});
    window.dispatchEvent(prompt);
  });
  assert.equal(await entry.count(),0);
  await install.click();
  assert.ok(await page.evaluate(()=>window.prompted));
  assert.deepEqual(errors,[]);
  console.log('desktop menu verified');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
