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
async function faceStep() {
  assert.equal(await button('Uložit vzhled').count(),0);
  await click('Další');
  await page.locator('[data-face="13"]').waitFor();
  assert.equal(await page.locator('.atc-face select').count(),0);
  assert.equal(await page.locator('[data-face]').count(),50);
  assert.equal(await button('Uložit vzhled').count(),0);
}
async function bodyStep() {
  await click('Další');
  await page.locator('[data-body-field="0"]').waitFor();
  assert.equal(await page.locator('[data-body-field]').count(),4);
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
  const ids = await page.evaluate(async () => {
    const { creatorOptions } = await import('/js/characters/appearance.js');
    return creatorOptions().identities.map(a=>a.id);
  });
  assert.equal(ids.length,120);
  const onlyHG = async () => {
    assert.equal(await button('Původní modely').count(),0);
    assert.equal(await button('Hotové postavy').count(),0);
    assert.equal(await button('Účes dál').count(),0);
    const shown = await page.locator('.atc-cr-faces button').evaluateAll(bs=>bs.map(b=>b.dataset.field.slice(4)));
    assert.ok(shown.length && shown.every(id=>id.startsWith('hg_') && ids.includes(id)));
  };
  await onlyHG();
  {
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
    assert.deepEqual(seen,new Set(ids));
    console.log('rendered complete near meshes',seen.size);
    assert.equal(await button('Účes dál').count(),0);
    await findPerson('Gwen');
    await page.waitForFunction(()=>document.querySelector('.atc-cr-stage canvas')?.dataset.body==='hg_gwen');
    await faceStep();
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
      await click(part);
      await page.locator('[data-face="'+index+'"]').press(key);
    }
    await click('Oči');
    await shot('gwen-after',modal);
    const chosen = await current();
    assert.match(chosen,/^3-gwen-/);
    await click('Zpět');
    await findPerson('Tara');
    await findPerson('Gwen');
    assert.equal(await current(),chosen);
    await faceStep();
    await bodyStep();
    const waist=page.locator('[data-body-field="2"]');
    await shot('gwen-body-before',modal);
    await waist.press('End');
    await page.waitForFunction(()=>document.querySelector('.atc-cr-stage canvas').dataset.proportioned==='true');
    await shot('gwen-body-after',modal);
    await click('Zamknout · Obvod pasu');
    await click('Náhodné proporce');
    assert.equal(await waist.inputValue(),'3');
    await click('Vynulovat');
    await click('Odemknout · Obvod pasu');
    const custom=await current();
    assert.match(custom,/^5-gwen-/);
    await click('Zpět');
    assert.equal(await spacing.inputValue(),'3');
    await bodyStep();
    assert.equal(await waist.inputValue(),'3');
    await click('Uložit vzhled');
    assert.equal(await storage(),custom);
    await page.evaluate(() => { window.__open(); });
    await active(modal);
    assert.equal(await current(),custom);
    await faceStep();
    assert.equal(await spacing.inputValue(),'3');
    await bodyStep();
    assert.equal(await waist.inputValue(),'3');
    await click('Vynulovat');
    assert.equal(await current(),chosen);
    await click('Zpět');
    await page.waitForFunction(()=>document.querySelector('.atc-cr-stage canvas').dataset.shaped==='true');
    await click('Zpět');
    console.log('shape, locks, reset, switch and restore passed',chosen);
    await onlyHG();
    await page.keyboard.press('Escape');
  }
  // An old save is only replaced on confirmation, even when its model
  // is present in the renderer and can still be worn by an existing player.
  const edited = '2-m03-m01-crest';
  await page.evaluate(code=>{
    localStorage.setItem('atc-look',code);
    window.__open();
  },edited);
  await active(modal);
  await onlyHG();
  assert.match(await current(),/^1-(hg_\w+)-\1$/);
  await shot('old-save-draft',modal);
  assert.equal(await storage(),edited);
  // The fitting mirror can still display the old head without selecting it.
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
  const fresh = await current();
  assert.match(fresh,/^1-(hg_\w+)-\1$/);
  await page.mouse.move(900,370);
  await page.mouse.down();
  await page.mouse.move(1277,3);
  await page.mouse.up();
  assert.equal(await current(),fresh);
  await page.mouse.click(1277,3);
  assert.equal(await page.locator('#atc-creator').count(),0);
  await page.evaluate(async () => {
    const {showCreator} = await import('/js/characters/creator.js');
    window.draft = showCreator({modal:true,commit:false,code:'2-m03-m01-crest'});
  });
  await active(modal);
  await onlyHG();
  assert.match(await current(),/^1-(hg_\w+)-\1$/);
  for (let i=0;i<5;i++) {
    await click('🎲 Náhodně');
    assert.match(await current(),/^1-(hg_\w+)-\1$/);
  }
  {
    await click('Muž');
    // The Frank thumbnail has already requested Owen's bank.
    await findPerson('Ben');
    await page.route('**/creator/morph/hg_ben.bin',r=>r.fulfill({status:503,body:'offline'}),{times:1});
    await click('Další');
    await button('Zkusit znovu').waitFor();
    assert.equal(await current(),'1-hg_ben-hg_ben');
    assert.equal(await page.getByRole('slider').count(),0);
    await click('Zkusit znovu');
    await page.locator('[data-face="13"]').waitFor();
    await click('Zpět');
    await findPerson('Owen');
    await page.waitForFunction(()=>{
      const c=document.querySelector('.atc-cr-stage canvas');
      return c?.dataset.body==='hg_owen' && c.dataset.detail==='0' && c.dataset.surface==='true';
    });
    await faceStep();
    await click('Čelist');
    await shot('owen-before',modal);
    for (const [part,index,key] of [['Oči',13,'Home'],['Oči',17,'End'],['Čelo a obočí',47,'Home'],
      ['Nos',35,'End'],['Tváře',0,'Home'],['Ústa a rty',32,'Home'],['Brada',6,'End'],['Čelist',25,'End']]) {
      await click(part);
      await page.locator('[data-face="'+index+'"]').press(key);
    }
    await page.waitForFunction(()=>document.querySelector('.atc-cr-stage canvas').dataset.shaped==='true');
    await shot('owen-after',modal);
  }
  const draft = await current();
  assert.match(draft,/^3-owen-/);
  await bodyStep();
  await click('Uložit vzhled');
  assert.equal(await page.evaluate(()=>window.draft),draft);
  assert.equal(await storage(),edited);
  console.log('saved appearance, cancel and isolated multiplayer draft passed');

  let committed=edited;
  {
    await page.evaluate(()=>{window.__open();});
    await active(modal);
    await onlyHG();
    await click('Muž');
    await click('Frank');
    await page.waitForFunction(()=>{
      const {dataset:c}=document.querySelector('.atc-cr-stage canvas');
      return c.preset==='frank' && c.shaped==='true' && c.detail==='0' && c.surface==='true';
    });
    assert.equal(await current(),'4-frank');
    await page.waitForFunction(()=>document.querySelector('.atc-cr-frank span').style.backgroundImage.includes('data:image/'));
    await shot('frank',modal);
    await faceStep();
    await page.locator('[data-face="13"]').press('End');
    committed=await current();
    assert.match(committed,/^4-frank-/);
    await click('Zpět');
    await findPerson('Owen');
    assert.equal(await current(),'1-hg_owen-hg_owen');
    await page.waitForFunction(()=>{
      const {dataset:c}=document.querySelector('.atc-cr-stage canvas');
      return !c.preset && c.shaped==='false';
    });
    await click('Frank');
    assert.equal(await current(),committed);
    await faceStep();
    await bodyStep();
    await click('Uložit vzhled');
    assert.equal(await storage(),committed);
    await page.evaluate(()=>{window.__open();});
    await active(modal);
    assert.equal(await current(),committed);
    await faceStep();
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
  await click('Nová postava');
  await page.locator('.fp-name input').fill('Jana Testovací');
  await click('Vybrat vzhled');
  await onlyHG();
  await click('Náhodná postava');
  await onlyHG();
  await click('Žena');
  await gallery();
  await page.locator('.atc-cr-faces button').first().click();
  await shot('free-face',solo);
  await click('Celá postava');
  await page.setViewportSize({width:390,height:844});
  await shot('free-mobile',solo);
  for (const sex of ['Muž','Žena']) {
    await click(sex);
    const rules = await page.locator('.atc-cr-pager').boundingBox();
    const actions = await page.locator('.fp-actions').boundingBox();
    assert.ok(rules.y + rules.height <= actions.y);
  }
  {
    await faceStep();
    await shot('face-mobile',solo);
    await click('Ústa a rty');
    await page.locator('[data-face="29"]').press('Home');
    await shot('lips-mobile',solo);
    assert.equal(await button('Ústa a rty').getAttribute('aria-current'),'location');
    await click('Nos');
    await page.locator('[data-face="35"]').press('End');
    await page.waitForFunction(()=>document.querySelector('.fp-stage canvas').dataset.shaped==='true');
    await shot('morph-mobile',solo);
    assert.ok(await page.locator('.fp-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  await bodyStep();
  await page.locator('[data-body-field="0"]').press('End');
  await page.waitForFunction(()=>document.querySelector('.fp-stage canvas').dataset.proportioned==='true');
  await shot('body-mobile',solo);
  await click('Celá postava');
  await page.locator('[data-body-field="3"]').press('Home');
  await click('Detail těla');
  assert.ok(await page.locator('.fp-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.equal(await button('Začít v Pardubicích').count(),1);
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
  await page.locator('.fp-name input').fill('Zdeněk');
  await click('Uložit jméno');
  await click('Pokračovat, kde jsem skončil');
  const result = await page.evaluate(()=>window.choice);
  assert.equal(result.freeLook,undefined);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('atc-save-free')).look),missing);
  console.log('missing identity preserved on resume');
  await page.evaluate(async () => {
    const {catalog,setCatalog}=await import('/js/characters/cast.js');
    const {showCreator}=await import('/js/characters/creator.js');
    const saved=catalog();
    window.restoreRoster=()=>setCatalog(saved);
    setCatalog(saved.filter(a=>!a.hg));
    window.noHG=showCreator({modal:true,code:'1-m01-m01'});
  });
  await button('Zkusit znovu').waitFor();
  assert.equal(await page.locator('.atc-cr-faces,#atc-creator').count(),0);
  assert.equal(await storage(),committed);
  await page.evaluate(()=>window.restoreRoster());
  await click('Zkusit znovu');
  await active(modal);
  await onlyHG();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>window.noHG),null);
  assert.equal(await storage(),committed);
  console.log('no legacy fallback when HG is unavailable, retry and cancel passed');
  await page.setViewportSize({width:1280,height:760});
  await page.evaluate(async () => {
    const {showCreator}=await import('/js/characters/creator.js');
    window.campaign=showCreator({code:'1-m01-m01',start:'Začít příběh',commit:false});
  });
  await active(modal);
  await onlyHG();
  await click('🎲 Náhodně');
  const story = await current();
  assert.match(story,/^1-(hg_\w+)-\1$/);
  await faceStep();
  await bodyStep();
  await click('Začít příběh');
  assert.equal(await page.evaluate(()=>window.campaign),story);
  assert.equal(await storage(),committed);
  assert.deepEqual(errors,[]);
  console.log('campaign draft passed');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
