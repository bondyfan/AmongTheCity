// One game, two socket peers and the real loopback Worker with disposable identities.
// Launch with atc-heavy, node --test --test-concurrency=1, WRANGLER and PLAYWRIGHT_MODULE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createServer } from 'vite';
import { startWorker, client, localAccounts } from '../server-city/worker/test/helpers.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { SignJWT, exportJWK, generateKeyPair } = await import(createRequire(new URL('../server-city/package.json',import.meta.url)).resolve('jose'));
const dir = process.env.CAPTURE_DIR;
const touch = !process.env.DESKTOP;

// Offscreen contrast fixture, not a third map mode. Invoke the actual map
// painters on the same roster, without mutating either live canvas.
async function contrast(page) {
  const png = await page.evaluate(async () => {
    const {drawPeers} = await import('/js/minimapchrome.js');
    const tile = new Image();
    tile.src = '/data/raw-ortho/-1_-1_11.png';
    await tile.decode();
    const c=document.createElement('canvas');
    c.width=820; c.height=332;
    const g=c.getContext('2d');
    const m=Object.create(__atc.worldMap);
    const peers=__atc.net.peerList();
    const {x,z}=__atc.player.pos;
    Object.assign(m,{_dpr:1,_px:x,_pz:z,cx:x,cz:z,_peers:peers,_ps:{},_labelCount:0,
      _peerLabels:[],_pfont:'bold 13px system-ui, sans-serif'});
    g.fillStyle='#111627'; g.fillRect(0,0,c.width,c.height);
    g.drawImage(tile,200,300,550,266,10,10,550,266);
    g.save();
    g.translate(10,10);
    m._drawPeers(g,550,266,1.8);
    g.restore();
    g.save();
    g.beginPath(); g.arc(690,143,110,0,Math.PI*2); g.clip();
    g.drawImage(tile,500,500,220,220,580,33,220,220);
    drawPeers(g,{cx:690,cy:143,c:1,s:0,k:1.2,ox:x,oz:z},110,peers,x,z,11,'bold 11px system-ui');
    g.restore();
    g.font='600 15px system-ui'; g.fillStyle='#fff';
    g.fillText('Zkouška kontrastu značek na leteckém snímku',12,307);
    g.fillStyle='#c0c5da'; g.font='13px system-ui'; g.textAlign='right';
    g.fillText('Podkladová data ČÚZK · CC BY 4.0',804,307);
    return c.toDataURL('image/png').split(',')[1];
  });
  await writeFile(join(dir,'kontrast.png'),Buffer.from(png,'base64'));
}

