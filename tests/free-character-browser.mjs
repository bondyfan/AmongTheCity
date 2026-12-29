// One temporary Chrome page. No remote calls, real account or saved game.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

const { CAPTURE_DIR:dir, ATC_HEAVY_SLOT, PLAYWRIGHT_MODULE, CASE:scenario='guest' } = process.env;
if (!dir || !ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const { chromium } = await import(PLAYWRIGHT_MODULE || 'playwright-core');
const touch = scenario === 'mobile';
const hg = ['hg','morph','frank'].includes(scenario);
const newGuest = scenario === 'guest' || hg;
const old = {v:3,money:77777,played:5200,savedAt:10,pos:{x:-95668,z:-6192,h:1},look:'1-f01-f01'};
const welcome = {...old,money:5432,played:1871,pos:{x:50,z:-132,h:.6},look:'1-m01-m01',
  welcome:{v:1,revision:'sample',phase:'life'}};
const user = {uid:'synthetic-local',character:{name:'Test',look:'1-m01-m01',version:1},
  saves:{'atc-save-free':{revision:'old-save',state:old}}};
const report = {scenario,checks:[],requests:[],errors:[],sockets:[]};
let server,browser,page,profile = scenario === 'profile' ? user : scenario === 'selection' ? {...user,saves:{}} : {};
let failPeople = scenario === 'failure';
let failHG = scenario === 'selection', randomBody;
const log = (label,value=true) => { report.checks.push({label,value}); console.log(label,JSON.stringify(value)); };
const button = name => page.getByRole('button',{name,exact:true});
const click = name => touch ? button(name).tap() : button(name).click();
const saves = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)
  .filter(([k])=>/atc-(save|bag|look|start)/.test(k))));
