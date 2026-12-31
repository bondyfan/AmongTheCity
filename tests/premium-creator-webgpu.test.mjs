// Operates on one temporary, offline page. Opt in only through atc-heavy.
// Set PLAYWRIGHT_MODULE to the path of playwright-core when installed elsewhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FREE_PRESETS } from '../js/premium/creator/model.js';
import { decodeLook } from '../js/characters/appearance.js';
import { setCatalog } from '../js/characters/cast.js';
import { authorizeCharacterLook } from '../js/premium/creator/authorize.js';

const { ATC_HEAVY_SLOT, ATC_CREATOR_WEBGPU, PLAYWRIGHT_MODULE, CAPTURE_DIR } = process.env;
test('WebGPU creator from free play, account and multiplayer', {skip:ATC_CREATOR_WEBGPU!=='1'}, async t => {
  assert.ok(ATC_HEAVY_SLOT,'Run via atc-heavy');
  const { createServer } = await import('vite');
  const { chromium } = await import(PLAYWRIGHT_MODULE || 'playwright-core');
  const server = await createServer({server:{host:'127.0.0.1',port:5597,watch:null,hmr:false},logLevel:'error'});
  let browser, page;
  t.after(async()=>{
    try { await page?.close(); } finally {
      try { await browser?.close(); } finally { await server.close(); }
    }
  });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const uid='p'+'1'.repeat(32);
  const profile={uid,character:null,positions:{},saves:{},premiumBilling:'test'};
  const errors=[], writes=[];
  let paid=false;
  const manifest=new URL('../public/assets/people/hg/manifest.json',import.meta.url);
  setCatalog(JSON.parse(await readFile(manifest,'utf8')).avatars);
  const status=()=>({uid,active:paid,mode:'test',serverTime:Date.now(),expiresAt:Date.now()+60000,plan:'monthly'});
  const env={PREMIUM_ACCOUNTS:{getByName:()=>({status})}};
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:760},hasTouch:true});
  page.setDefaultTimeout(45000);
  page.on('pageerror',error=>{errors.push(error.message);console.error(error.stack?.slice(0,600));});
  page.on('console',message=>{
    if (/GPUValidation|WebGPU error|WGSL/i.test(message.text())) errors.push(message.text().slice(0,300));
  });
  page.on('response',response=>{
    if (response.status()>=400 && response.request().method()==='GET') console.log(response.status(),response.url());
  });
  await page.routeWebSocket('**/*',ws=>{
    if (new URL(ws.url()).host===new URL(base).host) ws.connectToServer();
    else ws.close();
  });
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url()), path=url.pathname;
    if (path==='/health') return r.fulfill({json:{worlds:[],clientId:'fixture'}});
    if (url.origin!==new URL(base).origin) return r.abort();
    if (path==='/creator-check') return r.fulfill({contentType:'text/html',body:
      '<!doctype html><html lang="cs"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#0a0c1a"></body></html>'});
    // Keep the entire real HG bank and its morph assets. The old GLBs and
    // combat clips are unrelated to this isolated picker test.
    if (path==='/assets/people/manifest.json') return r.fulfill({json:{avatars:[]}});
    if (r.request().method()==='GET') return r.continue();
    if (path==='/account/premium/status') return r.fulfill({json:status()});
    if (path==='/account/profile') {
      if (r.request().postDataJSON().social) return r.fulfill({status:503,json:{}});
      return r.fulfill({json:profile});
    }
    if (path==='/account/save') {
      const row=r.request().postDataJSON();
      if (row.uid!==uid || (profile.saves[row.slot]?.revision ?? null)!==row.base)
        return r.fulfill({status:409,json:{}});
      profile.saves[row.slot]={revision:row.revision,state:row.state};
      return r.fulfill({json:{revision:row.revision}});
    }
    if (path==='/account/character') {
      const row=r.request().postDataJSON();
      if (row.remove===true && row.uid===uid && row.version===profile.character?.version) {
        profile.character=null;
        return r.fulfill({json:{character:null,positions:{}}});
      }
      if (row.name==='Obsazeno') return r.fulfill({status:409,json:{error:'name_taken'}});
      if (!await authorizeCharacterLook(env,profile,row)) {
        errors.push('Rejected character update');
        return r.fulfill({status:403,json:{}});
      }
      writes.push(row);
      profile.character={name:row.name,look:row.look,version:(profile.character?.version||0)+1};
      return r.fulfill({json:{character:profile.character}});
    }
    return r.abort();
  });
  const button = name=>page.getByRole('button',{name,exact:true});
  const click = name=>button(name).click();
  const canvas = '.atc-cr-stage canvas, .fp-stage canvas';
  const code = ()=>page.evaluate(()=>document.getElementById('atc-creator').__creator.code());
  const view = (width,height)=>page.setViewportSize({width,height});
  async function active(){
    await page.waitForFunction(sel=>document.querySelector(sel)?.dataset.api==='webgpu' ||
      document.querySelector('.atc-cr-error'),canvas,{timeout:125000}).catch(async error=>{
      console.error(await page.evaluate(()=>document.body.innerText.slice(0,240)),errors);
      throw error;
    });
    const gpu=await page.evaluate(sel=>{
      const c=document.querySelector(sel), context=c?.getContext('webgpu'), device=context?.getConfiguration()?.device;
      return {api:c?.dataset.api,active:context instanceof GPUCanvasContext && device instanceof GPUDevice &&
        !!c.getClientRects().length, vendor:device?.adapterInfo?.vendor};
    },canvas);
    assert.ok(gpu.api==='webgpu' && gpu.active,JSON.stringify(gpu));
    t.diagnostic('Active '+gpu.api+' '+gpu.vendor);
  }
  async function layout(name){
    await active();
    const bad=await page.locator('.atc-cr-foot, .atc-cr-list, .fp-actions, .fp-scroll').evaluateAll(nodes=>
      nodes.filter(n=>n.scrollWidth>n.clientWidth+1 || n.getBoundingClientRect().bottom>innerHeight+1 ||
        n.clientHeight<48).map(n=>[n.className,n.clientWidth,n.scrollWidth,n.clientHeight]));
    assert.deepEqual(bad,[],name+' '+JSON.stringify(bad));
    if (CAPTURE_DIR) {
      await page.waitForFunction(()=>{
        const modal=document.getElementById('atc-creator');
        return !modal || getComputedStyle(modal).opacity==='1';
      });
      await mkdir(CAPTURE_DIR,{recursive:true});
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
      await page.screenshot({path:join(CAPTURE_DIR,name+'.jpg'),quality:86});
    }
  }
  async function framing(mode){
    await page.waitForFunction(([selector,expected])=>document.querySelector(selector)?.dataset.framing===expected,[canvas,mode]);
    assert.equal(await page.locator('.atc-cr-view:visible,.fp-view:visible').count(),mode==='body'?0:1);
  }
  async function steps(woman=false){
    await framing('body');
    await click('Další');
    await framing('face');
    const eye=page.locator('[data-face="13"]');
    await eye.waitFor();
    assert.equal(await page.locator('[data-face]').count(),50);
    if (woman) {
      const age=page.locator('[data-age]');
      await age.press('Home');
      await page.locator('canvas[data-shaped="true"]').waitFor();
      await layout('age-min');
      await click('Další');
      assert.equal(await page.locator('[data-body-field]').count(),2);
      await click('Zpět');
      await age.press('End');
      await layout('age-max');
    }
    await eye.press('End');
    await page.locator('canvas[data-shaped="true"]').waitFor();
    await click('Další');
    const shoulders=page.locator('[data-body-field="0"]');
    await shoulders.waitFor();
    assert.equal(await button('Náhodné proporce').count(),0);
    assert.equal(await page.locator('[data-body-field]').count(),woman?4:2);
    if (woman) {
      await page.locator('[data-body-field="2"]').press('ArrowRight');
      await page.locator('[data-body-field="3"]').press('ArrowLeft');
      assert.equal(decodeLook(await code()).size.bust,-1);
      assert.equal(decodeLook(await code()).size.seat,1);
    }
    await shoulders.press('Home');
    assert.equal(decodeLook(await code()).size.cm,140);
    await page.locator('canvas[data-proportioned="true"]').waitFor();
  }
  async function refresh(active){
    paid=active;
    const result=await page.evaluate(async()=> (await (await import('/js/premium/access.js')).refreshPremium()).active);
    assert.equal(result,active);
  }
  await page.goto(base+'creator-check',{waitUntil:'domcontentloaded',timeout:90000});
  await page.evaluate(async()=>{
    await import('/js/premium/pricing/keys.js');
    const bank=await import('/js/characters/peopleload.js');
    if (!await bank.loadPeople('/assets/people/')) throw Error('HG bank could not load');
    const {showCreator}=await import('/js/characters/creator.js');
    window.settings=showCreator({modal:true});
  });
  await active();
  assert.equal(await button('Muž').getAttribute('aria-pressed'),'true');
  const portraits=()=>page.locator('.atc-cr-opt').evaluateAll(bs=>bs.map(b=>b.dataset.field.slice(4)));
  const loaded=()=>page.waitForFunction(()=>[...document.querySelectorAll('.atc-cr-opt')].every(b=>b.style.backgroundImage));
  const ids=await portraits();
  assert.deepEqual(ids.slice(0,8),FREE_PRESETS);
  assert.equal(await page.locator('.atc-cr-locked').count(),2);
  await loaded();
  await click('Muž 4');
  await framing('body');
  await layout('men');
  await click('Další');
  await framing('face');
  await layout('men-face');
  await click('Zpět');
  await framing('body');
  assert.equal(await button('Muž 4').getAttribute('aria-pressed'),'true');
  await page.locator('canvas[data-outfit=denim-jeans]').waitFor();
  const chosen=await code();
  await click('Žena');
  await page.getByText('Pro výběr ženy potřebuješ Premium.').waitFor();
  await button('Odemknout s Premium').waitFor();
  assert.equal(await page.locator('.atc-cr-locked').count(),10);
  assert.equal((await portraits())[0],'hg_kamila');
  await loaded();
  await layout('locked-women');
  await page.locator('.atc-cr-locked').first().click();
  await page.locator('dialog.atc-premium[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog.atc-premium').waitFor({state:'detached'});
  assert.equal(await code(),chosen);
  await click('Muž');
  assert.deepEqual(await portraits(),ids);
  assert.equal(await page.getByRole('button',{name:/náhodn/i}).count(),0);
  const before=await code();
  await page.evaluate(()=>{
    const side=document.querySelector('.atc-cr-side');
    for (const [type,id] of [['pointerdown',1],['pointercancel',1],['pointerup',1],['click',1],
      ['pointerdown',2],['pointerup',3],['click',3]]) {
      side.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:innerWidth-3,clientY:3,pointerId:id}));
    }
  });
  await page.mouse.move(900,370);
  await page.mouse.down();
  await page.mouse.move(1277,3);
  await page.mouse.up();
  assert.equal(await code(),before);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>localStorage.getItem('atc-look')),null);
  for (const css of ['style','loading','free-character']) await page.addStyleTag({url:base+'css/'+css+'.css'});
  await page.evaluate(async()=>{
    await (await import('/js/premium/access.js')).bindPremiumAccount(null);
    const template=new DOMParser().parseFromString(await (await fetch('/')).text(),'text/html');
    document.body.append(template.getElementById('enter-overlay'),Object.assign(document.createElement('div'),{id:'atc-menu'}));
    const {chooseFreeCharacter}=await import('/js/free-character.js');
    window.choice=chooseFreeCharacter();
    const map=document.querySelector('.fp-loading .menu-splash');
    if (!map?.querySelector('.load-map[src="/assets/menu/cesko.svg"]') || !map.querySelector('.load-glint') ||
      map.querySelector('.load-scene') || !map.querySelector('.menu-status').textContent.includes('Načítám postavy'))
      throw Error('Missing animated Czech loading map');
  });
  await active();
  await click('Nová postava');
  await page.locator('.fp-name input').fill('Frank');
  await click('Vybrat vzhled');
  const intro=await page.locator('.atc-cr-access').innerText();
  assert.match(intro,/8 mužů zdarma/);
  assert.equal(await page.getByRole('button',{name:/náhodn/i}).count(),0);
  assert.doesNotMatch(intro,/připravujeme/iu);
  await view(390,844);
  await button('Muž 1').tap();
  await loaded();
  await framing('body');
  await layout('free-mobile');
  const sexHeights=await page.locator('.fp-field [data-field^=sex]').evaluateAll(nodes=>nodes.map(b=>b.offsetHeight));
  assert.deepEqual(sexHeights,[40,40]);
  assert.equal(await button('Žena').innerText(),'Žena');
  await click('Žena');
  await loaded();
  await layout('free-mobile-locked');
  await click('Muž');
  await click('Další');
  await framing('face');
  await layout('free-mobile-face');
  const eyes=page.locator('[data-face="13"]');
  await eyes.waitFor();
  assert.equal(await page.locator('.atc-cr-access:visible').count(),0);
  assert.equal(await button('Náhodná tvář').count(),0);
  assert.equal(await button('Náhodné proporce').count(),0);
  await eyes.press('End');
  await page.locator('canvas[data-shaped="true"]').waitFor();
  await eyes.press('ArrowLeft');
  assert.equal(await eyes.inputValue(),'2');
  await page.locator('[data-face="14"]').focus();
  assert.equal(await eyes.inputValue(),'0');
  await page.locator('.atc-cr-reverted:visible').waitFor();
  await page.locator('canvas[data-shaped="false"]').waitFor();
  await eyes.press('End');
  await page.locator('canvas[data-shaped="true"]').waitFor();
  await click('Vynulovat');
  await page.locator('canvas[data-shaped="false"]').waitFor();
  await eyes.press('End');
  await click('Další');
  await page.locator('[data-body-field="0"]').waitFor();
  await page.locator('canvas[data-shaped="false"]').waitFor();
  await layout('returned');
  await click('Zpět');
  assert.equal(await eyes.inputValue(),'0');
  await click('Další');
  const shoulder=page.locator('[data-body-field="0"]');
  assert.equal(await button('Náhodné proporce').count(),0);
  assert.equal(await page.locator('.atc-cr-access:visible').count(),0);
  assert.doesNotMatch(await page.locator('.fp-fields').innerText(),/Jen na zkoušku|Uložit s Premium/i);
  const baseHeight=await shoulder.inputValue();
  const baseWeight=await page.locator('[data-body-field="1"]').inputValue();
  await shoulder.press('End');
  const chest=page.locator('[data-body-field="1"]');
  await chest.press('Home');
  assert.equal(await shoulder.inputValue(),baseHeight);
  assert.equal(await chest.inputValue(),'45');
  await page.locator('.atc-cr-reverted:visible').waitFor();
  await page.locator('canvas[data-proportioned="true"]').waitFor();
  await page.locator('.atc-cr-reverted').waitFor({state:'hidden'});
  assert.equal(await chest.inputValue(),'45');
  await layout('free-body');
  await shoulder.press('Home');
  assert.equal(await chest.inputValue(),baseWeight);
  await page.locator('canvas[data-proportioned="true"]').waitFor();
  assert.equal(await page.locator('.atc-offer').count(),0);
  await view(844,390);
  await layout('landscape');
  await click('O Premium');
  await page.locator('dialog.atc-premium[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog.atc-premium').waitFor({state:'detached'});
  assert.equal(await shoulder.inputValue(),baseHeight);
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('atc-save'))),false);
  await shoulder.press('End');
  await page.locator('canvas[data-proportioned="true"]').waitFor();
  await click('Začít v Pardubicích');
  await page.locator('.atc-cr-reverted:visible').waitFor();
  const choice=await page.evaluate(()=>window.choice);
  assert.equal(choice.freeLook,'1-hg_owen-hg_owen');
  assert.equal(choice.freeName,'Frank');
  t.diagnostic('A free preview reverts on focus, navigation and submit, without a paid write');
  await page.evaluate(async()=>{window.roster=(await import('/js/free-character.js')).chooseFreeCharacter();});
  await active();
  await click('Nová postava');
  await page.locator('.fp-name input').fill('frANK');
  await click('Vybrat vzhled');
  await page.getByText('Tohle jméno už má tvoje jiná postava ve volné hře. Vyber jiné.').waitFor();
  await click('Zpět');
  await page.locator('.fp-delete').click();
  await page.getByText(/Postava „Frank“/).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.fp-profile').waitFor();
  await page.locator('.fp-delete').click();
  await page.locator('.atc-btn.danger').click();
  await page.locator('.fp-empty').waitFor();
  assert.equal(await page.locator('.fp-profile').count(),0);
  await click('Nová postava');
  await page.locator('.fp-name input').fill('Frank');
  await click('Vybrat vzhled');
  await button('Muž 1').click();
  await click('Další');
  await click('Další');
  await click('Začít v Pardubicích');
  const replacement=await page.evaluate(()=>window.roster);
  assert.equal(replacement.freeName,'Frank');
  assert.notEqual(replacement.freeId,choice.freeId);
  t.diagnostic('Solo names reject live duplicates and allow a fresh Frank immediately after deletion');
  await view(1280,760);
  paid=true;
  await page.evaluate(async()=>{
    await (await import('/js/account.js')).request('profile');
    window.accountOpen=(await import('/js/multiplayer.js')).openAccount();
  });
  await refresh(true);
  await click('Vytvořit postavu pro multiplayer');
  await page.locator('input[aria-label="Přezdívka"]').fill('Jana');
  await click('Vybrat vzhled');
  await active();
  await click('Žena');
  assert.equal(decodeLook(await code()).body,'hg_kamila');
  const allWomen=new Set();
  for(let i=0;i<6;i++) {
    for(const id of await portraits()) allWomen.add(id);
    await click('Další postavy');
  }
  assert.equal(allWomen.size,60);
  await click('Kamila');
  await loaded();
  await page.locator('canvas[data-outfit=denim-shorts]').waitFor();
  await framing('body');
  await layout('women');
  await click('Tara');
  await page.locator('canvas[data-body=hg_tara][data-outfit=denim-shorts]').waitFor();
  await framing('body');
  await layout('dress-to-shorts');
  await click('Kamila');
  await steps(true);
  assert.match(await code(),/^7-kamila/);
  await refresh(false);
  assert.deepEqual((await portraits()).slice(0,8),FREE_PRESETS);
  assert.ok(ids.includes(decodeLook(await code()).body));
  assert.deepEqual(writes,[]);
  await refresh(true);
  await click('Muž');
  assert.equal(await page.locator('.atc-cr-pager').count(),1);
  await click('Frank');
  await steps();
  const draft=await code();
  assert.match(draft,/^7-F/);
  await click('Uložit postavu');
  await button('Upravit postavu pro multiplayer').waitFor();
  assert.equal(writes.length,1);
  assert.equal(writes[0].look,draft);
  assert.equal(await page.evaluate(()=>localStorage.getItem('atc-look')),null);
  await click('Zpět do hry');
  await page.evaluate(()=>window.accountOpen);
  await refresh(false);
  await page.evaluate(async()=>{window.multi=(await import('/js/multiplayer.js')).chooseMultiplayer();});
  await click('Upravit postavu');
  await click('Vybrat vzhled');
  await active();
  assert.equal(await code(),draft);
  await view(390,844);
  await layout('expired');
  await click('Muž 1');
  assert.equal(await code(),'1-hg_owen-hg_owen');
  await click('Uložený vzhled');
  assert.equal(await code(),draft);
  await click('Další');
  await page.locator('[data-face="13"]').press('Home');
  await click('Další');
  await page.locator('[data-body-field]').first().waitFor();
  assert.equal(await code(),draft);
  await click('Uložit postavu');
  await click('Upravit postavu');
  await page.locator('input[aria-label="Přezdívka"]').fill('Obsazeno');
  await click('Uložit jen přezdívku');
  await page.getByText('Tohle jméno už používá jiná postava. Vyber jiné.').waitFor();
  await page.locator('input[aria-label="Přezdívka"]').fill('Frank');
  await click('Uložit postavu');
  await button('Upravit postavu').waitFor();
  assert.equal(writes.length,2);
  assert.deepEqual(writes[1],{uid,name:'Frank',version:1,look:draft});
  await page.keyboard.press('Escape');
  await page.evaluate(()=>window.multi);

  // The account already has an online Frank. Save an independent solo
  // Frank using the same signed-in name form as on the public site.
  await page.evaluate(async()=>{window.roster=(await import('/js/free-character.js')).chooseFreeCharacter();});
  await active();
  await click('Nová postava');
  await page.locator('.fp-name input').fill('Frank');
  await click('Vybrat vzhled');
  await button('Muž 1').click();
  await click('Další');
  await click('Další');
  await click('Začít v Pardubicích');
  const solo=await page.evaluate(()=>window.roster);
  const slot='atc-save-free-p-'+solo.freeId;
  assert.equal(profile.saves[slot].state.freeCharacter.name,'Frank');
  assert.equal(profile.character.name,'Frank');
  t.diagnostic('A signed-in player can create solo Frank while multiplayer Frank exists');

  await page.evaluate(async()=>{window.multi=(await import('/js/multiplayer.js')).chooseMultiplayer();});
  await click('Smazat postavu');
  await page.getByText('Smazat postavu „Frank“?').waitFor();
  await page.keyboard.press('Escape');
  await click('Smazat postavu');
  await page.locator('.atc-btn.danger').click();
  await button('Vytvořit postavu').waitFor();
  assert.deepEqual(await page.evaluate(async()=>{
    const a=(await import('/js/account.js')).account();
    return [a.uid,a.character];
  }),[uid,null]);
  await click('Vytvořit postavu');
  await page.locator('input[aria-label="Přezdívka"]').fill('Frank');
  await click('Vybrat vzhled');
  await active();
  await click('Další');
  await click('Další');
  await click('Uložit postavu');
  await button('Upravit postavu').waitFor();
  assert.equal(writes[2].name,'Frank');
  assert.equal(profile.saves[slot].state.freeCharacter.name,'Frank');
  t.diagnostic('Multiplayer Frank can be recreated while solo Frank exists');
  t.diagnostic('Multiplayer name retry, delete and immediate reuse passed');
  await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
});
