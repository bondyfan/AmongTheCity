// Optional local browser journey. See js/varin/README.md. Uses the same
// ephemeral identities and local Worker as server-city/worker/test/game.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { localAccounts, startWorker, sleep } from '../server-city/worker/test/helpers.js';

const base = new URL(process.env.VITE_ORIGIN || 'http://127.0.0.1:5180');
assert.equal(base.hostname, '127.0.0.1');
const requireServer = createRequire(new URL('../server-city/package.json', import.meta.url));
const { SignJWT, exportJWK, generateKeyPair } = await import(pathToFileURL(requireServer.resolve('jose')));
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

test('Rue Varin, three visitors, two consenting players and one bystander', {timeout:300000}, async t=>{
  const keys = await generateKeyPair('RS256');
  const audience = 'atc-test.apps.googleusercontent.com';
  const w = await startWorker({ GOOGLE_CLIENT_ID:audience, LOCAL_OAUTH_JWK:JSON.stringify(await exportJWK(keys.publicKey)),
    ADDITIONAL_DEV_ACCOUNT_EMAILS:'emil@gmail.com,pavel@gmail.com,jana@gmail.com',
    HEALTH_TTL_MS:'0', UPGRADES_PER_MIN:'1000' });
  assert.equal(new URL(w.base).hostname,'127.0.0.1');
  async function api(path,token,body={}) {
    const res=await fetch(w.base+'/account/'+path,{method:'POST',headers:{
      Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal(res.status,200,path);
    return res.json();
  }
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader',
    '--mute-audio','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
  t.after(()=>browser.close());
  const errors=[], publicStates=[], directed=[], observer=[];
  let measuring=false;
  async function start(name,offset,look) {
    const sub=name.toLowerCase();
    const jwt=await new SignJWT({sub,email_verified:true,email:sub+'@gmail.com',aud:audience,
      iss:'https://accounts.google.com'}).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('10m').sign(keys.privateKey);
    const {session}=await api('login',jwt);
    await api('character',session,{name,look});
    const p=await browser.newPage({viewport:{width:1100,height:700}});
    p.setDefaultTimeout(30000);
    p.on('pageerror',err=>{errors.push(err.message);console.log('client error',err.message.slice(0,100))});
    p.on('websocket',ws=>{
      if(!ws.url().includes('/ws?'))return;
      ws.on('framereceived',m=>{
        if(offset!==-1 || !measuring)return;
        const d=JSON.parse(m.payload);
        if(d.t==='state' && d.state.nm==='Emil')publicStates.push(d.state);
        if(d.ev?.type==='local-party')observer.push(d.ev.op);
      });
      ws.on('framesent',m=>{
        if(!measuring)return;
        const d=JSON.parse(m.payload);
        if(d.ev?.type==='local-party')directed.push(!!d.to);
      });
    });
    // Suppress unrelated dev-server reloads in this test context only.
    await p.routeWebSocket('ws://'+base.host+'/**',()=>{});
    await localAccounts(p, w.base);
    await p.route('**/server-config.js*',r=>r.fulfill({contentType:'text/javascript',
      body:'export const SERVER_URL='+JSON.stringify(w.base)}));
    await p.addInitScript(({name,session,offset})=>{
      localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,volume:.35,v:2}));
      sessionStorage.setItem('atc-multiplayer',session);
      sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'be-liege',
        pose:{x:2451.74+offset*.62,z:-143647.33+offset*.62,heading:-.835},
        carry:{live:{name,choice:{mode:'server',world:'relaxed',start:'pardubice',version:1}}}}));
    },{name,session,offset});
    await p.goto(base.origin+'/?region=be-liege&devmode');
    await p.waitForFunction(()=>window.__atc?.game?.mode==='play' && __atc.net,null,{timeout:150000});
    console.log(name,'joined');
    return {p,session};
  }
  const [{p:a,session},{p:b},{p:c}]=await Promise.all([
    start('Emil',0,'1-m01-m01'),start('Pavel',1,'1-m01-m01'),start('Jana',-1,'1-f01-f01')]);
  const all=fn=>Promise.all([a,b,c].map(fn)), pair=fn=>Promise.all([a,b].map(fn));
  const visible=(p,s)=>p.locator(s).waitFor({state:'visible'});
  const snap=()=>a.evaluate(()=>__atc.career.debug.snapshot().pos);
  const phase=p=>p.evaluate(()=>{
    const sh=document.querySelector('dialog[open]>div').shadowRoot;
    const get=s=>sh.querySelector(s);
    return {pos:+get('#progress').value,speed:get('#speed').innerText,playing:get('#toggle').ariaLabel,
      style:get('#rhythms button[aria-pressed=true]').innerText,role:get('#pairRoleTag').innerText};
  });
  const offer=async(from,to)=>{
    await from.locator('.pairInvite').click();
    await from.locator('#pairYes').click();
    await visible(to,'#pairYes');
  };
  await all(p=>p.waitForFunction(()=>__atc.net.remotes.size===2));
  await sleep(1750);
  const spot=await snap();
  measuring=true;
  await all(async p=>{
    await p.keyboard.press('e');
    await p.locator('#shared input').check();
    await p.locator('#enter').click();
    await visible(p,'#salon');
    await visible(p,'#salon strong:text("salon · 3")');
  });
  console.log('Shared salon, three visitors');
  await pair(p=>visible(p,'.pairInvite'));
  assert.equal(await c.locator('.pairInvite').count(),0);
  await a.keyboard.down('w');await sleep(1150);await a.keyboard.up('w');await sleep(800);
  if(process.env.MP_REPORT)await a.screenshot({path:join(process.env.MP_REPORT,'salon-pair.jpg')});
  await offer(a,b);
  await b.keyboard.press('Escape');
  await pair(p=>visible(p,'.pairInvite'));
  await offer(a,b);
  await b.locator('#pairYes').click();
  await pair(p=>visible(p,'.withGuest:not(.walking)'));
  await visible(c,'#salon strong:text("salon · 1")');
  await sleep(2200);
  console.log('Playing',await pair(phase));
  await b.locator('#speed').click();
  await a.locator('#options').click();
  await a.locator('#rhythms button').last().click();
  await a.keyboard.press('Escape');
  await b.locator('#toggle').click();
  await sleep(1700);
  const phases=await pair(phase);
  console.log('Paused',phases);
  assert.ok(phases.every(p=>p.speed==='0,5×'&&p.playing==='Přehrát'&&p.style==='Rychlá'));
  assert.notEqual(phases[0].role,phases[1].role);
  assert.ok(Math.abs(phases[0].pos-phases[1].pos)<.003);
  const saved=(await api('profile',session)).positions.relaxed;
  assert.equal(saved.rg,'be-liege');
  assert.ok(Math.hypot(saved.x-spot.x,saved.z-spot.z)<.06);
  assert.ok(publicStates.length>8);
  assert.ok(publicStates.every(s=>Math.hypot(s.x-spot.x,s.z-spot.z)<.06));
  assert.ok(await c.locator('.suite.walking').isVisible());
  await a.locator('#toggle').click();
  await sleep(850);
  await a.locator('#returnRoom').click();
  await pair(p=>visible(p,'.pairInvite'));
  await offer(b,a);
  await a.locator('#pairYes').click();
  await pair(p=>visible(p,'.withGuest:not(.walking)'));
  await b.locator('#leave').click();
  await visible(a,'#salon');
  await sleep(1500);
  assert.equal(await a.locator('.pairInvite').count(),0);
  assert.ok(directed.length>0 && directed.every(Boolean));
  assert.ok(observer.every(op=>['hi','room','pose','gone'].includes(op)));
  await a.keyboard.press('Escape');await c.keyboard.press('Escape');
  await sleep(750);
  assert.deepEqual(await snap(),spot);
  for(const p of [a,b,c])assert.equal(await p.evaluate(()=>__atc.net.remotes.size),2);
  assert.deepEqual(errors,[]);
  console.log('Three clients connected, shared controls, isolation and mutual exit verified.');
});
