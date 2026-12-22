// Optional two-browser integration. Start Vite first. This launches only a
// loopback Worker with an ephemeral public key, never the deployed service.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { localAccounts, startWorker, sleep } from './helpers.js';
import { diffCars } from '../../../js/coopdiff.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const base = process.env.VITE_ORIGIN || 'http://127.0.0.1:5180';
const output = process.env.MP_REPORT || mkdtempSync(join(tmpdir(), 'atc-rooms-'));
assert.equal(new URL(base).hostname, '127.0.0.1');

test('two independent game clients with signed test accounts', { timeout: process.env.MP_FLIGHT || process.env.MP_DAY || process.env.MP_SHOWROOM ? 600000 : 270000 }, async t => {
  const keys = await generateKeyPair('RS256');
  const audience = 'atc-test.apps.googleusercontent.com';
  const w = await startWorker({ GOOGLE_CLIENT_ID: audience, LOCAL_OAUTH_JWK: JSON.stringify(await exportJWK(keys.publicKey)),
    HEALTH_TTL_MS: '0', UPGRADES_PER_MIN: '1000' });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu','--mute-audio',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--ignore-gpu-blocklist'] });
  t.after(() => browser.close());
  const epoch=process.env.MP_START_SECONDS ? Date.now()-Number(process.env.MP_START_SECONDS)*1000 : 0;
  const errors = [], profiles = new Map();
  async function run(name, world, city, make = true) {
    const p = await browser.newPage({ viewport: { width: 1050, height: 680 } });
    p.setDefaultTimeout(30000);
    if (process.env.MP_SHOWROOM) p.setDefaultNavigationTimeout(145000);
    if (process.env.MP_SYNC || process.env.MP_INSIDE) await p.addInitScript(inside=>{
      window.played=[];
      window.panning=[];
      const links=new WeakMap(), connect=AudioNode.prototype.connect;
      AudioNode.prototype.connect=function(node,...args) {
        if (!links.has(this)) links.set(this,[]);
        links.get(this).push(node);
        return connect.call(this,node,...args);
      };
      const names=new WeakMap(),raw=Response.prototype.arrayBuffer;
      Response.prototype.arrayBuffer=async function() {
        const data=await raw.call(this);
        names.set(data,this.url.split('/').pop());
        return data;
      };
      const decode=AudioContext.prototype.decodeAudioData;
      AudioContext.prototype.decodeAudioData=async function(data,...args) {
        const result=await decode.call(this,data,...args);
        names.set(result,names.get(data));
        return result;
      };
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args) {
        const name=names.get(this.buffer);
        if (name && (inside ? /^door_(open|close)/ : /^(p12_|s30_|glass_)/).test(name)) {
          window.played.push(name);
          let nodes=[this];
          for(let n=0;n<4;n++) nodes=nodes.flatMap(node=>links.get(node)??[]);
          const pan=nodes.find(node=>node instanceof StereoPannerNode);
          if(pan) setTimeout(()=>window.panning.push([name,pan.pan.value]),35);
        }
        return start.apply(this,args);
      };
    },!!process.env.MP_INSIDE);
    if ((process.env.MP_SYNC || process.env.MP_INSIDE || process.env.MP_VENUES || process.env.MP_DEV_CAR || process.env.MP_PVP) && name==='Pavel') await p.addInitScript(()=>{
      // Delay inbound messages in order, including the clock round trips.
      window.WebSocket=class extends WebSocket {
        set onmessage(fn) {
          super.onmessage=fn && (e=>setTimeout(()=>fn.call(this,e),120));
        }
      };
    });
    if (process.env.MP_SYNC) p.on('websocket',ws=>{
      ws.on('framereceived',m=>{
        const ev=JSON.parse(m.payload).ev;
        if (ev?.type==='needChanges' || ev?.type==='changes')
          console.log(name,ev.type,m.payload.length,ev.rows?.map(r=>r[0]));
      });
    });
    let logged=false;
    p.on('websocket', ws=>ws.on('framereceived', async msg=>{
      if (logged || !msg.payload.includes('"street"')) return;
      const frame=JSON.parse(msg.payload).ev;
      if (!frame) return;
      logged=true;
      const {readStreet}=await import('../../../js/streetroom.js');
      const invalid=frame.rows.filter(a=>!readStreet({...frame,rows:[a]},frame,frame.time));
      console.log(name,'street',msg.payload.length,frame.rows.length,'bad rows',invalid.length,invalid.slice(0,2));
    }));
    p.on('pageerror', e => { errors.push(e.message); console.log('pageerror',e.message.slice(0,200)); });
    p.on('console', m => { if(m.type() === 'error')console.log(m.text().slice(0,145)); });
    const jwt = await new SignJWT({ sub: name, email_verified: true, email: name + '@gmail.com', aud: audience,
      iss: 'https://accounts.google.com' }).setProtectedHeader({ alg: 'RS256' }).setIssuedAt().setExpirationTime('30m').sign(keys.privateKey);
    // Optional repeatable rush hour. Shift the epoch once per run, keeping
    // the actual Worker clock, network latency and both simulations intact.
    if (epoch) await p.route('**/js/config.js*', async route=>{
      const response=await route.fetch();
      const original=await response.text();
      const body=original.replace(/export const WORLD_EPOCH_MS = [^;]+;/,
        'export const WORLD_EPOCH_MS = '+epoch+';');
      assert.notEqual(body,original);
      await route.fulfill({response,body});
    });
    await localAccounts(p, w.base);
    await p.route('**/server-config.js*', r => r.fulfill({ contentType:'text/javascript',body:'export const SERVER_URL='+JSON.stringify(w.base) }));
    await p.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType:'text/javascript',
      body:'window.google={accounts:{id:{initialize(o){this.cb=o.callback},renderButton(b){const e=document.createElement("button");e.textContent="Test Google";e.onclick=()=>this.cb({credential:'+JSON.stringify(jwt)+'});b.append(e)}}}}' }));
    await p.addInitScript(volume=>localStorage.setItem('atc-settings',JSON.stringify({preset:'low',volume,mouseLook:false,v:2})),process.env.MP_CAR_RIDE || process.env.MP_SYNC ? .8 : 0);
    try {
      await p.goto((process.env.MP_DAY || process.env.MP_DEV_CAR) && name === 'Marek' ? base + '/?devmode' : base,{ waitUntil:'domcontentloaded' });
      await p.locator('.atc-multi').click();
      await p.getByText('Test Google').click();
      if (make) {
        await p.getByText('Vytvořit postavu',{exact:true}).click();
        await p.getByLabel('Přezdívka').fill(name);
        await p.getByText('Vybrat vzhled',{exact:true}).click();
        await p.getByText('Uložit postavu',{exact:true}).click({timeout:80000});
      }
      await p.locator('.mp-world').first().waitFor();
      assert.equal(await p.locator('.mp-profile strong').first().textContent(),name);
      await sleep(500);
      if(name==='Marek') await p.screenshot({path:join(output,'servery.jpg')});
      await p.locator('.mp-world.'+world).click();
      assert.equal(await p.locator('.atc-city').count(),4);
      assert.equal(await p.locator('.atc-cities input[type=checkbox]').count(),0);
      await sleep(420);
      if(name==='Marek') await p.screenshot({path:join(output,'mesta.jpg')});
      await p.getByRole('button',{name:city,exact:true}).click();
      await p.waitForFunction(()=>window.__atc?.game?.mode==='play' && __atc.traffic && __atc.net,null,{timeout:100000});
      const data=await p.evaluate(async()=>{
        const a=window.__atc;
        const {lookCodeFor}=await import('/js/characters/appearance.js');
        return {city:a.career.live().choice.start,world:a.career.live().choice.world, police:!!a.police,
          uid:a.uid,look:lookCodeFor(a.uid),peers:a.net.remotes.size,bag:a.world.stores.bag.key};
      });
      console.log(name, data);
      assert.equal(data.world,world);
      assert.equal(data.police,world==='realistic');
      assert.ok(data.look);
      const identity = [data.uid, data.look];
      if (!make) assert.deepEqual(identity, profiles.get(name));
      profiles.set(name, identity);
      assert.equal(data.city,city==='Pardubice'?'pardubice':'brno');
      return p;
    } catch (e) {
      console.log('Failed',name,(await p.locator('body').innerText()).slice(-400));
      await p.screenshot({path:join(output,'failure.jpg')}); throw e;
    }
  }
  if (process.env.MP_SHOWROOM) {
    const { showroomRoom } = await import('../../../tests/showroom-room.mjs');
    await showroomRoom(await run('Marek','realistic','Pardubice'),await run('Pavel','realistic','Pardubice'),output);
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.env.MP_AID==='resume') {
    const patient=await run('Marek','realistic','Pardubice');
    const helper=await run('Pavel','realistic','Pardubice');
    await (await import('./aid-game.mjs')).resumePatient(patient,helper,output);
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.env.MP_DEALER) {
    const { together } = await import('../../../tests/dealer-room.mjs');
    await together(await run('Marek','realistic','Pardubice'),await run('Pavel','realistic','Pardubice'),output);
    assert.deepEqual(errors,[]);
    return;
  }
  const a=await run('Marek','relaxed','Pardubice');
  await sleep(2200);
  const sync = process.env.MP_SYNC && await import('./sync-game.mjs');
  if (sync) await sync.enter(a);
  const b=await run('Pavel','relaxed','Pardubice');
  const pair=[a,b];
  await Promise.all(pair.map(p=>p.waitForFunction(()=>__atc.net.remotes.size===1)));
  if (process.env.MP_AID) {
    await (await import('./aid-game.mjs')).aid(pair,output,()=>run('Pavel','relaxed','Pardubice',false));
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.env.MP_PVP) {
    await (await import('./pvp-game.mjs')).pvp(pair,output,world=>run('Pavel',world,'Pardubice',false));
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.env.MP_DEV_CAR) {
    await (await import('./dev-car-game.mjs')).devCar(pair,output,name=>run(name,'relaxed','Pardubice',false));
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.env.MP_VENUES) {
    await (await import('./venues-game.mjs')).venues(pair,output);
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.env.MP_INSIDE) {
    await (await import('./interior-game.mjs')).interiors(pair,output,()=>run('Pavel','relaxed','Pardubice',false));
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.env.MP_PUBLIC) {
    await (await import('./public-game.mjs')).publicWorld(pair,output);
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.env.MP_RING) {
    await (await import('./roundabout-game.mjs')).verifyRing(pair,output);
    assert.deepEqual(errors,[]);
    return;
  }
  if (sync) {
    await sync.verify(a,b,output,()=>run('Pavel','relaxed','Pardubice',false));
    assert.deepEqual(errors,[]);
    return;
  }
  if (process.env.MP_DAY) {
    const { voteDay } = await import('./day-game.mjs');
    await voteDay(a, b, output);
    assert.deepEqual(errors, []);
    return;
  }
  if(process.env.MP_FLIGHT) {
    const {flyTogether}=await import('../../../tests/flight-game.mjs');
    await flyTogether(pair,output);
    assert.deepEqual(errors,[]);
    return;
  }
  await sleep(5500);
  if (process.env.MP_CAR_RIDE) {
    const { carRide } = await import('./car-ride.mjs');
    await carRide(a,b,output);
    assert.deepEqual(errors,[]);
    return;
  }
  async function measure(tag) {
    const [x,z]=await a.evaluate(()=>[__atc.player.pos.x,__atc.player.pos.z]);
    // Revisit a recorded turn at a fixed world time despite startup variance.
    const now=await a.evaluate(()=>__atc.traffic.now());
    const requested=tag==='walk' ? process.env.MP_WALK_SECONDS : process.env.MP_SPAWN_SECONDS;
    const T=requested ? Number(requested) : now+1.3;
    assert.ok(T>=now+0.3, 'start MP_START_SECONDS earlier to reach the requested sample');
    const shots=await Promise.all(pair.map(p=>p.evaluate(async({x,z,T})=>{
      const c=(await import('/dev/coopprobe.js')).default;
      const out=[];
      const wool = mesh => mesh.getObjectByName('Čepice a nákrčník')?.material.color.getHex();
      for(let i=0;i<5;i++){
        await new Promise(resolve=>requestAnimationFrame(function f(){if(__atc.traffic.now()>=T+i)resolve();else requestAnimationFrame(f)}));
        c.take(x,z,135);
        const s=c.shot;
        const other = [...__atc.net.remotes.values()][0];
        s.me.wool=wool(__atc.player.mesh);
        const peerWool=wool(other.cit.group);
        out.push({me:s.me, peer:{x:other.x,z:other.z,name:other.name,wool:peerWool},time:s.t, source:__atc.traffic.street?.source,frame:__atc.traffic.street?.frame?.time, cars:s.cars, peds:s.peds, riders:s.riders, parked:s.parked});
      }
      return out;
    },{x,z,T})));
    for (const [view, other] of [shots, [...shots].reverse()]) {
      for (let i=0; i<view.length; i++) {
        const {me}=view[i], {peer}=other[i];
        assert.ok(Number.isInteger(me.wool));
        assert.equal(me.wool,peer.wool,'same winter accessories');
        assert.ok(Math.hypot(me.x-peer.x,me.z-peer.z)<1, 'peer avatar position');
      }
    }
    assert.ok(shots[1].every(s=>s.time-s.frame<0.85), 'live street updates');
    assert.equal(shots[1][0].peer.name,'Marek');
    assert.equal(shots[0][0].peer.name,'Pavel');
    const parts=['cars','peds','riders','parked'];
    const totals={};
    for (const kind of parts) {
      let same=0,all=0,max=0,missing=0;
      for(let i=0;i<5;i++){
        const d=diffCars(shots[0][i][kind],shots[1][i][kind],kind==='cars'?2:1);
        same+=d.sameLook;all+=d.same+d.moved+d.onlyA.length+d.onlyB.length;
        max=Math.max(max,...d.pairs.map(o=>o.d)); missing+=d.onlyA.length+d.onlyB.length;
      }
      totals[kind]=[same,all,+max.toFixed(2),missing];
    }
    console.log(tag,JSON.stringify(totals));
    const {writeFileSync}=await import('node:fs');
    writeFileSync(join(output,tag+'.json'),JSON.stringify(shots));
    return totals;
  }
  const start = await measure('spawn');
  await Promise.all(pair.map((p,i)=>p.screenshot({path:join(output,'game'+i+'.jpg')})));
  await b.keyboard.down('w');await sleep(2500);await b.keyboard.up('w');
  const walked = await measure('walk');
  await Promise.all(pair.map((p,i)=>p.screenshot({path:join(output,'walk'+i+'.jpg')})));
  await b.close();
  await a.waitForFunction(()=>!__atc.net.remotes.size);
  for (const sample of [start,walked]) {
    for (const [kind,[same,total]] of Object.entries(sample)) {
      assert.equal(same,total,'disagreement in '+kind);
    }
  }
  if (process.env.PAIR_ONLY) { assert.deepEqual(errors,[]); return; }
  const third=await run('Pavel','realistic','Brno',false);
  await sleep(2000);
  for(const p of [third,a])assert.equal(await p.evaluate(()=>__atc.net.remotes.size),0);
  await third.close();
  assert.ok(start.cars[1]>0 && start.peds[1]>0);
  assert.deepEqual(errors,[]);
  console.log('report',output);
});
