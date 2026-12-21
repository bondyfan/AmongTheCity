// Local two-client regression, isolated Worker database, no live credentials.
// Point PLAYWRIGHT_MODULE at playwright-core and WRANGLER at the local CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { RouteIndex, pose } from '../js/prism/routes.js';
import { Pocket } from '../js/prism/inventory.js';
import { readFileSync } from 'node:fs';
import { startWorker, client as socket } from '../server-city/worker/test/helpers.js';
const { SignJWT, exportJWK, generateKeyPair } = createRequire(new URL('../server-city/package.json',import.meta.url))('jose');


test('street dealer location is shared, payment and vision stay on one client',async t=>{
  const keys=await generateKeyPair('RS256'), audience='atc-test.apps.googleusercontent.com';
  const w=await startWorker({GOOGLE_CLIENT_ID:audience,LOCAL_OAUTH_JWK:JSON.stringify(await exportJWK(keys.publicKey))});
  async function login(name){
    const jwt=await new SignJWT({sub:name,email_verified:true,email:name+'@gmail.com',aud:audience,
      iss:'https://accounts.google.com'}).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('30m').sign(keys.privateKey);
    async function api(path,token,body={}){
      const res=await fetch(w.base+'/account/'+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
      assert.equal(res.status,200);
      return res.json();
    }
    const {session}=await api('login',jwt);
    await api('character',session,{name,look:'1-m01-m01'});
    return {session,api};
  }
  if(process.env.PRISM_PROTOCOL) {
    async function peer(name) {
      const {session,api}=await login(name);
      const {ticket}=await api('join',session,{world:'realistic',version:1});
      const conn=socket(w.base.replace('http:','ws:')+'/ws?world=realistic',{protocols:['atc-v2',ticket]});
      t.after(()=>conn.ws.close());
      await conn.hello(name);
      const hello=await conn.wait(m=>m.t==='welcome');
      const clock=await import('../js/worldclock.js?'+name);
      clock.setEpoch(hello.now);
      const index=new RouteIndex(JSON.parse(readFileSync(new URL('../public/data/regions/cz/prism.json',import.meta.url))));
      const wallet=await import('../js/wallet.js?'+name);
      return {hello,clock,index,wallet,pocket:new Pocket(wallet)};
    }
    const a=await peer('Jarek'),b=await peer('Petr');
    assert.deepEqual(b.hello.peers,[a.hello.uid]);
    for(const [x,z] of [[1657,-742],[3674,4310]]) {
      const positions=client=>{
        const out=new Map(),time=client.clock.worldT();
        client.index.visit(x,z,245,245,route=>out.set(route.id,pose(route,time)));
        return out;
      };
      const one=positions(a),two=positions(b);
      assert.ok(one.size && one.size===two.size);
      let max=0;
      for(const [id,p] of one) max=Math.max(max,Math.hypot(p.x-two.get(id).x,p.z-two.get(id).z));
      console.log('two peers',x,z,one.size,'max difference (m)',max);
      assert.ok(max<.2);
    }
    assert.ok(a.pocket.offer()(3));
    assert.ok(a.pocket.use(10,3));
    assert.deepEqual([a.wallet.money(),a.pocket.active,a.pocket.level,a.pocket.count],[1240,true,3,2]);
    assert.deepEqual([b.wallet.money(),b.pocket.active,b.pocket.level,b.pocket.count],[2500,false,1,0]);
    return;
  }
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const vite=await createServer({plugins:[{name:'local-prism',enforce:'pre',load(id){
    if(id.endsWith('/server-config.js')) return 'export const SERVER_URL='+JSON.stringify(w.base);
  }}],server:{host:'127.0.0.1',port:5287,hmr:false,watch:null}});
  t.after(()=>vite.close());
  await vite.listen();
  const chrome=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio','--ignore-gpu-blocklist']});
  t.after(()=>chrome.close());
  const errors=[];
  async function client(name){
    const {session}=await login(name);
    const p=await chrome.newPage({viewport:{width:960,height:600}});
    p.on('pageerror',e=>{errors.push(e.message);console.log(e.message);});
    p.setDefaultTimeout(480000);
    await p.addInitScript(s=>{
      sessionStorage.setItem('atc-multiplayer',s);
      localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,volume:0,v:2}));
    },session);
    await p.goto(vite.resolvedUrls.local[0]+'?devmode',{waitUntil:'domcontentloaded'});
    console.log(name,'menu');
    const click=async selector=>{
      await p.waitForFunction(s=>{
        const button=document.querySelector(s);
        if(!button) return false;
        button.click();
        return true;
      },selector);
    };
    await click('.atc-multi:enabled');
    await click('.mp-world.realistic');
    await click('.atc-city');
    console.log(name,'joined');
    await p.waitForFunction(()=>window.__atc?.game.mode==='play' && __atc.traders?.index && __atc.net,null,{polling:1000,timeout:720000});
    console.log(name,'playing');
    return p;
  }
  const pages=await Promise.all(['Jarek','Petr'].map(client));
  const setup=async p=>{
    await p.waitForFunction(()=>__atc.net.remotes.size===1);
    await p.evaluate(async()=>{
      window.A=__atc;window.S=A.traders;
      const {x,z}=[...S.index.cells.values()].flat().find(r=>r.id==='555134-0');
      await A.world.city.ensureTiles(x,z);
      Object.assign(A.player.pos,{x,z});
      A.player.y=A.world.surfaceY(x,z).y;
    });
    await p.waitForFunction(()=>S.actors.has('555134-0'));
    return p.evaluate(async()=>{
      const a=S.actors.get('555134-0');
      const {pose}=await import('/js/prism/routes.js');
      const expected=pose(a.route,S.time);
      const pos=a.body.group.position;
      if(pos.x!==expected.x || pos.z!==expected.z) throw Error('body diverged');
      return {id:a.route.id, common:pose(a.route,32277123), time:S.time, pos:[pos.x,pos.z]};
    });
  };
  const [a,b]=await Promise.all(pages.map(setup));
  console.log('same room',a,b);
  assert.deepEqual(a.common,b.common);
  assert.ok(Math.hypot(a.pos[0]-b.pos[0],a.pos[1]-b.pos[1])<=1.92*Math.abs(a.time-b.time)+.05);
  const spent=await pages[0].evaluate(()=>{
    S.step(.01);
    const a=S.actors.get('555134-0');
    Object.assign(A.player.pos,{x:a.x+1,z:a.z});
    A.player.y=a.body.group.position.y;
    S.step(.01);
    if(!S.talk()) throw Error('out of reach');
    const button=S.panel.body.querySelector('button');
    button.click(); button.click();
    A.world.stores.openBag();
    A.world.stores.panel.panel.body.querySelector('button').click();
    return [A.wallet.money(),S.pocket.count,S.pocket.active];
  });
  assert.deepEqual(spent,[2080,0,true]);
  await pages[0].waitForFunction(()=>S.vision.materials?.variants.size>0);
  assert.equal(await pages[0].evaluate(()=>A.renderer.getContext().getError()),0);
  const peer=await pages[1].evaluate(()=>[A.wallet.money(),S.pocket.count,S.pocket.active,!!S.vision.materials,A.net.remotes.size]);
  console.log({spent,peer});
  assert.deepEqual(peer,[2500,0,false,false,1]);
  assert.deepEqual(errors,[]);
});
