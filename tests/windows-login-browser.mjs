// Run through atc-heavy. The browser has a fresh profile and no real login.
// Serve the consent page locally or from Pages. Only test identities are used.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {signIn} from '../desktop/native/signin.mjs';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({channel:'chrome',headless:true});
const origin='https://amongthecity.pages.dev';
const publicFile=name=>new URL('../public/'+name,import.meta.url).pathname;
const code='a'.repeat(64)+'.'+'b'.repeat(32);
let active=true,issued=0,challenge,credentials=0;
try {
  const page=await browser.newPage({serviceWorkers:'block'});
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if (url.hostname==='127.0.0.1' && url.pathname==='/return') return r.continue();
    if (url.origin!==origin) return r.abort();
    if (url.pathname==='/account/profile') {
      return r.fulfill({json:{uid:'test-player',character:{name:'Test'}}});
    }
    if (url.pathname==='/account/desktop') {
      issued++;
      const body=r.request().postDataJSON();
      if(body.uid!=='test-player') return r.abort();
      challenge=body.challenge;
      return r.fulfill({json:{code}});
    }
    if (['/windows-login','/windows-login.js'].includes(url.pathname)) {
      if(process.env.PUBLIC_CHECK==='1') return r.continue();
      return r.fulfill({path:publicFile(url.pathname==='/windows-login'?'windows-login.html':'windows-login.js')});
    }
    return r.abort();
  });
  await page.goto(origin+'/windows-login#bad');
  assert.equal(await page.locator('meta[name=referrer]').getAttribute('content'),'strict-origin-when-cross-origin');
  await page.getByText('Přihlášení se nezdařilo.',{exact:false}).waitFor();
  assert.equal(issued,0);
  assert(await page.locator('#allow').isHidden());
  await signIn(()=>active,(url,fail)=>{
    (async()=>{
      await page.goto('about:blank');
      await page.goto(url);
      await page.locator('#allow').waitFor();
      assert.equal(page.url(),origin+'/windows-login');
      assert.equal(issued,0);
      assert.equal(credentials,0);
      await page.locator('#allow').click();
    })().catch(fail);
  },async(action,token,body)=>{
    assert.equal(action,'exchange');
    assert.equal(token,code);
    assert.equal(createHash('sha256').update(JSON.parse(body).verifier).digest('hex'),challenge);
    credentials++;
    return Response.json({session:'c'.repeat(64)+'.'+'d'.repeat(32)});
  });
  await page.getByText('Přihlášení je hotové.',{exact:false}).waitFor();
  assert.deepEqual(errors,[]);
  assert.equal(issued,1);
  assert.equal(credentials,1);
  console.log('Verified consent, browser callback and single native exchange with test profile');
} finally {
  active=false;
  await browser.close();
}
