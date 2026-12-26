import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startWorker, client, sleep } from './helpers.js';
import assert from 'node:assert/strict';
import { START, FINISH } from '../../races/course.js';
import { sample } from '../../../js/race/timing.js';

export function trace(ms) {
  const rows = [];
  for (let t=0;t<=ms;t+=200) {
    // Approach the circle from outside, entering it only on the last row.
    const k = (t/ms)*.99785;
    rows.push(sample({x:START.x+(FINISH.x-START.x)*k,z:START.z+(FINISH.z-START.z)*k,y:221,heading:Math.PI},t));
  }
  return rows;
}
export async function until(fn, label, timeout=5000) {
  const stop = Date.now()+timeout;
  while (!fn()) {
    if (Date.now() > stop) assert.fail(label);
    await sleep(15);
  }
}
export async function fixture(t) {
  const keys = await generateKeyPair('RS256');
  const audience = 'social.local';
  const dir = mkdtempSync(join(tmpdir(),'atc-social-test-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const config = join(dir,'wrangler.toml');
  const main = fileURLToPath(new URL('./social-local.js',import.meta.url));
  const toml = readFileSync(new URL('../wrangler.toml',import.meta.url),'utf8')
    .replace('src/index.js',main).replace(/^script_name = .*$/m,'')
    .replace('["SocialHub"]','["SocialHub", "RaceBoard"]');
  writeFileSync(config,toml);
  const w = await startWorker({GOOGLE_CLIENT_ID:audience, LOCAL_OAUTH_JWK:JSON.stringify(await exportJWK(keys.publicKey)),
    UPGRADES_PER_MIN:'1000',HEALTH_TTL_MS:'0'}, {config});
  // helpers.js owns process cleanup after all test-local account sign-outs.
  const raw = fetch;
  const post = (action,token,body={}) => raw(w.base+'/account/'+action,{method:'POST',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  async function api(action,token,body) {
    const res = await post(action,token,body);
    assert.equal(res.status,200,action);
    return res.json();
  }
  async function login(sub) {
    const jwt = await new SignJWT({sub,email_verified:true,email:sub+'@gmail.com',aud:audience,
      iss:'https://accounts.google.com'}).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('10m').sign(keys.privateKey);
    return api('login',jwt);
  }
  const pass = async user => (await api('profile',user.session,{social:true,uid:user.uid})).ticket;
  const socket = ticket => {
    const c = client(w.base.replace('http:','ws:')+'/social',{protocols:['atc-social-v2',ticket]});
    t.after(() => c.ws.terminate());
    return c;
  };
  return {login,api,post,pass,socket,base:w.base,log:w.log};
}