test('friends in WebGPU multiplayer, one browser and isolated socket peers', {timeout:420000}, async t => {
  const keys = await generateKeyPair('RS256');
  const audience = 'atc-friends-test.apps.googleusercontent.com';
  const w = await startWorker({ GOOGLE_CLIENT_ID:audience, LOCAL_OAUTH_JWK:JSON.stringify(await exportJWK(keys.publicKey)),
    ADDITIONAL_DEV_ACCOUNT_EMAILS:'test-friends-local-a@gmail.com,test-friends-local-b@gmail.com,test-friends-local-c@gmail.com',
    HEALTH_TTL_MS:'0', UPGRADES_PER_MIN:'1000' });
  assert.equal(new URL(w.base).hostname,'127.0.0.1');
  const sockets = [];
  let server, browser, timer, page;
  t.after(async () => {
    clearInterval(timer);
    for (const c of sockets) c.ws.terminate();
    await browser?.close();
    await server?.close();
    await w.stop();
  });
  const api = async (action, token, body = {}) => {
    const res = await fetch(w.base+'/account/'+action,{method:'POST',
      headers:{ Authorization:'Bearer '+token,'Content-Type':'application/json' },body:JSON.stringify(body)});
    assert.equal(res.status,200, action+' status '+res.status);
    return res.json();
  };
  const make = async (sub,name) => {
    const credential = await new SignJWT({sub,email:sub+'@gmail.com',email_verified:true,aud:audience,
      iss:'https://accounts.google.com'}).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('20m').sign(keys.privateKey);
    const {uid,session} = await api('login',credential);
    await api('character',session,{name,look:'1-m01-m01'});
    return {uid,session,credential};
  };
  const socket = (path, proto, ticket) => {
    const c = client(w.base.replace('http:','ws:')+path,{protocols:[proto,ticket]});
    sockets.push(c);
    return c;
  };
  const me = await make('test-friends-local-a','Milan');
  const other = await make('test-friends-local-d','Eva');
  async function peer(id) {
    const {uid,session} = await make(id,'Tereza');
    const social = async () => {
      const {ticket} = await api('profile',session,{uid,social:true});
      const c = socket('/social','atc-social-v2',ticket);
      await c.wait(m=>m.type==='state');
      return c;
    };
    const c = await social();
    const username = c.msgs.find(m=>m.type==='state').state.username;
    let n=0;
    async function act(action) {
      c.send({n:++n,action,data:{uid:me.uid}});
      const reply = await c.wait(m=>m.type==='reply' && m.n===n);
      assert.equal(reply.error,undefined);
    }
    const joinRoom = async () => {
      const {ticket}=await api('join',session,{world:'relaxed',version:1,adminEnabled:true});
      const room = socket('/ws?world=relaxed','atc-v2',ticket);
      await room.hello(uid);
      await room.wait(m=>m.t==='welcome');
      return room;
    };
    return {uid,username,c,act,joinRoom,social};
  }
  const first=await peer('test-friends-local-b'), second=await peer('test-friends-local-c');
  server = await createServer({server:{host:'127.0.0.1',port:5347,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'friends-local-server',enforce:'pre',transform(_,id) {
      if (id.endsWith('/server-config.js')) return 'export const SERVER_URL='+JSON.stringify(w.base);
    }}]});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({viewport:{width:1280,height:768},serviceWorkers:'block',hasTouch:touch});
  page.setDefaultTimeout(20000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
  page.on('console',m=>{ if (/WebGPU:|GPUValidationError/.test(m.text())) console.log(m.text().slice(0,150)); });
  page.on('response', r=>{if (r.status()>=400 && r.request().resourceType()==='script') console.log('Module',r.url(),r.status());});
  await page.route('**/*',route=>{
    const u=route.request().url();
    if (u.includes('/local-assets/') || u.includes('/assets/loading/') || /\.(mp3|ogg|m4a)(\?|$)/i.test(u)) return route.abort();
    return u.startsWith(url) || u.startsWith(w.base+'/') ? route.continue() : route.abort();
  });
  await localAccounts(page,w.base);
  await page.context().addCookies([{name:'__Secure-atc',domain:'127.0.0.1',path:'/account',value:me.session,httpOnly:true,secure:true,sameSite:'Strict'}]);
  await page.addInitScript(()=>{
    for(const k of ['atc-settings','atc-settings-mobile']) localStorage.setItem(k,JSON.stringify({
      v:2, graphicsApi:'webgpu', preset:'low', mouseLook:false, volume:0, weather:'clear',season:'summer'}));
    window.framesPresented=0;
    const texture=GPUCanvasContext.prototype.getCurrentTexture;
    GPUCanvasContext.prototype.getCurrentTexture=function(...args) {
      if (this.canvas.id==='atc-webgpu') window.framesPresented++;
      return texture.apply(this,args);
    };
  });
  if (dir) await mkdir(dir,{recursive:true});
  const checkGPU = async () => {
    const ok = await page.evaluate(()=>window.__atc?.graphicsApi==='webgpu' && window.framesPresented>0 &&
      !!document.querySelector('#atc-webgpu')?.isConnected);
    assert.ok(ok,'WebGPU must be actively presenting the game');
  };
  const shot = async name => {
    await checkGPU();
    if (dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:92});
  };
  const sample = async name => {
    await checkGPU();
    const fps = await page.evaluate(async () => {
      const start = performance.now(), frames = window.framesPresented;
      await new Promise(resolve => setTimeout(resolve,3000));
      return (1000*(window.framesPresented-frames)/(performance.now()-start)).toFixed(1);
    });
    console.log(name, fps, 'WebGPU frames/s over 3s');
  };
  const panel=page.locator('.atc-friends');
  const click = text => panel.getByText(text,{exact:true}).click();
  const esc=()=>page.keyboard.press('Escape');
  const waitText = text => panel.getByText(text,{exact:true}).first().waitFor();
  const observe = async (id, on) => page.waitForFunction(([uid,on])=>window.room.marked(uid)===on,[id,on]);
  try {
    await page.goto(url+'?devmode',{waitUntil:'domcontentloaded',timeout:85000});
    await page.locator('.atc-account.signed').waitFor({timeout:80000});
    await page.locator('.atc-account').click();
    await page.locator('.mp-friends').click();
    const mine=panel.locator('.fr-username');
    await mine.waitFor();
    assert.equal(await mine.textContent(),'@Milan');
    await panel.getByLabel('Uživatelské jméno nebo e-mail').fill(second.username.toLowerCase());
    await page.keyboard.press('Enter');
    await waitText('Čeká na přijetí');
    await click('Zrušit žádost');
    await waitText('Žádost zrušena.');
    await second.act('request');
    await click('Odmítnout');
    await waitText('Žádost odmítnuta.');
    await esc();
    await page.locator('.mp-friends').waitFor();
    await esc();
    console.log('Account username, outgoing cancellation and incoming decline verified');
    await page.locator('.atc-multi').click();
    await page.locator('.mp-world.relaxed').click();
    await page.getByRole('button',{name:'Pardubice',exact:true}).click();
    await page.waitForFunction(()=>window.__atc?.game?.mode==='play' && __atc.net && !document.getElementById('enter-overlay') &&
      __atc.graphicsApi==='webgpu' && window.framesPresented>=3,null,{timeout:240000});
    await checkGPU();
    console.log('WebGPU presenting in Pardubice');
    const pos = await page.evaluate(async () => {
      window.room=(await import('/js/social/friend-room.js')).friendRoom;
      window.social=(await import('/js/social/channel.js')).socialState;
      const a=window.__atc;
      return {x:a.player.pos.x,y:a.player.y,z:a.player.pos.z};
    });
    first.room=await first.joinRoom();
    second.room=await second.joinRoom();
    let away=false;
    const tick = () => {
      first.room.send({t:'state',state:{...pos,x:pos.x+48,z:pos.z-24,h:0,rg:away?'be-liege':'cz'}});
      second.room.send({t:'state',state:{...pos,x:pos.x-52,z:pos.z+25,h:0,rg:'cz'}});
    };
    timer=setInterval(tick,220);
    tick();
    await page.waitForFunction(()=>__atc.net.peerList().filter(p=>p.name==='Tereza').length===2);
    await page.locator('.atc-net-cnt').click();
    const rows=panel.locator('.fr-person');
    assert.equal(await rows.count(),2);
    await rows.locator('.fr-id').nth(1).waitFor();
    assert.deepEqual((await rows.locator('.fr-id').allTextContents()).map(s=>s.trim()).sort(), ['@Tereza','@Tereza2']);
    const target=rows.filter({has:page.locator('button[data-key="'+first.uid+':request"]')});
    await target.getByText('Přidat přítele').click();
    await waitText('Čeká na přijetí');
    await first.c.wait(m=>m.state?.incoming.some(p=>p.uid===me.uid));
    await observe(first.uid,false);
    await shot('zadost');
    await esc();
    await shot('pred-prijetim');
    await sample('pending');
    await first.act('accept');
    await observe(first.uid,true);
    await observe(second.uid,false);
    await page.waitForTimeout(600);
    await shot('minimapa');
    await sample('accepted');
    await page.keyboard.press('m');
    const map=page.locator('#atc-map.atc-open canvas');
    await map.waitFor();
    const bounds=await map.boundingBox();
    await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
    await page.mouse.wheel(0,-1250);
    await page.waitForTimeout(1000);
    await shot('mapa');
    if (dir && process.env.ORTHO_FIXTURE) await contrast(page);
    const xy=await page.evaluate(uid=>{
      const m=__atc.worldMap;
      const b=m._peerLabels.slice(0,m._labelCount).find(v=>v.uid===uid);
      const rect=m.cv.getBoundingClientRect();
      return [rect.left+(b.x+b.w*.5)/m._dpr,rect.top+(b.y+b.h*.5)/m._dpr];
    },first.uid);
    await page.mouse.click(...xy);
    await page.waitForFunction(id=>__atc.worldMap.followUid===id,first.uid);
    await shot('sledovani');
    await esc();
    await shot('navigace');
    console.log('Two identical names, pending request, acceptance and click-to-follow verified');
    await second.act('request');
    await page.keyboard.press('j');
    await waitText('Přijmout');
    await shot('pratele');
    await page.keyboard.press('Shift+Tab');
    assert.ok(await panel.evaluate(node=>node.contains(document.activeElement)));
    await page.keyboard.press('Tab');
    assert.ok(await panel.locator('.atc-pn-close').evaluate(node=>node===document.activeElement));
    const box=await panel.locator('.atc-pn').boundingBox();
    await page.mouse.move(box.x+34,box.y+21);
    await page.mouse.down();
    await page.mouse.move(4,4,{steps:4});
    await page.mouse.up();
    assert.ok(await panel.isVisible());
    await page.mouse.move(4,4);
    await page.mouse.down();
    await page.mouse.move(box.x+34,box.y+21,{steps:4});
    await page.mouse.up();
    assert.ok(await panel.isVisible());
    for (const type of ['pointerdown','pointercancel','pointerup','click'])
      await panel.dispatchEvent(type,{clientX:4,clientY:4,pointerId:77});
    assert.ok(await panel.isVisible());
    await page.mouse.click(4,4);
    await panel.waitFor({state:'detached'});
    if (touch) {
      await page.setViewportSize({width:390,height:844});
      await page.locator('.atc-friend-hud').tap();
      await shot('telefon');
      assert.ok(await panel.locator('.atc-pn-body').evaluate(node=>node.scrollWidth<=node.clientWidth));
      await panel.getByText('Přijmout',{exact:true}).tap();
      await page.setViewportSize({width:1280,height:768});
    } else {
      await page.locator('.atc-friend-hud').click();
      await panel.getByText('Přijmout',{exact:true}).press('Space');
    }
    await observe(second.uid,true);
    await second.act('remove');
    await observe(second.uid,false);
    await esc();
    away=true;
    await page.waitForFunction(id=>!__atc.net.peerList().some(p=>p.uid===id) && !__atc.worldMap.followUid,first.uid);
    await shot('jiny-region');
    away=false;
    await page.waitForFunction(id=>__atc.net.peerList().some(p=>p.uid===id),first.uid);
    first.c.ws.close();
    await observe(first.uid,false);
    await page.keyboard.press('j');
    await waitText('Offline');
    const restored=await first.social();
    await restored.wait(m=>m.state?.friends.some(p=>p.uid===me.uid));
    await waitText('Online');
    await observe(first.uid,true);
    await click('Odebrat');
    await click('Ano, odebrat');
    await observe(first.uid,false);
    await restored.wait(m=>m.state?.friends.length===0);
    await esc();
    await shot('odebrano');
    console.log(touch?'Touch':'Keyboard','drag, cancellation, outside click, region, offline, reconnect and bilateral removal verified');
    const login = async token => page.evaluate(async token=>{
      const {request}=await import('/js/account.js');
      await request('login',{},token);
    },token);
    await second.act('request');
    await page.keyboard.press('j');
    await click('Přijmout');
    await observe(second.uid,true);
    await login(other.credential);
    await panel.waitFor({state:'detached'});
    await page.waitForFunction(id=>social().uid===id && social().connected,other.uid);
    assert.deepEqual(await page.evaluate(()=>[room.players.length,social().friends.length]),[0,0]);
    await observe(second.uid,false);
    await login(me.credential);
    await observe(second.uid,true);
    await page.keyboard.press('j');
    await waitText('Online');
    await checkGPU();
    assert.deepEqual(errors,[]);
    console.log('Different account hidden and original friendship recovered on sign-in');
  } catch (e) {
    console.error('Stage',await page.evaluate(()=>[document.getElementById('enter-label')?.textContent,
      window.__atc?.graphicsApi,document.querySelector('.atc-pn-back.atc-open')?.innerText?.slice(-250)]).catch(()=>null));
    throw e;
  }
});
