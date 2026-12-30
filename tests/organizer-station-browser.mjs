// Isolated station dialog, no world, driver, accounts or public requests.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { join } from 'node:path';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const html = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/js/race/style.css">' +
  '<link rel="stylesheet" href="/js/race/organizer-offer.css"><body></body>';
let server, browser, page;
try {
  server = await createServer({server:{host:'127.0.0.1',port:5488,watch:null,hmr:false},
    optimizeDeps:{noDiscovery:true},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',hasTouch:true,viewport:{width:1280,height:720}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const request = route.request();
    if (request.url() === url) return route.fulfill({contentType:'text/html',body:html});
    if (request.method() !== 'GET' || !request.url().startsWith(url)) {
      errors.push(request.url());
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(url);
  assert.ok(await page.evaluate(async () => !!(await navigator.gpu?.requestAdapter())));
  await page.evaluate(async () => {
    const {organizerOffer} = await import('/js/race/organizer-offer.js');
    window.starts = [];
    window.openOffer = (mission,balance) => {
      window.balance = balance;
      window.offer = organizerOffer({
        mission, money:()=>window.balance,
        start(choice) {
          if (document.body.dataset.panelOpen) throw Error('panel open at launch');
          window.starts.push(choice);
          return !window.refuse;
        },
        otherRaces() { window.other = true; },
      });
    };
  });
  const open = (mission,balance=2891) => page.evaluate(args=>window.openOffer(...args),[mission,balance]);
  const card = page.locator('.db-bet');
  const accept = card.locator('.db-primary');
  const input = card.locator('input');
  const all = page.getByRole('button',{name:'Všechno'});
  const snap = async name => {
    const sizes = await card.locator('.atc-pn-body').evaluate(e=>[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight]);
    console.log(name,sizes);
    assert.ok(sizes[1] <= sizes[0]+1,'no horizontal scrolling');
    if (process.env.CAPTURE_DIR) await page.screenshot({path:join(process.env.CAPTURE_DIR,name+'.png')});
  };
  await open(true);
  assert.ok(await input.isHidden());
  assert.match(await accept.textContent(),/2\s891/);
  assert.deepEqual(await card.locator('.db-bet-results strong').allTextContents(),['5 782 Kč','0 Kč']);
  await snap('mission');
  await page.mouse.move(640,350);
  await page.mouse.down();
  await page.mouse.move(3,3);
  await page.mouse.up();
  assert.ok(await card.isVisible());
  await page.evaluate(()=>{
    const root = window.offer.root;
    for (const [type,pointerId] of [['pointerdown',1],['pointerup',2],['click',2],
      ['pointerdown',3],['pointercancel',3],['pointerup',3],['click',3]])
      root.dispatchEvent(new PointerEvent(type,{pointerId,clientX:3,clientY:3,bubbles:true}));
  });
  assert.ok(await card.isVisible());
  await page.mouse.click(3,3);
  assert.ok(await card.isHidden());
  await open(false);
  await page.keyboard.press('Escape');
  assert.ok(await card.isHidden());
  await open(true);
  await page.getByRole('button',{name:'Odmítnout'}).tap();
  assert.ok(await card.isHidden());
  await open(false);
  await page.getByText('Časovka, žebříček a přátelé').tap();
  assert.ok(await page.evaluate(()=>window.other));
  assert.deepEqual(await page.evaluate(()=>window.starts),[]);
  await page.setViewportSize({width:390,height:844});
  await open(false);
  assert.equal(await input.getAttribute('inputmode'),'numeric');
  for (const value of ['','0','-1','1.5','2e2','2892']) {
    await input.fill(value);
    assert.ok(await accept.isDisabled(),value);
  }
  await input.fill('17');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>window.starts.length),0);
  assert.deepEqual(await card.locator('.db-bet-results strong').allTextContents(),['2 908 Kč','2 874 Kč']);
  await snap('partial');
  await all.tap();
  assert.equal(await input.inputValue(),'2891');
  await page.setViewportSize({width:844,height:390});
  await snap('landscape');
  await page.evaluate(()=>{window.balance=100;});
  await accept.tap();
  assert.ok(await accept.isDisabled());
  assert.equal(await page.evaluate(()=>window.starts.length),0);
  await all.tap();
  await page.evaluate(()=>{window.refuse=true;});
  await accept.tap();
  assert.ok(await card.isVisible());
  assert.match(await card.getByRole('alert').textContent(),/neodečetla/);
  await page.evaluate(()=>{window.refuse=false;});
  await input.fill('42');
  await accept.tap();
  assert.ok(await card.isHidden());
  await open(true,0);
  await snap('zero');
  await accept.tap();
  await open(false,0);
  assert.ok(await accept.isHidden());
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:320,height:568});
  await open(false,4000000000000000);
  await all.tap();
  await snap('large');
  assert.ok(await accept.isEnabled());
  await page.keyboard.press('Escape');
  await open(true);
  await accept.tap();
  const starts = await page.evaluate(()=>window.starts);
  assert.deepEqual(starts.map(s=>s.organizerBet),[
    {stake:100,mission:false},{stake:42,mission:false},{stake:0,mission:true},{stake:2891,mission:true},
  ]);
  for (const choice of starts) assert.ok(!choice.live && !choice.personal && !choice.rival);
  assert.deepEqual(errors,[]);
  console.log('Station offer and touch controls OK. DOM only.');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
