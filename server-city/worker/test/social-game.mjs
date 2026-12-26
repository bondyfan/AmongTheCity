// One WebGPU page and a socket peer, both signed by the local fixture only.
// Run separately via atc-heavy, with PLAYWRIGHT_MODULE pointing at playwright-core.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { freePort, sleep } from './helpers.js';
import { fixture, until } from './social-fixture.mjs';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

test('WebGPU account, friendship and live start against a local socket', async t => {
  const w = await fixture(t);
  const a = await w.login('driver'), b = await w.login('opponent');
  const peer = w.socket(await w.pass(b));
  const { state } = await peer.wait(m => m.type === 'state');
  const server = await createServer({server:{host:'127.0.0.1',port:await freePort(),strictPort:true,hmr:false,watch:null},
    logLevel:'error',plugins:[{name:'social-local-only',transform(source,id) {
      if (id.endsWith('/server-config.js')) return 'export const SERVER_URL='+JSON.stringify(w.base);
      if (id.endsWith('/js/race/client.js')) return source.replace('https://among-the-city-races.digifycz.workers.dev',w.base);
    }}]});
  let browser;
  try {
    await server.listen();
    const url = server.resolvedUrls.local[0];
    browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
    const page = await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:800}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.name));
    page.on('console', m => {
      if (m.text().startsWith('WebGPU:')) console.warn(m.text().slice(0,200));
    });
    await page.route('**/*',async route=>{
      const req=route.request(), u=new URL(req.url());
      if (u.origin===w.base) return route.continue();
      if (!req.url().startsWith(url) || /\.(mp3|m4a|ogg|flac)$/i.test(u.pathname)) return route.abort();
      if (!u.pathname.startsWith('/account/')) return route.continue();
      const response=await w.post(u.pathname.split('/').pop(),a.session,req.postDataJSON());
      return route.fulfill({status:response.status,json:await response.json()});
    });
    await page.addInitScript(()=>{
      for (const key of ['atc-settings','atc-settings-mobile'])
        localStorage.setItem(key,JSON.stringify({graphicsApi:'webgpu',preset:'low',mouseLook:false,volume:0,v:2}));
    });
    await page.goto(url+'?devmode&people=off',{waitUntil:'domcontentloaded',timeout:85000});
    if (process.env.MENU_PROOF) {
      const { checkMenuFilm } = await import('../../../tests/menu-film-browser.mjs');
      await checkMenuFilm(page, process.env.MENU_PROOF);
    }
    await page.locator('.atc-account.signed').click({timeout:60000});
    assert.ok(await page.locator('.atc-menu-film').evaluate(v=>v.paused));
    await page.locator('.mp-friends').click();
    const panel = page.locator('.atc-friends');
    await panel.getByText('Změnit',{exact:true}).click();
    const handle = panel.getByLabel('Nové uživatelské jméno');
    await handle.fill(state.username);
    await handle.press('Enter');
    await panel.getByText(/už někdo používá/).waitFor();
    await handle.fill('Řidič_1');
    await handle.press('Enter');
    await panel.getByText('@Řidič_1',{exact:true}).waitFor();
    if (process.env.MENU_PROOF)
      await page.screenshot({path:process.env.MENU_PROOF+'/friends.jpg',quality:85});
    const field = panel.getByLabel('Uživatelské jméno nebo e-mail');
    await field.fill('opponent@gmail.com');
    await field.press('Enter');
    const incoming = () => peer.msgs.findLast(m=>m.state)?.state.incoming;
    await until(()=>incoming()[0]?.username==='Řidič_1','private email request');
    await panel.getByText('Zrušit žádost',{exact:true}).click();
    await until(()=>!incoming().length,'private withdrawal');
    await field.fill(state.username);
    await page.getByText('Přidat přítele',{exact:true}).click();
    await until(()=>incoming()[0]?.uid===a.uid,'pending request');
    peer.send({n:1,action:'accept',data:{uid:a.uid}});
    await until(()=>peer.msgs.some(m=>m.state?.friends[0]?.online),'friend online');
    await page.keyboard.press('Escape');
    await page.locator('.atc-lobby.atc-open .atc-pn-close').click();
    await page.locator('.db-entry').click();
    await page.getByText('Závodit naživo',{exact:true}).click();
    await page.locator('.db-friend button:enabled').click();
    await until(()=>peer.msgs.some(m=>m.state?.invite),'invite');
    const {id}=peer.msgs.find(m=>m.state?.invite).state.invite;
    peer.send({n:2,action:'acceptInvite',data:{id}});
    await until(()=>peer.msgs.some(m=>m.state?.match?.id===id),'match');
    peer.send({n:3,action:'ready',data:{id,leadMs:3500}});
    console.log('Friendship and invitation accepted via UI and test peer');
    await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' &&
      document.querySelector('#atc-webgpu')?.isConnected,null,{timeout:85000});
    assert.equal(await page.evaluate(()=>window.__atc.graphicsApi),'webgpu');
    console.log('WebGPU active');
    const heights=await page.evaluate(async()=>{
      const channel=await import('/js/social/channel.js');
      window.peerSamples=0;
      channel.onDuel(e=>{ if (e.type==='pose') window.peerSamples++; });
      return Array.from({length:41},(_,i)=>Math.round(
        window.__atc.world.surfaceY(7.5+i*1.8,-125.5+i*.03).y*10));
    });
    await until(()=>peer.msgs.some(m=>m.type==='go'),'shared go',90000);
    const {goAt}=peer.msgs.find(m=>m.type==='go');
    await sleep(Math.max(0,goAt-Date.now()));
    assert.equal(await page.evaluate(()=>window.__atc.graphicsApi),'webgpu');
    await page.keyboard.down('w');
    while (Date.now()-goAt<4000) {
      const ms=Date.now()-goAt;
      peer.send({action:'pose',id,sample:[ms,75+Math.round(.18*ms),-1255+Math.round(.003*ms),
        heights[Math.round(ms/100)],-1587]});
      await sleep(110);
    }
    await page.keyboard.up('w');
    const sent=peer.msgs.filter(m=>m.type==='pose' && m.id===id);
    assert.equal(await page.evaluate(()=>window.__atc.graphicsApi),'webgpu');
    const stats=await page.evaluate(()=>({fps:window.__atc.fps,received:window.peerSamples,
      visible:window.__atc.scene.getObjectByName('dubina-live')?.visible}));
    if (process.env.SOCIAL_SHOT) await page.screenshot({path:process.env.SOCIAL_SHOT,quality:84});
    console.log('Browser:',stats,'socket received:',sent.length,'page errors:',errors);
    assert.ok(sent.length>=2 && stats.received>=2);
    assert.ok(sent.some(m=>m.sample[1]>75));
    assert.equal(stats.visible,true);
    assert.deepEqual(errors,[]);
  } finally {
    try { await browser?.close(); } finally { await server.close(); }
  }
});
