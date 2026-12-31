// One game page, actual local account Worker, no external payments or sign-in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createServer } from 'vite';
import { fixture, subscribe } from './feedback-fixture.mjs';
import { client, sleep } from './helpers.js';
import { placeById } from '../../../js/startplace.js';

const { CAPTURE_DIR, PLAYWRIGHT_MODULE, TEST_WORLD = 'relaxed' } = process.env;

test('Free and Premium select a city without Dev Mode, then play online in Prague', {timeout:300000}, async t => {
  const local = await fixture(t);
  const free = await local.login('visitor'), paid = await local.login('member'), admin = await local.login('owner');
  for (const [user,name] of [[free,'Eva'],[paid,'Tomáš'],[admin,'Petr']]) {
    const response = await local.send(user,{name,look:'1-hg_owen-hg_owen'},'character');
    assert.equal(response.status,200);
  }
  const membership = await subscribe(local,paid);
  // A city choice should still be available and override the previous ground point.
  const {ticket} = await (await local.send(free,{world:'realistic',version:1},'join')).json();
  const seed = client(local.base.replace('http:', 'ws:')+'/ws?world=realistic',{protocols:['atc-v2',ticket]});
  t.after(()=>seed.ws.terminate());
  await seed.hello(free.uid);
  await seed.wait(m=>m.t==='welcome');
  const brno = placeById('brno');
  seed.send({t:'state',state:{x:brno.x,z:brno.z,y:215,h:0}});
  for (let i=0; i<40; i++) {
    const profile = await (await local.send(free,{},'profile')).json();
    if (profile.positions.realistic?.x === brno.x) break;
    await sleep(50);
  }
  seed.ws.close();
  const server = await createServer({
    logLevel:'error', server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
    plugins:[{name:'local-accounts',enforce:'pre',load(id) {
      if (id.endsWith('/server-config.js')) return 'export const SERVER_URL='+JSON.stringify(local.base);
    }}],
  });
  let browser,page;
  t.after(async () => {
    await page?.close().catch(()=>{});
    await browser?.close();
    await server.close();
  });
  await server.listen();
  assert.equal((await server.ssrLoadModule('/server-config.js')).SERVER_URL,local.base);
  const base = server.resolvedUrls.local[0];
  const { chromium } = await import(PLAYWRIGHT_MODULE || 'playwright-core');
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  const desktop = {width:1280,height:800};
  page = await browser.newPage({serviceWorkers:'block', viewport:desktop,locale:'cs-CZ'});
  page.setDefaultTimeout(20000);
  const errors = [], joins = [];
  page.on('pageerror',err=>{errors.push(err.message); t.diagnostic(err.message.slice(0,200));});
  page.on('websocket',ws=>assert.equal(new URL(ws.url()).hostname,'127.0.0.1'));
  await page.route('**/*',async route=>{
    const req = route.request(), url = req.url();
    if (url === base+'account/join') joins.push(req.postDataJSON().world);
    if (url.startsWith(base) || url === local.base+'/health') return route.continue();
    return route.abort();
  });
  await membership(page, base);
  const session = user => page.context().addCookies([{name:'__Secure-atc', value:user.session, domain:'127.0.0.1',
    path:'/account', secure:true, httpOnly:true, sameSite:'Strict'}]);
  await session(free);
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,preset:'low',mouseLook:false,volume:0}));
    window.framesSeen=0;
    const texture=GPUCanvasContext.prototype.getCurrentTexture;
    GPUCanvasContext.prototype.getCurrentTexture=function(...args) {
      if(this.canvas.id==='atc-webgpu') window.framesSeen++;
      return texture.apply(this,args);
    };
  });
  const find = selector => page.locator(selector);
  const click = selector => find(selector).click();
  const esc = () => page.keyboard.press('Escape');
  const capture = async name => {
    if (!CAPTURE_DIR) return;
    await page.waitForTimeout(250);
    await page.screenshot({path:join(CAPTURE_DIR,name+'.jpg'),quality:90});
  };
  await page.goto(base,{waitUntil:'domcontentloaded',timeout:85000});
  await find('.atc-account.signed').waitFor({timeout:80000});
  await find('#enter-overlay').waitFor({state:'hidden'});
  const api = await page.evaluate(async () => {
    const {openRenderer} = await import('/js/webgpu/renderer.js');
    const renderer = await openRenderer(e=>{throw Error(e.message);});
    const ctx = renderer.canvas.getContext('webgpu');
    if (ctx?.getConfiguration()?.device !== renderer.device || !(renderer.device instanceof GPUDevice) ||
        renderer.device.adapterInfo.isFallbackAdapter) throw Error('Inactive WebGPU');
    renderer.dispose();
    return 'webgpu';
  });
  assert.equal(api,'webgpu');
  const cities = async () => {
    await find('.atc-city-grid').waitFor();
    assert.deepEqual(await find('.atc-city-label').allTextContents(),['Pardubice','Praha','Brno','Zlín']);
    assert.equal(await find('.atc-cities input').count(),0);
    assert.deepEqual(joins,[]);
  };
  const lobby = async (user,locked) => {
    await session(user);
    await click('.atc-multi');
    await find(locked ? '.mp-locked small:text("Pouze Premium")' : '.mp-world.relaxed:enabled').waitFor();
    assert.equal(await find('.mp-world.relaxed').isDisabled(),locked);
    assert.ok(await find('.mp-world.realistic').isEnabled());
    assert.equal(await page.evaluate(async()=> (await import('/js/devaccess.js')).isDevMode()),false);
  };
  await lobby(free,true);
  await capture('free');
  await click('.mp-world.realistic');
  await cities();
  assert.match(await find('.mp-resume').textContent(),/Brno/);
  await capture('cities');
  await esc();
  await find('.mp-world.realistic').waitFor();
  await esc();
  await page.setViewportSize({width:390,height:844});
  await lobby(paid,false);
  await capture('premium');
  await click('.mp-world.relaxed');
  await cities();
  assert.equal(await find('.mp-resume').count(),0);
  await capture('cities-mobile');
  assert.ok(await find('.atc-cities .atc-pn-body').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.mouse.click(2,2);
  await find('.mp-world.relaxed').waitFor();
  await esc();
  await page.setViewportSize(desktop);
  await session(admin);
  await click('.atc-multi');
  await find('.mp-world.relaxed:enabled').waitFor();
  const toggle = enabled => page.evaluate(async enabled=>{
    const {account} = await import('/js/account.js');
    return (await import('/js/premium/access.js')).setAdminPremium(account().uid,enabled);
  },enabled);
  assert.ok(await toggle(false));
  assert.ok(await find('.mp-world.relaxed').isDisabled());
  assert.ok(await toggle(true));
  await click('.mp-world.relaxed');
  await cities();
  assert.ok(await toggle(false));
  await page.getByRole('button',{name:'Praha',exact:true}).click();
  await find('.mp-locked').waitFor();
  assert.deepEqual(joins,[]);
  await esc();
  await lobby(TEST_WORLD==='relaxed' ? paid : free, TEST_WORLD!=='relaxed');
  await click('.mp-world.'+TEST_WORLD);
  await cities();
  await page.getByRole('button',{name:'Praha',exact:true}).click();
  try {
    await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && window.framesSeen>3 &&
      __atc.game.mode==='play' && __atc.net?.online && !document.getElementById('enter-overlay'),null,{timeout:160000});
  } catch (e) {
    t.diagnostic(JSON.stringify({joins,state:await page.evaluate(()=>[window.__atc?.graphicsApi,window.__atc?.game?.mode,
      window.framesSeen,document.body.innerText.slice(0,250)])}));
    throw e;
  }
  const info = await page.evaluate(async()=>{
    const device=document.getElementById('atc-webgpu').getContext('webgpu').getConfiguration().device;
    await device.queue.onSubmittedWorkDone();
    const a=window.__atc, choice=a.career.live().choice;
    return {api:a.graphicsApi,vendor:device.adapterInfo.vendor,world:choice.world,start:choice.start,
      x:a.player.pos.x,z:a.player.pos.z,frames:window.framesSeen};
  });
  t.diagnostic(JSON.stringify(info));
  assert.equal(info.api,'webgpu');
  assert.ok(info.vendor);
  assert.deepEqual(joins,[TEST_WORLD]);
  assert.equal(info.world,TEST_WORLD);
  assert.equal(info.start,'praha');
  const p = placeById('praha');
  assert.ok(Math.hypot(info.x-p.x,info.z-p.z)<15);
  await capture('praha-'+TEST_WORLD);
  assert.deepEqual(errors,[]);
});
