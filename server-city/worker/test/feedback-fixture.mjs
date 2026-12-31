import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { startWorker } from './helpers.js';
import { accountProxy } from '../../account-proxy.js';
import { subscription, customer, fixture as billing } from '../../../tests/premium-billing-fixture.mjs';

export async function fixture(t, {owner='owner', signingKeys} = {}) {
  assert.ok(process.env.ATC_HEAVY_SLOT, 'Run via atc-heavy');
  const keys = signingKeys ?? await generateKeyPair('RS256');
  const audience = 'feedback.local';
  const dir = mkdtempSync(join(tmpdir(), 'atc-feedback-'));
  const config = join(dir, 'wrangler.toml');
  const main = fileURLToPath(new URL('./feedback-local.js',import.meta.url));
  const toml = readFileSync(new URL('../wrangler.toml',import.meta.url), 'utf8')
    .replace('src/index.js', main).replace(/^script_name = .*$/m, '')
    .replace('["SocialHub"]', '["SocialHub", "RaceBoard", "TestMembership"]');
  writeFileSync(config, toml + '\n[[durable_objects.bindings]]\nname="PREMIUM_ACCOUNTS"\nclass_name="TestMembership"\n');
  let worker;
  t.after(async () => { await worker?.stop(); rmSync(dir,{recursive:true,force:true}); });
  async function restart(paid) {
    await worker?.stop();
    const sub = subscription();
    sub.metadata.atc_uid = paid;
    worker = await startWorker({ GOOGLE_CLIENT_ID:audience, LOCAL_OAUTH_JWK:JSON.stringify(await exportJWK(keys.publicKey)),
      DEV_ACCOUNT_EMAIL:owner+'@gmail.com', LOCAL_SUBSCRIPTION:JSON.stringify(sub), UPGRADES_PER_MIN:'1000', HEALTH_TTL_MS:'0' },
      { config, persist:join(dir,'storage') });
    return sub;
  }
  await restart();
  async function login(sub) {
    const jwt = await new SignJWT({ sub, email_verified:true, email:sub+'@gmail.com', aud:audience,
      iss:'https://accounts.google.com' }).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('10m').sign(keys.privateKey);
    const res = await fetch(worker.base+'/account/login', { method:'POST', headers:{ Authorization:'Bearer '+jwt }, body:'{}' });
    assert.equal(res.status,200,worker.log().slice(-800));
    return res.json();
  }
  const origin = 'http://127.0.0.1';
  async function send(user, input, action = 'feedback', source = origin) {
    const req = new Request(origin+'/account/'+action, {method:'POST',
      headers:{ 'Content-Type':'application/json', Origin:source, Cookie:'__Secure-atc='+(user?.session || '') },
      body:JSON.stringify({uid:user?.uid, ...input})});
    return accountProxy(req,action,worker.base);
  }
  async function run(user, input, expected=200) {
    const res = await send(user,input);
    assert.equal(res.status,expected,worker.log().slice(-900));
    assert.match(res.headers.get('cache-control'), /no-store/);
    return res.json();
  }
  return {login,restart,send,run,audience,get base() {return worker.base;}};
}

// Keep the browser and the local ticket issuer on the same test subscription.
export async function subscribe(local, user) {
  const sim = billing();
  sim.subscriptions = [await local.restart(user.uid)];
  sim.rows.set(user.uid,{uid:user.uid,customer,events:[]});
  return async (page, base) => {
    const origin = new URL(base).origin;
    assert.equal(new URL(base).hostname,'127.0.0.1');
    Object.assign(sim.env,{GAME_ORIGIN:origin, ACCOUNT_ORIGIN:local.base,
      GAME_ACCOUNTS:{fetch:request=>fetch(request)}});
    for (const action of ['profile','premium/status']) {
      await page.route(origin+'/account/'+action, async route=>{
        const req = route.request();
        const response = await sim.run(new Request(req.url(), {method:'POST',headers:await req.allHeaders(),body:req.postData()}));
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
      });
    }
  };
}
