// One disposable offline WebGPU page. Exercise both real chapter starts,
// the gear menu exit and the end callbacks without playing the full routes.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors = [];
const original = JSON.stringify({v:3,money:70265,savedAt:2,prologue:'done',look:'1-hg_lukas-hg_lukas'});
let server, browser, page;
try {
  server = await createServer({server:{host:'127.0.0.1',port:5674,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1100,height:670}});
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  page.on('console', m => { if (/GPUValidationError|\[welcome\]/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route => {
    const req = route.request(), path = req.url();
    if (path.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!path.startsWith(url) || path.includes('/local-assets/') || !['HEAD','GET'].includes(req.method()))
      return route.abort();
    return route.continue();
  });
  await page.addInitScript(raw => {
    // Sample the clock at the actual reveal. A delayed Playwright round
    // trip or a busy first frame can already cost many in-game minutes.
    document.addEventListener('DOMContentLoaded', () => {
      const cover = document.getElementById('enter-overlay');
      const observer = new MutationObserver(() => {
        if (!cover.classList.contains('fade')) return;
        observer.disconnect();
        if (window.__atc?.graphicsApi === 'webgpu' &&
            document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device)
          window.atReveal = { time:__atc.tod, at:performance.now() };
      });
      observer.observe(cover,{attributes:true,attributeFilter:['class']});
    });
    if (localStorage.getItem('atc-save-free')) return;
    localStorage.setItem('atc-settings',JSON.stringify({mouseLook:false,graphicsApi:'webgpu',v:2}));
    localStorage.setItem('atc-save',raw);
    localStorage.setItem('atc-look','1-hg_lukas-hg_lukas');
    localStorage.setItem('atc-bag','{"water":99}');
    localStorage.setItem('atc-save-free',JSON.stringify({
      v:3,money:5976,played:90,savedAt:10,tod:.66,look:'1-hg_tara-hg_tara',
      freeCharacter:{name:'Tára',realistic:true},pos:{x:884.7,z:114.1,h:3.14},
      car:{kind:'octavia',x:856.7,z:109.8,h:1.04,damage:.27,fuel:8.12,color:0xe60e41},
      welcome:{v:1,phase:'life',elapsed:90,kuba:{paid:true,outcome:'delivered'},
        next:{completed:true,won:true,interlude:true,story:{through:7},past:0}},
    }));
  },original);
  const button = name => page.getByRole('button',{name,exact:true});
  const reload = async action => {
    await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded',timeout:45000}), action()]);
  };
  let checkpointTime;
  const ready = async part => {
    await page.waitForFunction(()=>window.__atc?.graphicsApi === 'webgpu' &&
      !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device,
      null,{timeout:160000});
    await page.waitForFunction(()=>__atc.game.mode === 'play' && !document.getElementById('enter-overlay') &&
      __atc.career.welcomeReady(),null,{timeout:90000});
    const state = await page.evaluate(async () => {
      const {lookCodeFor} = await import('/js/characters/appearance.js');
      const {career:c,player:p} = __atc;
      return {
        part:c.memoryPart() ?? 0, story:c.activeStory(), heist:__atc.heist?.stage, journey:!!__atc.journey,
        reveal:window.atReveal?.time, elapsed:(performance.now()-window.atReveal?.at)/1000,
        wallet:__atc.wallet.money(), time:__atc.tod, savedTime:JSON.parse(localStorage.getItem('atc-save-free')).tod,
        past:c.kubaCampaign()?.next.past,
        won:c.kubaCampaign()?.next.won, car:c.ownedVehicle()?.x, look:lookCodeFor(p.baseUid),
        x:p.pos.x, z:p.pos.z, profile:c.phoneProfile().name, ticket:!!history.state?.kubaMemory,
        session:!!sessionStorage.getItem('atc-kuba-memory'), original:localStorage.getItem('atc-save'),
        bag:localStorage.getItem('atc-bag'), savedLook:localStorage.getItem('atc-look'),
      };
    });
    console.log('WebGPU',state.part,state.story,state.heist,state.look,state.wallet,state.x,state.z,
      'saved',state.savedTime,'reveal',state.reveal,'after',state.elapsed,'s',state.time);
    assert.equal(state.part,part);
    assert.equal(state.ticket,!!part);
    assert.equal(state.session,!!part);
    assert.equal(state.original,original);
    assert.equal(state.bag,'{"water":99}');
    assert.equal(state.savedLook,'1-hg_lukas-hg_lukas');
    if (part) {
      checkpointTime = state.savedTime;
      assert.equal(state.look,'1-hg_radim-hg_radim');
      assert.equal(state.car,undefined);
      assert.equal(state.past,undefined);
      assert.equal(state.journey,part===1);
      if (part===1) assert.equal(state.story,'bridge');
      else assert.equal(state.heist,'wake');
    } else {
      assert.equal(state.wallet,5976);
      assert.equal(state.won,true);
      assert.equal(state.profile,'Tára');
      assert.equal(state.look,'1-hg_tara-hg_tara');
      assert.ok(Math.abs(state.car-856.7)<1);
      assert.ok(Math.hypot(state.x-884.7,state.z-114.1)<1);
      if (checkpointTime !== undefined) {
        assert.equal(state.savedTime,checkpointTime);
        assert.ok(Math.abs(state.reveal-checkpointTime)<.001);
        assert.ok(Math.abs(state.time-(checkpointTime + state.elapsed / 1440) % 1)<.001);
      }
      assert.equal(state.story,null);
      assert.equal(state.heist,undefined);
    }
    return state;
  };
  async function phone() {
    await page.keyboard.press('p');
    await button('Kampaně').click();
  }
  async function play(part) {
    await phone();
    if (part===1) await button('Přeskočit dohranou část 7A').waitFor();
    await button('Navigovat k Vaškově garáži').click();
    await button('Začít').waitFor();
    assert.equal(await page.evaluate(()=>!!history.state?.kubaMemory),false);
    await reload(()=>button('Začít').click());
    await ready(part);
  }
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  await button('Pokračovat, kde jsem skončil').click();
  assert.equal((await ready(0)).past,0);
  await play(1);
  await page.locator('#atc-gear').click();
  await page.locator('#atc-set button[data-tab=story]').click();
  await button('Ukončit vzpomínku').click();
  await reload(()=>button('Opravdu ukončit? Klikni znovu').click());
  assert.equal((await ready(0)).past,0);
  await play(1);
  await page.waitForFunction(()=>__atc.journey?.film?.skippable,null,{timeout:60000});
  await page.keyboard.press('t');
  await page.waitForFunction(()=>__atc.career.activeStory()==='station');
  await reload(()=>page.evaluate(()=>__atc.career.checkpointStory('done')));
  assert.equal((await ready(0)).past,1);
  await play(2);
  await page.waitForFunction(()=>document.querySelector('.journey-heading')?.textContent.includes('Vaškova kombíku'));
  await reload(()=>page.evaluate(()=>__atc.career.completeHeist()));
  assert.equal((await ready(0)).past,2);
  await phone();
  await button('Navigovat k Vaškovi').waitFor();
  assert.deepEqual(errors,[]);
  console.log('7A cancellation, separate 7A/7B starts and returns, profile, wallet and garage offer OK');
} catch (error) {
  console.error(errors.slice(-5));
  if (page && !page.isClosed()) console.error(await page.evaluate(()=>({
    api:window.__atc?.graphicsApi,
    text:document.body.innerText.slice(0,440),
  })).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
