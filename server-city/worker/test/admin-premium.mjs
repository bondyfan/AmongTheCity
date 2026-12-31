// Opt-in through atc-heavy. One browser, local account Worker and test identities only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { startWorker } from './helpers.js';
import { accountRoutes } from '../../../dev/account.js';

test('Premium follows the verified administrator through login, reload, logout and account changes',
  {timeout:120000}, async t => {
    assert.ok(process.env.ATC_HEAVY_SLOT);
    const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
    const keys = await generateKeyPair('RS256');
    const aud = 'atc-test.apps.googleusercontent.com';
    const worker = await startWorker({GOOGLE_CLIENT_ID:aud, DEV_ACCOUNT_EMAIL:'owner@gmail.com',
      LOCAL_OAUTH_JWK:JSON.stringify(await exportJWK(keys.publicKey))});
    const server = await createServer({
      configFile:false, root:fileURLToPath(new URL('../../../',import.meta.url)),
      resolve:{alias:{three:fileURLToPath(new URL('../../../libs/three.module.js',import.meta.url))}},
      optimizeDeps:{noDiscovery:true,include:[]},
      server:{host:'127.0.0.1', port:5367, hmr:false, watch:null}, logLevel:'error',
      plugins:[accountRoutes, {name:'local-accounts',enforce:'pre',load(id) {
        if (id.endsWith('/server-config.js')) return 'export const SERVER_URL='+JSON.stringify(worker.base);
      }}],
    });
    t.after(()=>server.close());
    await server.listen();
    assert.equal((await server.ssrLoadModule('/server-config.js')).SERVER_URL,worker.base);
    const base=server.resolvedUrls.local[0];
    const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
    t.after(()=>browser.close());
    const page=await browser.newPage({serviceWorkers:'block',hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const url=route.request().url();
      if (!url.startsWith(base) || url.includes('/account/premium/')) {
        errors.push('Unexpected request outside the local account service');
        return route.abort();
      }
      if (route.request().isNavigationRequest()) return route.fulfill({contentType:'text/html',
        body:'<!doctype html><meta charset="utf-8"><body></body>'});
      if (url===base+'assets/people/manifest.json') return route.fulfill({json:{avatars:[]}});
      return route.continue();
    });
    async function check(plan) {
      const actual = await page.evaluate(async()=>{
        const {premiumStatus,hasPremium}=await import('/js/premium/access.js');
        return [hasPremium(),premiumStatus().plan];
      });
      assert.deepEqual(actual,[!!plan,plan]);
    }
    async function login(sub) {
      const jwt=await new SignJWT({sub,email_verified:true,email:sub+'@gmail.com',aud,
        iss:'https://accounts.google.com'}).setProtectedHeader({alg:'RS256'}).setIssuedAt()
        .setExpirationTime('10m').sign(keys.privateKey);
      await page.evaluate(async token=>{
        await (await import('/js/account.js')).request('login',{},token);
      },jwt);
    }
    const logout=()=>page.evaluate(async()=>{ await (await import('/js/account.js')).request('logout'); });
    const toggle=page.getByRole('switch',{name:'Premium účet'});
    const panel=page.getByRole('dialog',{name:'Herní účet'});
    async function openAccount(){
      await page.addStyleTag({url:base+'css/style.css'});
      await page.evaluate(async()=>{
        const {MENU_CSS}=await import('/js/menustyle.js');
        document.head.append(Object.assign(document.createElement('style'),{textContent:MENU_CSS}));
        void (await import('/js/multiplayer.js')).openAccount();
      });
      await panel.waitFor();
      await panel.getByText('Odhlásit se').waitFor();
    }
    async function capture(name) {
      if (!process.env.CAPTURE_DIR) return;
      await mkdir(process.env.CAPTURE_DIR,{recursive:true});
      await panel.screenshot({path:join(process.env.CAPTURE_DIR,name+'.jpg'),quality:92});
    }
    async function creator(){
      await page.evaluate(async()=>{
        const {loadPeople}=await import('/js/characters/peopleload.js');
        if (!await loadPeople('/assets/people/')) throw Error('HG bank could not load');
        window.choice=(await import('/js/characters/creator.js')).showCreator({modal:true,commit:false});
      });
      const canvas=page.locator('.atc-cr-stage canvas[data-api="webgpu"]');
      await canvas.waitFor();
      assert.ok(await canvas.evaluate(c=>c.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice));
    }
    await page.goto(base+'owner-check?devmode&premium=1');
    await check(null);
    await login('owner');
    await check('admin');
    await creator();
    await page.keyboard.press('Escape');
    await openAccount();
    assert.equal(await toggle.getAttribute('aria-checked'),'true');
    await capture('admin-on');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-checked'),'false');
    await check(null);
    await capture('admin-off');
    await page.keyboard.press('Escape');
    await page.evaluate(async()=>{await (await import('/js/account.js')).restoreAccount();});
    await check(null);
    await page.reload();
    await page.evaluate(async()=>{ await (await import('/js/account.js')).restoreAccount(); });
    await check(null);
    await creator();
    assert.equal(await page.locator('.atc-cr-locked').count(),2);
    await page.getByRole('button',{name:'Žena',exact:true}).click();
    assert.equal(await page.locator('.atc-cr-locked').count(),10);
    await page.keyboard.press('Escape');
    await page.evaluate(async()=>{ void (await import('/js/premium/pricing/open.js')).openPricing(); });
    await page.locator('.premium-prices button').waitFor();
    assert.equal(await page.locator('.premium-status').textContent(),'');
    await page.keyboard.press('Escape');
    await page.locator('dialog.atc-premium').waitFor({state:'detached'});
    await page.setViewportSize({width:390,height:844});
    await openAccount();
    assert.equal(await toggle.getAttribute('aria-checked'),'false');
    assert.equal(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth),true);
    await toggle.tap();
    await check('admin');
    await capture('admin-mobile');
    await toggle.press('Space');
    await check(null);
    await toggle.press('Space');
    await check('admin');
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:1280,height:720});
    await page.reload();
    await page.evaluate(async()=>{ await (await import('/js/account.js')).restoreAccount(); });
    await check('admin');
    await page.evaluate(async()=>{ void (await import('/js/premium/pricing/open.js')).openPricing(); });
    assert.match(await page.locator('.premium-status').innerText(),/administrátor zdarma/);
    assert.equal(await page.locator('.premium-prices').isVisible(),false);
    await page.keyboard.press('Escape');
    await page.locator('dialog.atc-premium').waitFor({state:'detached'});
    await creator();
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    await click('Žena');
    assert.equal(await page.locator('.atc-cr-opt').count(),10);
    await click('Kamila');
    await click('Další');
    await page.locator('[data-face="13"]').press('End');
    await click('Další');
    await page.locator('[data-body-field="0"]').press('Home');
    await page.locator('canvas[data-shaped="true"][data-proportioned="true"]').waitFor();
    await click('Uložit vzhled');
    const look=await page.evaluate(async()=>{
      const look=await window.choice;
      const {request}=await import('/js/account.js');
      await request('character',{name:'Admin',look});
      return look;
    });
    assert.match(look,/^7-kamila/);
    await logout();
    await check(null);
    await login('owner');
    assert.equal(await page.evaluate(async()=>(await import('/js/account.js')).account().character?.look),look);
    t.diagnostic('WebGPU: owner saved a customized Kamila and recovered the same appearance on a new login');
    await logout();
    await login('guest');
    await openAccount();
    assert.equal(await toggle.count(),0);
    await page.keyboard.press('Escape');
    await page.evaluate(async()=>{
      await (await import('/js/account.js')).request('profile',{devModeMs:3600000,autoDev:true,email:'owner@gmail.com'});
    });
    await check(null);
    const rejected=await page.evaluate(async look=>{
      const {request}=await import('/js/account.js');
      try { await request('character',{name:'Host',look,autoDev:true}); }
      catch (e) { return [e.status,e.message]; }
    },look);
    assert.deepEqual(rejected,[403,'Tento vzhled vyžaduje Premium.']);
    await page.evaluate(async()=>{
      const {request}=await import('/js/account.js');
      await request('character',{name:'Host',look:'1-hg_owen-hg_owen'});
    });
    await logout();
    assert.deepEqual(errors,[]);
  });
