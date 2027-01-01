// Disposable offline save. Verify the campaign hub against the actual game
// without writing to a player's profile. The optional connection scenario
// checks the phone after simulated station and garage checkpoints.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chapters } from '../js/welcome/story/chapters.js';
import { storyStart } from '../js/welcome/story/starts.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const n = Number(process.env.ATC_CHAPTER || '4');
const [, title] = chapters[n - 4];
const waypoint = {x: 750, z: 428};
const errors = [];
let server, browser, page;
try {
  server = await createServer({server:{host:'127.0.0.1',port:5537,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1180,height:690}});
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m=>{ if (/\[welcome\]|GPUValidationError/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*', route=>{
    const req = route.request(), path = req.url();
    if (path.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!path.startsWith(url) || path.includes('/local-assets/') || !['HEAD','GET'].includes(req.method()))
      return route.abort();
    return route.continue();
  });
  await page.addInitScript(n=>{
    localStorage.setItem('atc-settings',JSON.stringify({mouseLook:false,graphicsApi:'webgpu',v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:5782,played:70,savedAt:10,
      freeCharacter:{name:'Zkušební řidič',realistic:true}, pos:{x:25,z:-122,h:1},look:'1-m01-m01',
      welcome:{v:1,phase:'life',elapsed:70,kuba:{paid:true,outcome:'delivered'},
        next:{completed:true,won:true,offered:true,...(n > 4 ? {story:{through:n-1}} : {})}}}));
  },n);
  const button = name => page.getByRole('button',{name,exact:true});
  const phone = () => page.keyboard.press('p');
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  await button('Pokračovat, kde jsem skončil').click();
  await page.waitForFunction(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),null,{timeout:180000});
  assert.ok(await page.evaluate(()=>__atc.graphicsApi==='webgpu' &&
    !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device),'WebGPU required');
  console.log('WebGPU active, chapter',n);
  await page.evaluate(p=>__atc.worldMap.setWaypoint(p.x,p.z),waypoint);
  await phone();
  const notice = page.locator('.ph-notice');
  assert.ok((await notice.innerText()).includes(title));
  await notice.click();
  await button('Navigovat k Paláci · opakovat odvoz').waitFor();
  const action='Navigovat na začátek mise ';
  assert.equal(await button(action+(n+1)).count(),0);
  await button(action+n).click();
  const {x,z}=storyStart({state:{next:{}}},n);
  const start={x,z};
  const pin = ()=>page.evaluate(()=>__atc.worldMap.waypoint);
  assert.deepEqual(await pin(),start);
  assert.equal(await page.locator('.kb-objective').count(),0);
  console.log('Phone and route',title,start);
  await page.evaluate(()=>__atc.worldMap.setWaypoint(891,-225));
  await phone();
  await button('Kampaně').click();
  assert.equal(await button('Ukončit misi').count(),0);
  await button(action+n).click();
  assert.deepEqual(await pin(),start);
  assert.equal(await page.locator('.kb-objective').count(),0);
  const after = await page.evaluate(()=>[__atc.wallet.money(),__atc.career.kubaCampaign()]);
  assert.equal(after[0],5782);
  assert.equal(after[1].next.story?.through??3,n-1);
  assert.equal(after[1].next.won,true);
  assert.equal(after[1].kuba.paid,true);
  await phone();
  await button('Kampaně').click();
  await button(action+n).waitFor();
  if (process.env.ATC_CONNECTION) {
    await page.evaluate(()=>{
      const state=__atc.career.kubaCampaign();
      state.phase='station';
      state.next={transfer:'train'};
    });
    await button('Navigovat ke Kubovi na hlavák').waitFor();
    assert.equal(await button('Navigovat k pořadateli').count(),0);
    await button('Navigovat ke Kubovi na hlavák').click();
    const drop=storyStart({state:{next:{}}},2);
    assert.deepEqual(await pin(),{x:drop.x,z:drop.z});
    assert.equal(await page.locator('.kb-objective').count(),0);
    await page.evaluate(()=>{__atc.career.kubaCampaign().next.transfer='drive';});
    await phone();
    await button('Kampaně').click();
    await button('Navigovat k autům v Přelouči').click();
    assert.equal(await page.locator('.kb-objective').count(),0);
    const lot=await page.evaluate(async()=>{
      const {start}=await import('/js/welcome/story/m2/drive/site.js');
      return {x:start.x,z:start.z};
    });
    assert.deepEqual(await pin(),lot);
    await page.evaluate(()=>{__atc.career.kubaCampaign().next.transfer='done';});
    await phone();
    await button('Kampaně').click();
    await button('Navigovat k pořadateli').waitFor();
    await page.evaluate(()=>{
      const w=__atc.career.kubaCampaign();
      w.phase='life';
      Object.assign(w.next,{completed:true,won:true,interlude:true,story:{through:7}});
    });
    for (const [i,label] of ['7A','7B','garage'].entries()) {
      await page.locator('.ph-cover').filter({hasText:i===2?'Zpátky u Vaška':label}).waitFor();
      assert.equal(await button(action+8).count(),0);
      await button(i===2?'Navigovat k Vaškovi':'Navigovat k Vaškově garáži').click();
      const {x,z}=storyStart({state:{next:{}}},label);
      assert.deepEqual(await pin(),{x,z});
      assert.equal(await page.locator('.kb-objective').count(),0);
      await page.evaluate(i=>{
        const {next}=__atc.career.kubaCampaign();
        if (i===2) next.returned=true;
        else next.past=i+1;
      },i);
      await phone();
      await button('Kampaně').click();
    }
    await button(action+8).waitFor();
    assert.equal(await page.evaluate(()=>__atc.wallet.money()),5782);
    console.log('Train, Přelouč checkpoint, race, 7A, 7B, Vašek and 8 OK');
  }
  assert.deepEqual(errors,[]);
  console.log('Phone navigation, unchanged progress and race wallet OK');
} catch (error) {
  console.error(errors.slice(-4));
  if (page && !page.isClosed()) console.error(await page.evaluate(()=>({
    api:window.__atc?.graphicsApi, phone:document.querySelector('.atc-phone-back.atc-open')?.innerText,
    hint:document.querySelector('.kb-objective')?.textContent,
  })).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
