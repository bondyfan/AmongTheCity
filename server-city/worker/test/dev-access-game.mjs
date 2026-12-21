// Optional Chrome test with a local Worker and locally signed test identities.
// No real Google account, production session or remote Worker is involved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { startWorker } from './helpers.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

test('login, reload, logout, another player and explicit Dev in a single tab', { timeout: 300000 }, async t => {
  const keys = await generateKeyPair('RS256');
  const audience = 'atc-test.apps.googleusercontent.com';
  const w = await startWorker({ GOOGLE_CLIENT_ID: audience, DEV_ACCOUNT_EMAIL: 'owner@gmail.com',
    LOCAL_OAUTH_JWK: JSON.stringify(await exportJWK(keys.publicKey)), UPGRADES_PER_MIN: '1000' });
  const server = await createServer({
    root: fileURLToPath(new URL('../../../', import.meta.url)),
    server: { host: '127.0.0.1', port: 5377, hmr: false, watch: null },
    plugins: [{ name: 'local-coop', enforce: 'pre', load(id) {
      if (id.endsWith('/server-config.js')) return 'export const SERVER_URL=' + JSON.stringify(w.base);
    } }],
  });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1160, height: 780 } });
  page.setDefaultTimeout(75000);
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  await page.route('https://accounts.google.com/gsi/client', r => r.fulfill({
    contentType: 'text/javascript',
    body: `window.google={accounts:{id:{initialize(o){this.cb=o.callback},renderButton(b){
      const e=document.createElement('button');e.textContent='Test Google';
      e.onclick=()=>this.cb({credential:window.testLogin});b.append(e);
    }}}}`,
  }));
  const signIn = async sub => {
    const jwt = await new SignJWT({ sub, email_verified: true, email: sub + '@gmail.com', aud: audience,
      iss: 'https://accounts.google.com' }).setProtectedHeader({ alg: 'RS256' }).setIssuedAt().setExpirationTime('10m').sign(keys.privateKey);
    await page.evaluate(token => { window.testLogin = token; }, jwt);
    await page.getByText('Test Google').click();
    await logout.waitFor();
  };
  const logout = page.getByText('Odhlásit se', { exact: true });
  const dev = page.locator('.atc-set-tab[data-tab="dev"]');
  const grid = page.locator('#atc-dev-grid');
  const base = server.resolvedUrls.local[0];
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('.atc-multi').click();
  assert.equal(await dev.count(), 0);
  await signIn('owner');
  await grid.waitFor({ state: 'attached' });
  assert.equal(await dev.count(), 1);
  assert.equal(new URL(page.url()).search, '');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await grid.waitFor({ state: 'attached' });
  await page.locator('#atc-gear').click();
  await dev.click();
  await grid.waitFor();
  if (process.env.DEV_SCREENSHOT) await page.screenshot({path: process.env.DEV_SCREENSHOT});
  await page.keyboard.press('Escape');
  await page.locator('.atc-multi').click();
  await logout.click();
  await grid.waitFor({ state: 'detached' });
  assert.equal(await dev.count(), 0);
  await signIn('guest');
  assert.equal(await dev.count(), 0);
  await logout.click();
  await signIn('owner');
  await grid.waitFor({ state: 'attached' });
  assert.equal(await dev.count(), 1);
  await logout.click();
  await page.goto(base + '?devmode', { waitUntil: 'domcontentloaded' });
  await grid.waitFor({ state: 'attached' });
  assert.equal(await dev.count(), 1);
  assert.deepEqual(errors, []);
});
