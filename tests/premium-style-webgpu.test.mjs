// Optional one-page WebGPU integration, run in a single atc-heavy slot.
// Uses the local HG mesh and the real career checkpoint in a fresh context.
import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';

test('WebGPU wardrobe, COCO, checkout-free expiry and retained outfits', {
  skip: !process.env.ATC_STYLE_WEBGPU,
}, async () => {
  assert.ok(process.env.ATC_HEAVY_SLOT);
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer } = await import('vite');
  const dir = process.env.CAPTURE_DIR;
  let browser, page, server, entitled = false;
  const errors = [];
  try {
    if (dir) await mkdir(dir,{recursive:true});
    server = await createServer({ server:{host:'127.0.0.1',port:5758,watch:null,hmr:false},logLevel:'error' });
    await server.listen();
    const base = server.resolvedUrls.local[0];
    browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
    page = await browser.newPage({serviceWorkers:'block',viewport:{width:1080,height:755}});
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>{errors.push(e.message); console.error(e.message);});
    page.on('console',m=>{ if (/WGSL|GPUValidation|WebGPU error/i.test(m.text())) errors.push(m.text().slice(0,350)); });
    await page.route('**/*',r=>{
      const url = r.request().url();
      if (url === base+'style-check') return r.fulfill({ contentType:'text/html', body:
        '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href=/css/style.css><link rel=stylesheet href=/css/coco.css><body></body>' });
      if (url === base+'account/premium/status') return r.fulfill({json:{
        uid:'style-test',mode:'test',active:entitled,serverTime:Date.now(),plan:'monthly',expiresAt:Date.now()+3600000,
      }});
      return url.startsWith(base) && r.request().method()==='GET' ? r.continue() : r.abort();
    });
    await page.goto(base+'style-check');
    const locate = s=>page.locator(s);
    const click = name=>page.getByRole('button',{name,exact:true}).click();
    const current = ()=>page.evaluate(()=>window.styleTest.c.closet());
    const setAccess = async active=>{
      entitled = active;
      const actual = await page.evaluate(async()=> (await window.styleTest.access.refreshPremium()).active);
      assert.equal(actual,active);
    };
    const active = async()=>{
      await page.waitForSelector('.fit-view canvas[data-api=webgpu]');
      const state = await locate('.fit-view canvas').evaluate(canvas=>{
        const context=canvas.getContext('webgpu'), device=context?.getConfiguration()?.device;
        return {api:canvas.dataset.api, valid:context instanceof GPUCanvasContext && device instanceof GPUDevice &&
          !!canvas.offsetWidth && !!canvas.offsetHeight, vendor:device?.adapterInfo?.vendor, body:canvas.dataset.body};
      });
      assert.equal(state.api,'webgpu');
      assert.ok(state.valid && state.body==='hg_owen');
      console.log('Active WebGPU',state);
    };
    async function shot(name) {
      if (!dir) return;
      await page.waitForTimeout(300);
      await page.screenshot({path:join(dir,name+'.jpg'),quality:88});
    }
    await page.evaluate(async()=>{
      await import('/js/premium/pricing/keys.js');
      const {loadHG,hgManifest}=await import('/js/characters/hg.js');
      const THREE=await import('/libs/three.module.js');
      const people=await import('/js/characters/avatars.js');
      const {setCatalog}=await import('/js/characters/cast.js');
      const base='/assets/people/';
      const entry=(await hgManifest(base)).avatars.find(e=>e.id==='hg_owen');
      const av=await loadHG(base,entry,await new THREE.TextureLoader().loadAsync(base+entry.atlas),false);
      setCatalog([entry]); people.setPeopleReady(true);
      const c=await import('/js/career.js');
      const access=await import('/js/premium/access.js');
      const {baseId}=await import('/js/identity.js');
      const {makeHuman}=await import('/js/characters/human.js');
      const {setLookFor,saveMyLook}=await import('/js/characters/appearance.js');
      const {openCloset}=await import('/js/characters/winter.js');
      const {install}=await import('/js/premium/style/install.js');
      const {bindWorld}=await import('/js/premium/offers/session.js');
      const {appointment}=await import('/js/palac/coco/menu.js');
      const {showCreator}=await import('/js/characters/creator.js');
      const player={baseUid:baseId(),pos:{x:10,z:20},heading:0,y:0,grounded:true,canReskin:()=>true,
        reskin() {
          this._cit?.dispose();
          this._cit=makeHuman(av,{uid:this.baseUid,worn:c.closet().worn},{near:true});
        }};
      const host={career:c,game:{mode:'play',car:null},input:{keys:new Set(),onKey(){},cancelCombat(){}},parked:[],parkedFleet:[],
        player,world:{city:{pois:[],paved:[]}},vehicles:{add(){},remove(){}},minimap:{},worldMap:{},
        signal:new AbortController().signal,isBusy:()=>false,profileKey:()=> 'isolated'};
      c.choose({mode:'single',freeroam:true,realistic:true,start:'brno'});
      c.startPoint();
      await c.spawn(player,{});
      c.attach(host);
      c.update(1/60);
      setLookFor(player.baseUid, saveMyLook('1-hg_owen-hg_owen'));
      player.reskin();
      install(host);
      bindWorld(host);
      await access.bindPremiumAccount('style-test',true);
      window.addEventListener('atc:look',()=>showCreator({modal:true}));
      window.styleTest={c,player,access,open:()=>openCloset(player,host.world,host.input,message=>{throw Error(message);}),
        coco(){
          const visit={player,barber:{name:'Adam'},phase:'choose',original:'',choice:'',
            preview(cut){this.choice=cut;player._cit.haircut(cut,true);},turn(){},start(){this.phase='cut';}};
          appointment(visit,()=>player._cit.haircut(''));
        }};
      window.styleTest.open();
    });
    await active();
    await click('Kolekce');
    await shot('collection');
    await click('Získat s Premium');
    await locate('dialog.atc-offer[open]').waitFor();
    await page.keyboard.press('Escape');
    await locate('dialog.atc-offer[open]').waitFor({state:'detached'});
    assert.equal((await current()).collections,undefined);
    await click('Outfity');
    for (const name of ['Na cestu','Do města']) {
      await locate('.style-name').fill(name);
      await click('Uložit aktuální outfit');
    }
    assert.equal((await current()).outfits.length,2);
    await page.getByRole('button',{name:'Další místo s Premium',exact:true}).waitFor();
    await setAccess(true);
    await click('Kolekce');
    await click('Přidat oba kusy do šatníku');
    await click('Obléct komplet');
    const worn = (await current()).worn;
    assert.ok(worn > 2047);
    assert.equal(await page.evaluate(()=>window.styleTest.player._cit.worn),worn);
    await click('Outfity');
    await locate('.style-name').fill('Z kolekce');
    await click('Uložit aktuální outfit');
    await setAccess(false);
    await locate('.fit-piece').filter({hasText:'Na cestu'}).click();
    await click('Obléct outfit');
    assert.equal((await current()).worn,0);
    await locate('.fit-piece').filter({hasText:'Z kolekce'}).click();
    await click('Obléct outfit');
    assert.equal((await current()).worn,worn);
    assert.equal(await locate('.fit-tabs').getByText('Smazat').count(),0);
    await page.setViewportSize({width:390,height:844});
    await active();
    await shot('archive');
    assert.ok(await locate('.atc-style .atc-pn-body').evaluate(b=>b.scrollWidth<=b.clientWidth));
    await click('Oblečení');
    await click('Trička');
    await locate('.fit-piece').filter({hasText:'Triko ·'}).click();
    await click('Sundat');
    await click('Obléct');
    assert.equal((await current()).worn,worn);
    await click('Upravit vzhled postavy');
    await locate('#atc-creator canvas[data-api=webgpu]').waitFor();
    await page.keyboard.press('Escape');
    await page.evaluate(()=>window.styleTest.coco());
    await locate('[data-cut=bob]').click();
    await shot('coco');
    assert.equal(await locate('.coco-confirm').innerText(),'Střih s Premium');
    await setAccess(true);
    await click('Přidat střih do COCO');
    await setAccess(false);
    await click('Nechat se ostříhat');
    assert.equal(await locate('.coco-visit').getAttribute('data-phase'),'cut');
    await page.keyboard.press('Escape');
    assert.equal((await current()).salon,2);
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem(window.styleTest.c.debug.store.key)).wardrobe.paid);
    assert.equal(saved.salon,2);
    assert.equal(saved.outfits.length,3);
    assert.equal(saved.worn,worn);
    await page.evaluate(async()=>{
      const { c,player }=window.styleTest;
      const {withCut,loadMyLook,setLookFor}=await import('/js/characters/appearance.js');
      const code=withCut(loadMyLook(),'bob');
      if (!await c.saveHaircut(code)) throw Error('Previously acquired cut was rejected.');
      setLookFor(player.baseUid,code);
      if (JSON.parse(localStorage.getItem(c.debug.store.key)).point!=='haircut') throw Error('Duplicate checkpoint');
    });
    await page.setViewportSize({width:1080,height:755});
    await page.evaluate(()=>window.styleTest.open());
    await active();
    await shot('bob');
    await page.mouse.move(220,280);
    await page.mouse.down();
    await page.mouse.move(20,30);
    await page.mouse.up();
    assert.equal(await locate('.atc-style').count(),1);
    await page.mouse.click(10,10);
    assert.equal(await locate('.atc-style').count(),0);
    for (const cut of ['quiff','bob']) {
      await page.evaluate(async cut=>{
        const { makeStage }=await import('/js/characters/creatorstage.js');
        const box=document.createElement('div'), canvas=document.createElement('canvas');
        box.className='fit-view';
        box.style.cssText='width:520px;height:610px;margin:auto';
        box.append(canvas);
        document.body.append(box);
        const stage=window.styleTest.closeup=makeStage(canvas);
        stage.setLook({body:'hg_owen',cut,worn:window.styleTest.c.closet().worn});
        stage.focus('face');
      },cut);
      await active();
      await shot(cut+'-portrait');
      await page.evaluate(()=>{window.styleTest.closeup.dispose();document.querySelector('.fit-view').remove();});
    }
    await page.evaluate(async()=>{
      const { c }=window.styleTest;
      const { commitLook }=await import('/js/characters/creator.js');
      const original='1-hg_owen-hg_owen';
      if (!commitLook(original) || c.debug.state.look !== original ||
        JSON.parse(localStorage.getItem(c.debug.store.key)).look!==original) throw Error('Missing editor checkpoint');
    });
    assert.deepEqual(errors,[]);
  } finally {
    await page?.close().catch(()=>{});
    await browser?.close().catch(()=>{});
    await server?.close();
  }
});
