// One game page, actual menu and WebGPU renderer, loopback accounts only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createServer } from 'vite';
import { accountRoutes } from '../../../dev/account.js';
import { fixture } from './feedback-fixture.mjs';
import { customer, fixture as billing } from '../../../tests/premium-billing-fixture.mjs';

const { CAPTURE_DIR, PLAYWRIGHT_MODULE, TOUCH } = process.env;
const touch = TOUCH === '1';

test('WebGPU account board, shared posts, Free votes, owner opt-out and pricing', {timeout:140000}, async t => {
  const local = await fixture(t);
  const admin = await local.login('owner'), free = await local.login('reader'), paid = await local.login('player');
  const sim = billing();
  sim.subscriptions = [await local.restart(paid.uid)];
  sim.rows.set(paid.uid,{uid:paid.uid,customer,events:[]});
  const idea = {op:'create',category:'idea',title:'Noční linka do centra',
    description:'Po posledním vlaku už nic nejede. Hodil by se autobus z nádraží na třídu Míru.'};
  if (CAPTURE_DIR) await mkdir(CAPTURE_DIR,{recursive:true});
  const { chromium } = await import(PLAYWRIGHT_MODULE || 'playwright-core');
  const server = await createServer({
    root:resolve('.'), configFile:false, logLevel:'error', resolve:{alias:{three:resolve('libs/three.module.js')}},
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false}, optimizeDeps:{noDiscovery:true,include:[]},
    plugins:[accountRoutes,{name:'test-local',enforce:'pre',load(id) {
      if (id.endsWith('/server-config.js')) return 'export const SERVER_URL='+JSON.stringify(local.base);
    }}],
  });
  let browser,page;
  const errors = [];
  t.after(async () => {
    await page?.evaluate(() => window.gpu?.dispose()).catch(()=>{});
    await page?.close().catch(()=>{});
    await browser?.close().catch(()=>{});
    await server.close();
  });
  await server.listen();
  assert.equal((await server.ssrLoadModule('/server-config.js')).SERVER_URL,local.base);
  const base = server.resolvedUrls.local[0];
  Object.assign(sim.env,{GAME_ORIGIN:new URL(base).origin, ACCOUNT_ORIGIN:local.base,
    GAME_ACCOUNTS:{fetch:request=>fetch(request)}});
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  const size = touch ? {width:844,height:390} : {width:1280,height:720};
  page = await browser.newPage({serviceWorkers:'block', viewport:size, locale:'cs-CZ',hasTouch:touch,isMobile:touch});
  page.setDefaultTimeout(9000);
  page.on('pageerror',err=>{errors.push(err.message); console.log(err.stack);});
  let fail = false, writes = 0;
  await page.route('**/*',async route=>{
    const req = route.request(), url = req.url();
    if (url === base+'account/profile' || url === base+'account/premium/status') {
      const response = await sim.run(new Request(url, {method:'POST',headers:await req.allHeaders(),body:req.postData()}));
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    }
    if (url === base+'account/feedback') {
      if (req.postDataJSON().op === 'create') writes++;
      if (fail) return route.fulfill({status:503,json:{}});
    }
    if (url.startsWith(base) || url === local.base+'/health') return route.continue();
    return route.abort();
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.goto(base,{waitUntil:'domcontentloaded'});
  const gpu = await page.evaluate(async () => {
    const {openRenderer} = await import('/js/webgpu/renderer.js');
    window.gpu = await openRenderer(e=>{throw Error(e.message);});
    document.body.prepend(gpu.canvas);
    window.checkGPU = () => {
      const ctx = gpu.canvas.getContext('webgpu');
      if (!(ctx instanceof GPUCanvasContext && gpu.device instanceof GPUDevice && ctx === gpu.context &&
          ctx.getConfiguration()?.device === gpu.device && !gpu.device.adapterInfo.isFallbackAdapter))
        throw Error('Inactive WebGPU');
      return 'webgpu';
    };
    return [checkGPU(),gpu.label];
  });
  assert.equal(gpu[0],'webgpu');
  t.diagnostic(gpu.join(' '));
  const capture = async name => {
    assert.equal(await page.evaluate(()=>checkGPU()),'webgpu');
    if (!CAPTURE_DIR) return;
    await page.waitForTimeout(200);
    await page.screenshot({path:join(CAPTURE_DIR,(touch?'mobile-':'pc-')+name+'.jpg'),quality:90});
  };
  const locator = selector => page.locator(selector);
  const click = async selector => touch ? locator(selector).tap() : locator(selector).click();
  const esc = () => page.keyboard.press('Escape');
  const board = locator('.atc-feedback.atc-open');
  const ready = async () => {
    await board.locator('.fb-post').first().waitFor();
    await board.locator('[aria-busy=true]').waitFor({state:'detached'});
  };
  const open = async () => { await click('.mp-feedback'); await ready(); };
  async function signIn(user) {
    await page.context().addCookies([{name:'__Secure-atc', value:user.session, domain:'127.0.0.1',
      path:'/account', secure:true, httpOnly:true, sameSite:'Strict'}]);
    const current = await page.evaluate(async () => {
      const {account,restoreAccount} = await import('/js/account.js');
      await restoreAccount(true);
      return account()?.uid;
    });
    assert.equal(current,user.uid);
  }
  async function fit() {
    assert.deepEqual(await board.evaluate(root=>[...root.querySelectorAll('.atc-pn-body,.fb-board,.fb-form,.fb-post,.fb-bar')]
      .filter(el=>el.clientWidth && el.scrollWidth > el.clientWidth+1).map(el=>el.className)),[]);
  }
  try {
    await locator('.atc-account:enabled').waitFor({timeout:40000});
    await locator('#enter-overlay').waitFor({state:'hidden'});
    await signIn(paid);
    await click('.atc-account');
    await click('.mp-feedback');
    await board.locator('.fb-empty').waitFor();
    await click('.fb-board .fb-primary');
    await locator('.fb-form input').fill(idea.title);
    await locator('.fb-form textarea').fill(idea.description);
    await click('.fb-form .fb-primary');
    await ready();
    await click('.fb-like');
    await ready();
    const item = (await local.run(free,{op:'list'})).items[0].id;
    await esc();
    await locator('.mp-feedback').waitFor();
    await esc();
    await signIn(admin);
    await click('.atc-account');
    await locator('.mp-feedback').waitFor();
    assert.ok(await locator('.mp-feedback').evaluate(el=>{
      const rect=el.getBoundingClientRect(), body=el.closest('.atc-pn-body').getBoundingClientRect();
      return rect.top >= body.top && rect.bottom <= body.bottom;
    }));
    await capture('account');
    await open();
    await click('.fb-board .fb-primary');
    await click('.fb-categories .fb-bug');
    await locator('.fb-form input').fill('Nefunguje značka u mostu');
    await locator('.fb-form textarea').fill('Při cestě z centra se šipka otočí až po odbočení. Na kole je to stejné.');
    await fit();
    await capture('form');
    await click('.fb-form .fb-primary');
    await ready();
    assert.equal(await board.locator('.fb-post').count(),2);
    assert.equal(writes,2);
    await capture('premium');
    await click('.fb-board .fb-primary');
    assert.equal(await board.locator('.fb-categories .fb-idea').getAttribute('aria-pressed'),'true');
    assert.equal(await board.locator('.fb-form textarea').inputValue(),'');
    await click('.fb-cancel');
    await click('.fb-tab[value=bug]');
    await ready();
    assert.equal(await board.locator('.fb-post').count(),1);
    await click('.fb-like');
    await ready();
    assert.equal(await board.locator('.fb-like').getAttribute('aria-pressed'),'true');
    await esc();
    await click('.mp-premium');
    await open();
    assert.match(await board.locator('.fb-board .fb-primary').innerText(),/Premium/);
    await click('.fb-board .fb-primary');
    await locator('dialog.atc-premium[open]').waitFor();
    assert.equal(await locator('.premium-preview h3').innerText(),'Návrhy do hry');
    await capture('pricing');
    await esc();
    await locator('dialog.atc-premium').waitFor({state:'detached'});
    assert.ok(await board.isVisible());
    await esc();
    await locator('.mp-feedback').waitFor();
    await esc();
    await signIn(free);
    await click('.atc-account');
    await open();
    assert.equal(await locator('.mp-premium').count(),0);
    assert.match(await board.locator('.fb-board .fb-primary').innerText(),/Premium/);
    const vote = '.fb-post:has(.fb-tag.fb-idea) .fb-like';
    assert.equal(await locator(vote).getAttribute('aria-pressed'),'false');
    await click(vote);
    await ready();
    assert.equal(await locator(vote).innerText(),'2');
    assert.equal(await board.locator('h3').first().innerText(),idea.title);
    await fit();
    await capture('free');
    await click(vote);
    await ready();
    assert.equal(await locator(vote).innerText(),'1');
    assert.equal((await local.run(admin,{op:'list'})).items.find(x=>x.id===item).votes,1);
    fail = true;
    await click(vote);
    await ready();
    assert.match(await board.locator('.fb-error').innerText(),/nepodařilo/);
    assert.equal(await locator(vote).innerText(),'1');
    fail = false;
    await click('.fb-refresh');
    await ready();
    assert.equal(await board.locator('.fb-error').count(),0);
    assert.equal(writes,2);
    for (const [width,height] of touch ? [[667,375],[568,320]] : [[390,844],[320,568]]) {
      await page.setViewportSize({width,height});
      await fit();
      await capture('free-'+width);
    }
    await page.setViewportSize(size);
    const rect = await board.locator('h3').first().boundingBox();
    await page.mouse.move(rect.x+4,rect.y+4);
    await page.mouse.down();
    await page.mouse.move(2,2,{steps:5});
    await page.mouse.up();
    assert.ok(await board.isVisible());
    const event = {pointerId:1,button:0,clientX:2,clientY:2,bubbles:true};
    for (const cancel of [true,false]) {
      await board.dispatchEvent('pointerdown',event);
      if (cancel) await board.dispatchEvent('pointercancel',event);
      await board.dispatchEvent('pointerup',{...event,pointerId:cancel?1:2});
      await board.dispatchEvent('click',event);
      assert.ok(await board.isVisible());
    }
    if (touch) await page.touchscreen.tap(2,2);
    else await page.mouse.click(2,2);
    await locator('.mp-feedback').waitFor();
    assert.equal(await board.count(),0);
    // User content is displayed literally and never interpreted as markup.
    const markup = '<b>Text bez formátování</b>';
    assert.deepEqual(await page.evaluate(async title=>{
      const {card} = await import('/js/premium/feedback/view.js');
      const row = card({title,description:title,created:Date.now(),category:'bug',liked:false,votes:0});
      return [row.querySelector('h3').textContent,row.querySelector('p').textContent,row.querySelectorAll('b').length];
    },markup),[markup,markup,0]);
    assert.deepEqual(errors,[]);
  } catch(error) {
    console.error((await page.locator('body').innerText().catch(()=>'')).slice(-500));
    await capture('debug').catch(()=>{});
    throw error;
  }
});