const shot = path => page.screenshot({path:join(dir,path+'.jpg'),quality:86});
async function savedProfile(label, played, money) {
  assert.equal(await button(label).getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.fp-fields, .fp-field, [data-field]').count(),0);
  assert.equal(await button('Použít vzhled z účtu').count(),0);
  assert.equal(await button('Použít původní vzhled').count(),0);
  const stats = await page.locator('.fp-stats dd').allTextContents();
  assert.equal(stats[0],played);
  assert.equal(stats[1].replace(/\s/g,''),money+'Kč');
  assert.equal(await button('Pokračovat, kde jsem skončil').count(),1);
}
async function active(selector) {
  const gpu = await page.evaluate(selector=>{
    const canvas = document.querySelector(selector);
    const context = canvas?.getContext('webgpu');
    const config = context?.getConfiguration();
    const device = config?.device;
    return {
      canvas:canvas?.id || canvas?.className, api:canvas?.dataset.api ?? window.__atc?.graphicsApi,
      context:context instanceof GPUCanvasContext,device:device instanceof GPUDevice,
      width:canvas?.width,height:canvas?.height,
      adapter:device?.adapterInfo?.description || device?.adapterInfo?.vendor,
      visible:!!canvas?.getClientRects().length,
    };
  },selector);
  assert.ok(gpu.api==='webgpu' && gpu.context && gpu.device && gpu.width && gpu.height && gpu.visible, JSON.stringify(gpu));
  log('WebGPU '+selector,gpu);
}
async function preview() {
  await page.waitForFunction(()=>document.querySelector('.fp-stage canvas[data-api=webgpu]') ||
    document.querySelector('.fp-stage .fp-status'),null,{timeout:65000});
  await active('.fp-stage canvas');
  await page.waitForTimeout(500);
}
async function open() {
  await click('Hrát zdarma');
  await preview();
  assert.equal(await page.locator('.atc-city, .atc-mode.free').count(),0);
  assert.ok(await page.evaluate(()=>!window.__atc && !document.querySelector('#game canvas')));
  const box = await page.locator('.fp-go').boundingBox();
  assert.ok(box && box.y+box.height<=page.viewportSize().height);
}
try {
  await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5496,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const base=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:touch ? {width:844,height:390} : {width:1280,height:760},
    isMobile:touch,hasTouch:touch,deviceScaleFactor:1,reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>{report.errors.push(e.message);console.log(e.stack?.slice(0,320));});
  page.on('console',m=>{ if (/webgpu|wgsl|\[welcome|GPUDevice/i.test(m.text())) console.log(m.text().slice(0,500)); });
  await page.routeWebSocket('**/*',ws=>{
    const u = new URL(ws.url());
    if (u.host===new URL(base).host && u.pathname==='/' && u.searchParams.has('token')) {
      ws.connectToServer(); // Vite's own local document transport
      return;
    }
    report.sockets.push(u.origin+u.pathname);
    ws.close();
  });
  await page.route('**/*',r=>{
    const url = r.request().url();
    const path = new URL(url).pathname;
    if (path==='/health') return r.fulfill({json:{ready:false},headers:{'Access-Control-Allow-Origin':'*'}});
    if (!url.startsWith(base)) return r.abort();
    if (path.startsWith('/account/')) {
      report.requests.push(path);
      return r.fulfill({json:path==='/account/profile' ? profile : {}});
    }
    if (['/data/regions/cz/manifest.json','/data/regions/cz/tiles/0_-1.atc'].includes(path)) report.requests.push(path);
    if (failPeople && path==='/assets/people/manifest.json') return r.fulfill({status:503,body:'offline'});
    if (failHG && path==='/assets/people/hg/manifest.json') return r.fulfill({status:503,body:'offline'});
    return r.continue();
  });
  await page.addInitScript(({scenario,old,welcome})=>{
    for(const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',season:'summer',weather:'clear',volume:0,v:2}));
    localStorage.setItem('atc-save',JSON.stringify(old));
    localStorage.setItem('atc-start','praha');
    if (!['guest','hg','morph','frank','failure'].includes(scenario)) {
      localStorage.setItem('atc-save-free',JSON.stringify({...old,money:3001}));
      localStorage.setItem('atc-bag-free','[]');
      localStorage.setItem('atc-save-free-welcome',JSON.stringify(welcome));
      if (scenario==='profile' || scenario==='selection') localStorage.setItem('synthetic-local:atc-save-free-welcome',JSON.stringify(welcome));
    }
  },{scenario,old,welcome});
  await page.goto(base,{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:90000});
  assert.equal(await button('Volná hra').count(),0);
  assert.equal(await button('Hrát zdarma').count(),1);
  assert.equal(await page.locator('.atc-menu-card button').count(),2);
  assert.equal(await button('Multiplayer').count(),1);
  const hasSave = !newGuest && scenario!=='failure';
  assert.equal(await page.locator('#atc-welcome-info').textContent(),
    hasSave ? '' : 'Vyber si postavu · Start v Pardubicích');
  const before = await saves();
  if (scenario==='profile') {
    await page.evaluate(async()=>{
      const {chooseCity} = await import('/js/freecities.js');
      window.testWorldChoice = chooseCity(null,null,null,'realistic','Uložená pozice');
    });
    assert.equal(await page.locator('.atc-city').count(),0);
    await click('Pokračovat, kde jsem skončil');
    const choice = await page.evaluate(()=>window.testWorldChoice);
    assert.deepEqual(choice,{id:null,resume:true,realistic:true});
    log('server destination dialog only, no connection',choice);
  }
  if (scenario==='failure') {
    await click('Hrát zdarma');
    await button('Zkusit znovu').waitFor();
    failPeople=false;
    await click('Zkusit znovu');
    await preview();
    await page.keyboard.press('Escape');
    assert.deepEqual(await saves(),before);
    log('model retry, escape');
    await open();
    profile=user;
    await page.evaluate(async()=>{ await (await import('/js/account.js')).restoreAccount(); });
    assert.equal(await page.locator('.fp').count(),0);
    assert.deepEqual(await saves(),before);
    log('account switch cancels draft');
  } else {
    await open();
    if (hg) {
      const frank = scenario==='frank';
      await click(frank ? 'Muž' : 'Žena');
      await click(frank ? 'Frank' : 'Gwen');
      await page.waitForFunction(frank=>{
        const c = document.querySelector('.fp-stage canvas');
        return c?.dataset.body===(frank ? 'hg_owen' : 'hg_gwen') && c.dataset.detail==='0' && c.dataset.surface==='true'
          && (!frank || (c.dataset.preset==='frank' && c.dataset.shaped==='true'));
      },frank);
      await active('.fp-stage canvas');
      await shot('hg-editor');
    } else if (scenario==='guest') {
      assert.equal(await button('Původní modely').count(),0);
      assert.equal(await button('Účes dál').count(),0);
      await click('Náhodná postava');
      randomBody = await page.locator('.atc-cr-faces [aria-pressed=true]').evaluate(b=>b.dataset.field.slice(4));
      assert.match(randomBody,/^hg_/);
      await page.waitForFunction(id=>document.querySelector('.fp-stage canvas').dataset.body===id,randomBody);
      await page.waitForFunction(()=>[...document.querySelectorAll('.atc-cr-opt')].every(b=>b.style.backgroundImage.includes('data:image/')));
      await active('.fp-stage canvas');
      await shot('guest-editor');
    } else if (scenario==='selection') {
      assert.equal(await page.locator('.fp .atc-pn-sub').textContent(),'Přihlášený hráč');
      await savedProfile('Moje postava','31 min',5432);
      await shot('saved-profile');
      await click('Nová postava');
      await button('Zkusit znovu').waitFor();
      assert.equal(await page.locator('.fp-fields,.fp-stage canvas').count(),0);
      assert.equal(await button('Začít v Pardubicích').count(),0);
      await click('Moje postava');
      await savedProfile('Moje postava','31 min',5432);
      await click('Nová postava');
      assert.deepEqual(await saves(),before);
      failHG = false;
      await click('Zkusit znovu');
      await page.waitForFunction(()=>document.querySelector('.fp-stage canvas')?.dataset.body?.startsWith('hg_'),null,{timeout:65000});
      await active('.fp-stage canvas');
      for (const name of ['Hotové postavy','Původní modely','Účes dál','Použít vzhled z účtu','Použít původní vzhled']) {
        assert.equal(await button(name).count(),0);
      }
      assert.equal(await page.locator('.fp-field').count(),1);
      await page.waitForFunction(()=>[...document.querySelectorAll('.atc-cr-opt')].every(b=>b.style.backgroundImage.includes('data:image/')));
      await shot('new-human');
      await click('Žena');
      await click('Gwen');
      await click('Další');
      await page.locator('[data-face="13"]').press('End');
      await page.waitForFunction(()=>document.querySelector('.fp-stage canvas').dataset.shaped==='true');
      await active('.fp-stage canvas');
      await shot('new-profile');
      await click('Zpět');
      await click('Moje postava');
      await savedProfile('Moje postava','31 min',5432);
      await click('Nová postava');
      assert.equal(await button('Žena').getAttribute('aria-pressed'),'true');
      assert.equal(await button('Gwen').getAttribute('aria-pressed'),'true');
      await click('Další');
      assert.equal(await page.locator('[data-face="13"]').inputValue(),'3');
      await click('Zpět');
      await click('Moje postava');
      await savedProfile('Moje postava','31 min',5432);
      log('missing HG retry, HG-only draft, old profile read-only and draft restored');
    } else if (scenario==='restart') {
      await click('Moje postava');
      await savedProfile('Moje postava','31 min',5432);
      await click('Začít znovu v Pardubicích');
      await active('.fp-stage canvas');
      await shot('restart-confirm');
    } else {
      await click('Původní postava');
      await savedProfile('Původní postava','1 h 26 min',scenario==='profile'?77777:3001);
      await page.waitForTimeout(550);
      await active('.fp-stage canvas');
      await shot(scenario+'-resume');
      await click('Začít znovu v Pardubicích');
      assert.equal(await button('Potvrdit nový začátek').count(),1);
      await click('Zpět');
      assert.deepEqual(await saves(),before);
      log('old look, cancel restart');
      if (touch) {
        await page.setViewportSize({width:390,height:844});
        await page.waitForTimeout(400);
        await active('.fp-stage canvas');
        await shot('mobile-portrait');
        const rect=await page.locator('.fp-go').boundingBox();
        assert.ok(rect && rect.y+rect.height<844);
        await page.setViewportSize({width:844,height:390});
      } else {
        const panel = await page.locator('.fp .atc-pn').boundingBox();
        await page.mouse.move(panel.x+50,panel.y+25);
        await page.mouse.down(); await page.mouse.move(3,3); await page.mouse.up();
        assert.equal(await page.locator('.fp').count(),1);
        await page.locator('.fp').evaluate(back=>{
          for (const [type,id] of [['pointerdown',1],['pointercancel',1],['pointerup',1],['click',1],
            ['pointerdown',2],['pointerup',3],['click',3]]) {
            back.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:3,clientY:3,pointerId:id}));
          }
        });
        assert.equal(await page.locator('.fp').count(),1);
        await page.mouse.click(3,3);
        assert.equal(await page.locator('.fp').count(),0);
        assert.deepEqual(await saves(),before);
        await open();
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.fp').count(),0);
        assert.deepEqual(await saves(),before);
        log('inside drag, pointer cancellation, mismatched pointers, outside click, escape');
        await open();
        await click('Původní postava');
      }
    }
    if (newGuest) {
      assert.equal(await button('Začít v Pardubicích').count(),0);
      await click('Další');
      await page.locator('[data-face="13"]').waitFor();
      assert.equal(await page.locator('[data-face]').count(),50);
      assert.equal(await page.locator('.atc-face select').count(),0);
      assert.equal(await button('Začít v Pardubicích').count(),0);
      if (scenario==='morph') {
        await page.locator('[data-face="13"]').press('End');
        await page.waitForFunction(()=>document.querySelector('.fp-stage canvas').dataset.shaped==='true');
        await active('.fp-stage canvas');
        await shot('face');
      }
      await click('Další');
      assert.equal(await page.locator('[data-body-field]').count(),4);
      if (scenario==='morph') {
        await page.locator('[data-body-field="0"]').press('End');
        await page.locator('[data-body-field="2"]').press('Home');
        await page.waitForFunction(()=>document.querySelector('.fp-stage canvas').dataset.proportioned==='true');
        await active('.fp-stage canvas');
        await shot('body');
      }
    }
    assert.deepEqual(await saves(),before);
    assert.deepEqual(report.sockets,[]);
    assert.ok(report.requests.every(path=>!path.startsWith('/account/') || path==='/account/profile'));
    log('no spawn, save, join or websocket before start',report.requests.slice());
    const station = '/data/regions/cz/tiles/0_-1.atc';
    const requests = report.requests.filter(f=>f===station).length;
    assert.ok(requests>0);
    const next = newGuest ? 'Začít v Pardubicích' :
      scenario==='restart' ? 'Potvrdit nový začátek' : 'Pokračovat, kde jsem skončil';
    if (touch) await click(next);
    else await button(next).evaluate(b => { b.click(); b.click(); });
    await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && document.querySelector('#atc-webgpu') &&
      __atc.game.mode==='play' && !document.getElementById('enter-overlay'),null,{timeout:180000});
    await active('#atc-webgpu');
    const state=await page.evaluate(async()=>{
      const {career,player,wallet}=__atc;
      const {lookCodeFor}=await import('/js/characters/appearance.js');
      const {baseId}=await import('/js/identity.js');
      return {x:player.pos.x,z:player.pos.z,welcome:!!career.welcome(),money:wallet.money(),
        look:lookCodeFor(baseId()),opening:career.freeOpening(),single:career.live().choice.mode};
    });
    log('world',state);
    assert.equal(state.single,'single');
    assert.deepEqual(report.sockets,[]);
    assert.equal(report.requests.filter(f=>f===station).length,requests);
    if (scenario==='restart') await page.waitForFunction(()=>
      JSON.parse(localStorage.getItem('atc-save-free-welcome')).welcome.revision!=='sample');
    const after = await saves();
    assert.equal(after['atc-save'],before['atc-save']);
    if (newGuest) {
      assert.ok(state.welcome);
      if (hg) {
        if (scenario==='frank') {
          assert.equal(state.look,'4-frank');
          // Observe the geometry actually requested by WebGPU after the
          // station flyover. Calling hgFace directly would bypass its LOD.
          await page.evaluate(async()=>{
            const person=__atc.player._cit;
            await person.faceWait;
            const mesh=person.parts.cluster, shape=mesh.hgFace;
            mesh.hgFace=(base,camera)=>{
              const draw=shape(base,camera);
              if (camera && draw.userData.shaped && draw!==base && mesh.geometry.userData.hgLevel===0) {
                window.frankDraw={preset:person.preset,material:!!mesh.material.userData.frank,
                  extraVertices:draw.attributes.position.count-base.attributes.position.count};
                mesh.hgFace=shape;
              }
              return draw;
            };
          });
          if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
          await page.waitForFunction(()=>window.frankDraw && !document.querySelector('.welcome-film'),null,{timeout:45000});
          await active('#atc-webgpu');
          const applied=await page.evaluate(()=>window.frankDraw);
          assert.equal(applied.preset,'frank');
          assert.ok(applied.material && applied.extraVertices>0);
          log('Frank geometry and material on player',applied);
        } else if (scenario==='morph') {
          assert.match(state.look,/^5-gwen-/);
          const look=await page.evaluate(async code=>(await import('/js/characters/appearance.js')).decodeLook(code),state.look);
          assert.equal(look.face[13],3);
          assert.deepEqual(look.proportions,[3,0,-3,0]);
          await page.evaluate(()=>{
            const person=__atc.player._cit, mesh=person.parts.cluster, shape=mesh.hgFace;
            mesh.hgFace=(base,camera)=>{
              const draw=shape(base,camera);
              if (camera && draw.userData.proportioned && draw!==base && mesh.geometry.userData.hgLevel===0) {
                const p=base.attributes.position.array, dst=draw.attributes.position.array;
                let torso=0, head=0;
                for (let j=0;j<p.length;j+=3) {
                  const delta=Math.abs(dst[j]-p[j]);
                  if (p[j+1]>person.avatar.rig.dims.shoulderY+.10) head=Math.max(head,delta);
                  else torso=Math.max(torso,delta);
                }
                window.playerDraw={head,torso};
                mesh.hgFace=shape;
              }
              return draw;
            };
          });
          if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
          await page.waitForFunction(()=>window.playerDraw && !document.querySelector('.welcome-film'),null,{timeout:45000});
          await active('#atc-webgpu');
          const result=await page.evaluate(()=>window.playerDraw);
          log('HG body and face applied to WebGPU player mesh',result);
          assert.ok(result.head>.003 && result.torso>.012);
        } else assert.equal(state.look,'1-hg_gwen-hg_gwen');
        assert.equal(await page.evaluate(()=>__atc.player._cit?.avatar?.id),scenario==='frank'?'hg_owen':'hg_gwen');
        log('HG selection matches spawned model',state.look);
      } else {
        assert.equal(state.look,'1-'+randomBody+'-'+randomBody);
        assert.equal(await page.evaluate(()=>__atc.player._cit?.avatar?.id),randomBody);
        log('random HG matches the spawned model',randomBody);
      }
      assert.ok(Math.hypot(state.x-25,state.z+122)<4);
      assert.equal(after['atc-save-free'],undefined);
    } else if (scenario==='selection') {
      assert.equal(state.look,welcome.look);
      assert.equal(state.money,welcome.money);
      assert.ok(Math.hypot(state.x-welcome.pos.x,state.z-welcome.pos.z)<4);
      assert.equal(after['atc-save-free'],before['atc-save-free']);
    } else if (scenario==='restart') {
      assert.equal(state.welcome,true);
      assert.equal(state.money,2500);
      assert.equal(state.look,welcome.look);
      assert.ok(Math.hypot(state.x-25,state.z+122)<4);
      assert.equal(after['atc-save-free'],before['atc-save-free']);
      assert.equal(after['atc-bag-free'],before['atc-bag-free']);
      assert.equal(JSON.parse(after['atc-save-free-welcome']).look,state.look);
      log('new station checkpoint, old free slot and bag intact');
    } else {
      assert.equal(state.welcome,false);
      assert.ok(Math.hypot(state.x-old.pos.x,state.z-old.pos.z)<4);
      assert.equal(state.money,scenario==='profile'?old.money:3001);
      assert.equal(state.look,old.look);
      for(const key of Object.keys(before)) assert.equal(after[key],before[key]);
    }
    await shot(scenario+'-world');
    log('station request reused or no second fetch, unrelated saves unchanged');
  }
  assert.deepEqual(report.errors,[]);
  report.passed=true;
} catch(e) {
  report.failure=e.message;
  if (page && !page.isClosed()) console.log(await page.locator('.fp, #enter-label').allTextContents().catch(()=>[]));
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  await writeFile(join(dir,scenario+'.json'),JSON.stringify(report,null,2));
}
