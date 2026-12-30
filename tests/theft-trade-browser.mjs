// One isolated UI page. The caller must supply a local playwright-core module.
// Mount the real phone, dealer, bag, wallet and host handoff. No city loop.
import { createServer } from 'vite';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const output = process.env.CAPTURE_DIR;
const errors = [];
let server, browser, page;
const tap = name => page.getByRole('button',{name,exact:typeof name==='string'}).tap();
const shot = async name => {
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  const size = await page.locator('.atc-open .atc-pn-body').evaluate(n=>[n.scrollWidth,n.clientWidth]);
  assert.ok(size[0] <= size[1]+1,name+' horizontal overflow '+size.join('/'));
  if (output) await page.screenshot({path:join(output,name+'.png'),animations:'disabled'});
};
try {
  if (output) await mkdir(output,{recursive:true});
  server = await createServer({ server:{ host:'127.0.0.1', port:0, hmr:false, watch:null }, logLevel:'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio'] });
  page = await browser.newPage({ viewport:{width:375,height:720},hasTouch:true,isMobile:true,serviceWorkers:'block' });
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>{
    const location = r.request().url();
    if (location === url+'trade-fixture') return r.fulfill({ contentType:'text/html',body:
      '<!doctype html><html class="mobile" lang="cs"><meta name="viewport" content="width=device-width, initial-scale=1">'+
      '<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/dealer.css">'+
      '<link rel="stylesheet" href="/css/touch.css"><body><canvas width="16" height="16"></canvas></body></html>' });
    return location.startsWith(url) ? r.continue() : r.abort();
  });
  await page.goto(url+'trade-fixture');
  const gpu = await page.evaluate(async()=>{
    const device = await (await navigator.gpu?.requestAdapter())?.requestDevice();
    if (!device) return false;
    const context = document.querySelector('canvas').getContext('webgpu');
    context.configure({device,format:navigator.gpu.getPreferredCanvasFormat()});
    const encoder = device.createCommandEncoder();
    encoder.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),
      clearValue:[.05,.06,.085,1],loadOp:'clear',storeOp:'store'}]}).end();
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    return context.getConfiguration().device === device;
  });
  assert.equal(gpu,true,'WebGPU device required');
  console.log('WebGPU canvas configured and submitted');
  await page.evaluate(async()=>{
    const [{makePhone},{makePhoneHome},{Dealer},{Armory},{Bag},{withTrunkFinds},wallet,
      {delivery,tierOf},{createTheftTrade},{Scene}] = await Promise.all([
      import('/js/phone.js'),import('/js/phone-home.js'),import('/js/dealer.js'),import('/js/armory.js'),
      import('/js/stores/cart.js'),import('/js/hunting/trunk-finds.js'),import('/js/wallet.js'),
      import('/js/theft/access.js'),import('/js/theft/trade/index.js'),import('/libs/three.module.js')]);
    const phone = makePhone({clock:()=> '16:20'});
    const player = {pos:{x:0,z:0},y:10};
    const map = {waypoint:null,setWaypoint(x,z) { this.waypoint = x === null ? null : {x,z}; }};
    const cars = ['fabia','golf4','octaviaCombi'].map((kind,i)=>({
      kind,color:[0x8c1a22,0x263c5e,0x8a9096][i],x:20+i*30,z:40,y:10,speed:0,
      mesh:{parent:{}},parkIdx:i,_lockDraw:.55,
    }));
    const bag = new Bag(withTrunkFinds(localStorage),'trade-test');
    const road = { d:1,n:'Palackého třída',t:'residential',p:[[190,28],[250,28]] };
    const world = { walkY:()=>10,collide:()=>false,stores:{bag},city:{chunkIndex:new Map([['1,0',{roads:[road]}]])} };
    const dealer = new Dealer({ scene:new Scene(),world,player,map,phone,foot:{arms:new Armory(null,false)},
      cars:()=>[],blocked:()=>false,walking:()=>true,input:{cancelCombat(){}} });
    const home = makePhoneHome({phone,contacts:()=>dealer.screen,campaign:()=>null,balance:wallet.money});
    const notes = [];
    const host = { dealer,phone,map,bag,player,world,enabled:()=>true,driving:()=>player.inCar,parked:()=>cars,
      tierOf,notify:m=>notes.push(m),loan:()=>null,claimed:()=>false,cargo:()=>false,
      vehicles:{cars:new Set(cars),remove(c) {this.cars.delete(c);}},parkedFleet:[...cars],driverless:{active:new Set()} };
    const trade = createTheftTrade({...host,...delivery(host,{protectedCar:()=>false,event(){}})});
    window.fx = {dealer,phone,map,trade,wallet,player,cars,home,notes};
    phone.show(home);
  });
  await tap('Kontakty');
  await shot('contacts');
  await page.locator('.tt-contact').tap();
  await shot('first');
  assert.equal(await page.locator('.tt-order .ph-primary').count(),0);
  await tap('Otevřít kontakt na Romana');
  await page.locator('.dc-dial').tap();
  await page.waitForFunction(()=>!!fx.dealer.place && !!document.querySelector('.dc-note'));
  await tap('Zavěsit');
  assert.ok(await page.evaluate(()=>{
    const {player,dealer} = fx;
    Object.assign(player.pos,dealer.place.door);
    player.y = dealer.place.y;
    if (!dealer.use()) return false;
    dealer.step(1.7,0);
    return dealer.ready;
  }));
  await tap('Nářadí');
  await shot('tools');
  await page.setViewportSize({width:667,height:375});
  await shot('tools-landscape');
  const last = await page.locator('.tt-buy').last().boundingBox();
  assert.ok(last.y + last.height <= 375,JSON.stringify(last));
  assert.equal(await page.locator('.tt-buy:enabled').count(),1);
  await page.locator('.tt-buy').first().tap();
  assert.equal(await page.evaluate(()=>fx.wallet.money()),2150);
  assert.equal(await page.locator('.tt-buy:enabled').count(),0);
  await tap('Zbraně');
  assert.equal(await page.locator('.dv-controls button').isVisible(),true);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>fx.dealer.open),false);
  await page.evaluate(()=>fx.phone.show(fx.home));
  await tap('Kontakty');
  await page.locator('.tt-contact').tap();
  await shot('offers-landscape');
  await page.setViewportSize({width:320,height:570});
  await shot('offers-narrow');
  await page.locator('.tt-order .ph-primary').first().tap();
  assert.deepEqual(await page.evaluate(()=>fx.map.waypoint),{x:20,z:40});
  await page.evaluate(()=>{
    const {player,cars,trade} = fx;
    const car = player.inCar = cars.shift();
    car.seats = [player];
    car.theftAccess = 'started';
    car.unlocked = true;
    trade.success(car,'lock');
    trade.success(car,'start');
    trade.step(.4);
  });
  assert.deepEqual(await page.evaluate(()=>fx.map.waypoint),{x:220,z:28});
  await page.evaluate(()=>{
    const {player,trade,cars,phone,home,map} = fx;
    const car = player.inCar;
    Object.assign(car,map.waypoint);
    Object.assign(player.pos,map.waypoint);
    trade.step(.4);
    car.seats = [];
    player.inCar = null;
    cars.push(car);
    player.pos.x+=2;
    trade.step(.4);
    phone.show(home);
  });
  await tap('Kontakty');
  await page.locator('.tt-contact').tap();
  await shot('handoff');
  await tap(/^Předat za/);
  await shot('paid');
  const result = await page.evaluate(()=>[fx.wallet.money(),fx.cars.length,fx.notes.at(-1)]);
  assert.deepEqual(result.slice(0,2),[3470,2]);
  assert.match(result[2],/důvěra 1/);
  await page.setViewportSize({width:1024,height:740});
  await page.mouse.move(860,410);
  await page.mouse.down();
  await page.mouse.move(40,200);
  await page.mouse.up();
  assert.equal(await page.evaluate(()=>fx.phone.isOpen),true);
  await page.mouse.click(40,200);
  assert.equal(await page.evaluate(()=>fx.phone.isOpen),false);
  await page.evaluate(()=>fx.phone.show(fx.home));
  await page.keyboard.press('4');
  await page.keyboard.press('2');
  await shot('desktop');
  assert.equal(await page.evaluate(()=>fx.phone.screen.title),'Překupník');
  await page.keyboard.press('Escape');
  await page.evaluate(()=>fx.dealer.cancel());
  assert.deepEqual(errors,[]);
  console.log('PASS touch and keyboard. Roman, tools, contracts, GPS, exit, payment and modal dismissal', result);
} catch (error) {
  console.error(errors,await page?.evaluate(()=>document.body.innerText.slice(-700)).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
