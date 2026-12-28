// One isolated Chrome page, no account, game world, external requests or writes.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
const { ATC_HEAVY_SLOT, CAPTURE_DIR, PLAYWRIGHT_MODULE } = process.env;
if (!ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(PLAYWRIGHT_MODULE || 'playwright-core');
let browser, server, page;
const errors = [];
const modal = '.atc-cr-stage canvas', solo = '.fp-stage canvas';
const button = name => page.getByRole('button',{name,exact:true});
const click = name => button(name).click();
const current = () => page.evaluate(() => document.querySelector('#atc-creator').__creator.code());
const storage = () => page.evaluate(() => localStorage.getItem('atc-look'));
async function active(selector) {
  await page.waitForFunction(selector => document.querySelector(selector)?.dataset.api === 'webgpu' ||
    document.querySelector('.atc-cr-error'),selector);
  const api = await page.evaluate(selector => {
    const canvas = document.querySelector(selector);
    const context = canvas?.getContext('webgpu');
    const device = context?.getConfiguration()?.device;
    return { api:canvas?.dataset.api, active:!!device && device instanceof GPUDevice &&
      context instanceof GPUCanvasContext && !!canvas.getClientRects().length, gpu:device?.adapterInfo?.vendor };
  },selector);
  assert.ok(api.active && api.api === 'webgpu',JSON.stringify(api));
  return api;
}
async function shot(name,selector) {
  await active(selector);
  if (!CAPTURE_DIR) return;
  await page.waitForTimeout(380);
  await page.screenshot({path:join(CAPTURE_DIR,name+'.jpg'),quality:90});
}
async function gallery() {
  await page.waitForFunction(() => {
    const buttons = [...document.querySelectorAll('.atc-cr-opt')];
    return buttons.length && buttons.every(b => b.style.backgroundImage.includes('data:image/'));
  });
}
async function findPerson(name) {
  const total = Number((await page.locator('.atc-cr-pager span').allTextContents())[0]?.split('/')[1] || 1);
  for (let i=0;i<total;i++) {
    if (await button(name).count()) return click(name);
    await click('Další postavy');
  }
  assert.fail('Missing portrait '+name);
}
try {
  if (CAPTURE_DIR) await mkdir(CAPTURE_DIR,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:5499,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:760},deviceScaleFactor:1});
  page.setDefaultTimeout(30000);
  page.on('pageerror',e => { errors.push(e.message); console.error(e.stack?.slice(0,480)); });
  page.on('console',m => {
    if (/WGSL|GPUValidation|WebGPU|\[people\]/i.test(m.text()) || m.type() === 'error') console.log(m.text().slice(0,480));
  });
  await page.routeWebSocket('**/*',ws => {
    if (new URL(ws.url()).host === new URL(base).host) ws.connectToServer();
    else ws.close();
  });
  await page.route('**/*',r => r.request().url().startsWith(base) && r.request().method() === 'GET' ? r.continue() : r.abort());
  await page.goto(base+'dev/creator.html?modal=1',{waitUntil:'domcontentloaded'});
  console.log('creator',await active(modal));
  const options = await page.evaluate(async () => {
    const { creatorOptions } = await import('/js/characters/appearance.js');
    const { identities, legacy } = creatorOptions();
    return { ids:identities.map(a=>a.id), legacy:legacy.length };
  });
  console.log('loaded choices',options);
  assert.ok(options.legacy);
  const hg = options.ids.length > 0;
  let saved = null;
  if (hg) {
    assert.match(await current(),/^1-(hg_\w+)-\1$/);
    await gallery();
    await shot('hg-body',modal);
    const seen = new Set();
    for (const label of ['Muž','Žena']) {
      if (!await button(label).count()) continue;
      await click(label);
      await gallery();
      const pages = Number((await page.locator('.atc-cr-pager span').allTextContents())[0]?.split('/')[1] || 1);
      for (let p=0;p<pages;p++) {
        if (p) { await click('Další postavy'); await gallery(); }
        for (const b of await page.locator('.atc-cr-faces button').all()) {
          await b.click();
          const code = await current();
          assert.match(code,/^1-(hg_\w+)-\1$/);
          const id = code.split('-')[1];
          await page.waitForFunction(id => {
            const c = document.querySelector('.atc-cr-stage canvas');
            return c?.dataset.body === id && c.dataset.detail === '0' && c.dataset.surface === 'true';
          },id);
          await active(modal);
          if (['hg_gwen','hg_owen','hg_tara','hg_emma','hg_rose'].includes(id)) await shot(id,modal);
          seen.add(id);
        }
      }
      await shot(label === 'Muž' ? 'hg-man' : 'hg-woman',modal);
    }
    assert.deepEqual(seen,new Set(options.ids));
    console.log('rendered complete near meshes',seen.size);
    assert.equal(await button('Účes dál').count(),0);
    await findPerson('Gwen');
    await page.waitForFunction(()=>document.querySelector('.atc-cr-stage canvas')?.dataset.body==='hg_gwen');
    await click('Upravit obličej');
    const spacing = page.getByRole('slider',{name:'Rozestup očí'});
    await spacing.waitFor();
    await shot('gwen-before',modal);
    await spacing.press('End');
    await page.waitForFunction(()=>document.querySelector('.atc-cr-stage canvas').dataset.shaped==='true');
    await click('Zamknout · Rozestup očí');
    await click('Náhodná tvář');
    assert.equal(await spacing.inputValue(),'3');
    assert.ok(await spacing.isDisabled());
    await click('Vynulovat');
    assert.equal(await spacing.inputValue(),'3');
    await click('Odemknout · Rozestup očí');
    await click('Vynulovat');
    assert.equal(await current(),'1-hg_gwen-hg_gwen');
    await page.waitForFunction(()=>document.querySelector('.atc-cr-stage canvas').dataset.shaped==='false');
    for (const [part,index,key] of [['Oči',13,'End'],['Oči',44,'End'],['Nos',35,'Home'],
        ['Tváře',0,'End'],['Ústa a rty',32,'End'],['Čelist',25,'Home'],['Brada',4,'End']]) {
      await page.locator('.atc-face select').selectOption({label:part});
      await page.locator('[data-face="'+index+'"]').press(key);
    }
    await page.locator('.atc-face select').selectOption({label:'Oči'});
    await shot('gwen-after',modal);
    const chosen = await current();
    assert.match(chosen,/^3-gwen-/);
    await click('‹ Postavy');
    await findPerson('Tara');
    await findPerson('Gwen');
    assert.equal(await current(),chosen);
    await click('Uložit vzhled');
    assert.equal(await storage(),chosen);
    await page.evaluate(() => { window.__open(); });
    await active(modal);
    assert.equal(await current(),chosen);
    await click('Upravit obličej');
    assert.equal(await spacing.inputValue(),'3');
    await page.waitForFunction(()=>document.querySelector('.atc-cr-stage canvas').dataset.shaped==='true');
    await click('‹ Postavy');
    console.log('shape, locks, reset, switch and restore passed',chosen);
    saved = chosen;
    await click('Původní modely');
    await click('Účes dál');
    const draft = await current();
    await click('Hotové postavy');
    assert.equal(await current(),chosen);
    await click('Původní modely');
    assert.equal(await current(),draft);
  }
  await gallery();
  await shot('legacy-body',modal);
  await click('Účes dál');
  await shot('legacy-face',modal);
  const edited = await current();
  assert.match(edited,/^2-/);
  assert.equal(await storage(),saved);
  await click('Uložit vzhled');
  assert.equal(await storage(),edited);
  await page.evaluate(() => { window.__open(); });
  await active(modal);
  assert.equal(await current(),edited);
  await page.evaluate(() => {
    const stage = document.querySelector('#atc-creator').__creator.stage;
    stage.setLook({body:'m01',head:'m03',worn:2|16});
  });
  await page.waitForFunction(()=>document.querySelector('.atc-cr-stage canvas')?.dataset.body==='m01');
  await shot('fitting',modal);
  await page.evaluate(() => {
    const root = document.querySelector('#atc-creator');
    const side = root.querySelector('.atc-cr-side');
    for (const [type,id] of [['pointerdown',1],['pointercancel',1],['pointerup',1],['click',1],
      ['pointerdown',2],['pointerup',3],['click',3]]) {
      side.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:innerWidth-3,clientY:3,pointerId:id}));
    }
  });
  assert.equal(await current(),edited);
  await page.mouse.move(900,370);
  await page.mouse.down();
  await page.mouse.move(1277,3);
  await page.mouse.up();
  assert.equal(await current(),edited);
  await page.mouse.click(1277,3);
  assert.equal(await page.locator('#atc-creator').count(),0);
  await page.evaluate(async () => {
    const {showCreator} = await import('/js/characters/creator.js');
    window.draft = showCreator({modal:true,commit:false,code:'2-m03-m01-crest'});
  });
  await active(modal);
  assert.equal(await current(),'2-m03-m01-crest');
  if (hg) await click('Hotové postavy');
  await click('🎲 Náhodně');
  if (hg) {
    assert.match(await current(),/^1-(hg_\w+)-\1$/);
    await click('Muž');
    // The Frank thumbnail has already requested Owen's bank.
    await findPerson('Ben');
    await page.route('**/creator/morph/hg_ben.bin',r=>r.fulfill({status:503,body:'offline'}),{times:1});
    await click('Upravit obličej');
    await button('Zkusit znovu').waitFor();
    assert.equal(await current(),'1-hg_ben-hg_ben');
    assert.equal(await page.getByRole('slider').count(),0);
    await click('Zkusit znovu');
    await click('‹ Postavy');
    await findPerson('Owen');
    await page.waitForFunction(()=>{
      const c=document.querySelector('.atc-cr-stage canvas');
      return c?.dataset.body==='hg_owen' && c.dataset.detail==='0' && c.dataset.surface==='true';
    });
    await click('Upravit obličej');
    await page.locator('.atc-face select').selectOption({label:'Čelist'});
    await shot('owen-before',modal);
    for (const [part,index,key] of [['Oči',13,'Home'],['Oči',17,'End'],['Čelo a obočí',47,'Home'],
      ['Nos',35,'End'],['Tváře',0,'Home'],['Ústa a rty',32,'Home'],['Brada',6,'End'],['Čelist',25,'End']]) {
      await page.locator('.atc-face select').selectOption({label:part});
      await page.locator('[data-face="'+index+'"]').press(key);
    }
    await page.waitForFunction(()=>document.querySelector('.atc-cr-stage canvas').dataset.shaped==='true');
    await shot('owen-after',modal);
  }
  const draft = await current();
  if (hg) assert.match(draft,/^3-owen-/);
  await click('Uložit vzhled');
  assert.equal(await page.evaluate(()=>window.draft),draft);
  assert.equal(await storage(),edited);
  console.log('saved appearance, cancel and isolated multiplayer draft passed');

  let committed=edited;
  if (options.ids.includes('hg_owen')) {
    await page.evaluate(()=>{window.__open();});
    await active(modal);
    await click('Hotové postavy');
    await click('Muž');
    await click('Frank');
    await page.waitForFunction(()=>{
      const {dataset:c}=document.querySelector('.atc-cr-stage canvas');
      return c.preset==='frank' && c.shaped==='true' && c.detail==='0' && c.surface==='true';
    });
    assert.equal(await current(),'4-frank');
    await shot('frank',modal);
    await click('Upravit obličej');
    await page.locator('[data-face="13"]').press('End');
    committed=await current();
    assert.match(committed,/^4-frank-/);
    await click('‹ Postavy');
    await findPerson('Owen');
    assert.equal(await current(),'1-hg_owen-hg_owen');
    await page.waitForFunction(()=>{
      const {dataset:c}=document.querySelector('.atc-cr-stage canvas');
      return !c.preset && c.shaped==='false';
    });
    await click('Frank');
    assert.equal(await current(),committed);
    await click('Uložit vzhled');
    assert.equal(await storage(),committed);
    await page.evaluate(()=>{window.__open();});
    await active(modal);
    assert.equal(await current(),committed);
    await click('Upravit obličej');
    assert.equal(await page.locator('[data-face="13"]').inputValue(),'3');
    await click('Vynulovat');
    assert.equal(await current(),'4-frank');
    await page.keyboard.press('Escape');
    assert.equal(await storage(),committed);
    console.log('Frank preset, independent draft, save, restore and reset passed');
  }

  for (const css of ['style','loading','free-character']) await page.addStyleTag({url:base+'css/'+css+'.css'});
  await page.evaluate(async () => {
    const html = await (await fetch('/')).text();
    const template = new DOMParser().parseFromString(html,'text/html');
    document.body.append(template.getElementById('enter-overlay'));
    const {chooseFreeCharacter} = await import('/js/free-character.js');
    window.choice = chooseFreeCharacter();
  });
  console.log('free play',await active(solo));
  if (hg) {
    if (await button('Žena').count()) await click('Žena');
    await gallery();
    await page.locator('.atc-cr-faces button').first().click();
    await shot('free-face',solo);
    await click('Celá postava');
  } else {
    await click('Žena');
    await click('Účes dál');
  }
  await page.setViewportSize({width:390,height:844});
  await shot('free-mobile',solo);
  if (hg) {
    await click('Upravit obličej');
    await page.locator('.atc-face select').selectOption({label:'Nos'});
    await page.locator('[data-face="35"]').press('End');
    await page.waitForFunction(()=>document.querySelector('.fp-stage canvas').dataset.shaped==='true');
    await shot('morph-mobile',solo);
    assert.ok(await page.locator('.fp-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  const rect = await page.locator('.fp-go').boundingBox();
  assert.ok(rect && rect.y + rect.height <= 844);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>window.choice),undefined);
  assert.equal(await storage(),committed);
  console.log('free play, mobile layout and escape passed');
  const missing = '1-hg_missing-hg_missing';
  await page.evaluate(async look => {
    const saved = {v:3,money:77777,played:5200,savedAt:10,pos:{x:-95668,z:-6192,h:1},look};
    localStorage.setItem('atc-save-free',JSON.stringify(saved));
    const {chooseFreeCharacter} = await import('/js/free-character.js');
    window.choice = chooseFreeCharacter();
  },missing);
  await active(solo);
  assert.match(await page.locator('.fp-details').innerText(),/Dočasně/);
  await click('Pokračovat, kde jsem skončil');
  const result = await page.evaluate(()=>window.choice);
  assert.equal(result.freeLook,undefined);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('atc-save-free')).look),missing);
  assert.deepEqual(errors,[]);
  console.log('missing identity preserved on resume');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
