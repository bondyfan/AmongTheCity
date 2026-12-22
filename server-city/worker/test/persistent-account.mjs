// Run with the same prerequisites as dev-access-game.mjs. This closes Chrome
// completely and starts it again with the same disposable data directory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { startWorker } from './helpers.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

test('optional account, restart, cloud save and logout across tabs', { timeout: 240000 }, async t => {
  const keys = await generateKeyPair('RS256'), aud = 'test.apps.googleusercontent.com';
  const w = await startWorker({ GOOGLE_CLIENT_ID:aud, DEV_ACCOUNT_EMAIL:'owner@gmail.com',
    LOCAL_OAUTH_JWK:JSON.stringify(await exportJWK(keys.publicKey)) });
  const server = await createServer({
    root:fileURLToPath(new URL('../../../', import.meta.url)),
    server:{host:'127.0.0.1', port:5391, hmr:false, watch:null},
    plugins:[{name:'test-worker',enforce:'pre',load(id) {
      if (id.endsWith('/server-config.js')) return 'export const SERVER_URL='+JSON.stringify(w.base);
    }}],
  });
  t.after(() => server.close());
  await server.listen();
  const base = server.resolvedUrls.local[0], errors = [];
  const dir = await mkdtemp(join(tmpdir(),'atc-account-'));
  let context;
  t.after(async () => { await context?.close(); await rm(dir,{recursive:true,force:true}); });
  async function launch() {
    context = await chromium.launchPersistentContext(dir, {channel:'chrome',headless:true,
      args:['--mute-audio'], viewport:{width:1160,height:780}});
    context.setDefaultTimeout(45000);
    context.on('weberror', err => errors.push(err.error().message));
    const jwt = await new SignJWT({sub:'owner',email_verified:true,email:'owner@gmail.com',aud,
      iss:'https://accounts.google.com'}).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('5m').sign(keys.privateKey);
    await context.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType:'text/javascript',
      body:`window.google={accounts:{id:{initialize(o){this.cb=o.callback},renderButton(b){
        const e=document.createElement('button');e.textContent='Test Google';
        e.onclick=()=>this.cb({credential:${JSON.stringify(jwt)}});b.append(e);
      }}}}` }));
    const page = context.pages()[0];
    await page.goto(base,{waitUntil:'domcontentloaded'});
    await page.locator('.atc-account:enabled').waitFor();
    return page;
  }
  async function shot(page, name) {
    if (!process.env.ACCOUNT_SHOTS) return;
    await page.waitForTimeout(2450);
    await page.screenshot({path:join(process.env.ACCOUNT_SHOTS,name+'.jpg')});
  }
  let page = await launch();
  assert.ok(await page.locator('.atc-mode.free').isEnabled());
  assert.equal(await page.locator('.atc-set-tab[data-tab="dev"]').count(),0);
  await shot(page,'menu');
  await page.evaluate(async () => {
    const { browserStore,blank }=await import('/js/savegame.js');
    browserStore().save({...blank(),prologue:'done',money:4860,point:'mission'});
  });
  await page.locator('.atc-account').click();
  await page.getByText('Test Google').click();
  const saved = page.waitForResponse(r=>r.url().endsWith('/account/save'));
  await page.getByText('Zkopírovat kampaň hosta na účet').click();
  assert.ok((await saved).ok());
  await page.keyboard.press('Escape');
  await page.locator('#atc-dev-grid').waitFor({state:'attached'});
  const cookie = (await context.cookies()).find(c=>c.name==='__Secure-atc');
  assert.ok(cookie?.httpOnly && cookie.secure && cookie.sameSite==='Strict' && cookie.expires>Date.now()/1000+86400*80);
  const local = await page.evaluate(() => JSON.stringify([localStorage,sessionStorage]));
  assert.ok(!local.includes(cookie.value) && !local.includes('gmail.com'));
  // Remove local state so only an authenticated server read can restore it.
  await page.evaluate(() => localStorage.clear());
  await context.close();
  page = await launch();
  await page.locator('.atc-account.signed').waitFor();
  await page.locator('#atc-dev-grid').waitFor({state:'attached'});
  assert.equal(new URL(page.url()).search,'');
  assert.match((await page.locator('#atc-primary-info').textContent()).replace(/\s/g,''),/4860/);
  await page.setViewportSize({width:390,height:844});
  await shot(page,'signed');
  const second = await context.newPage();
  await second.goto(base,{waitUntil:'domcontentloaded'});
  await second.locator('.atc-account.signed').waitFor();
  await page.locator('.atc-account').click();
  await page.getByText('Odhlásit se',{exact:true}).click();
  for (const p of [page,second]) {
    await p.locator('.atc-account:not(.signed):enabled').waitFor();
    await p.locator('#atc-dev-grid').waitFor({state:'detached'});
    assert.doesNotMatch(await p.locator('#atc-primary-info').textContent(),/Pokračovat/);
  }
  assert.ok(!(await context.cookies()).some(c=>c.name==='__Secure-atc'));
  assert.deepEqual(errors,[]);
});
