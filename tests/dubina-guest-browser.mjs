// One WebGPU page, intercepted account, leaderboard and WebSocket traffic.
// In "room" the test supplies an existing server selection to boot.
import {createServer} from 'vite';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {STATION_HOST} from '../js/welcome/station-meet.js';
import {placeById} from '../js/startplace.js';
import {NOON} from '../js/race/traffic.js';
import {START as balance} from '../js/wallet.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const mode=process.env.FROM ?? 'city',dir=process.env.CAPTURE_DIR;
const room=mode==='room',menu=mode==='menu',drop=!!process.env.DROP;
const uid=room?'p'+'1'.repeat(32):'guest01',friend={uid:'host02',name:'Petr Test',online:true};
const origin=mode==='prague'?placeById('praha'):{x:STATION_HOST.x-10,z:STATION_HOST.z-2.9};
const account={uid,devModeMs:room?3600000:undefined,saves:{},ticket:'fixture',character:{look:'1-m06-m06',version:1,name:'Jana Test'},
  position:{x:origin.x,z:origin.z,y:221,h:2.9,rg:'cz',at:Date.now()}};
const state={uid,friends:[friend],incoming:[],outgoing:[],invite:null,match:null,rider:crypto.randomUUID()};
const events=[],errors=[];
let server,browser,page,social;
function stateFrame() { social.send(JSON.stringify({type:'state',state,now:Date.now()})); }
function invite() {
  state.invite={id:crypto.randomUUID(),from:friend.uid,to:uid,name:friend.name,expiresAt:Date.now()+65000};
  stateFrame();
}
function socket(ws) {
  const send=o=>ws.send(JSON.stringify(o));
  if (ws.url().endsWith('/social')) {
    social=ws;
    ws.onMessage(raw=>{
      const {action,data,n,stamp,id,sample}=JSON.parse(raw);
      if (action==='ping') { send({type:'pong',stamp,now:Date.now()}); stateFrame(); return; }
      if (action==='pose') {
        if (!events.includes('pose')) events.push('pose');
        send({type:'pose',uid:friend.uid,id,sample});
        return;
      }
      events.push(action);
      if (action==='declineInvite') state.invite=null;
      if (action==='acceptInvite') {
        state.match={id:data.id,uid:friend.uid,name:friend.name,role:'guest'};
        state.invite=null;
      }
      if (action==='ready') send({type:'go',id:data.id,goAt:Date.now()+data.leadMs+700});
      if (action==='leave') state.match=null;
      stateFrame();
      send({type:'reply',n,value:{}});
    });
  } else if (room && ws.url().includes('world=relaxed')) {
    ws.onMessage(raw=>{
      const m=JSON.parse(raw);
      if (m.t==='hello') {
        events.push('room');
        send({t:'welcome',uid,world:'relaxed',code:'relaxed',realistic:false,role:'authority',now:Date.now(),peers:[],joined:1});
      }
      if (m.t==='ping') send({t:'pong',ts:m.ts,now:Date.now()});
      if (m.t==='bye') events.push('bye');
      if (m.t==='state' && events.at(-1)==='bye') errors.push('sent state after bye');
    });
  } else ws.close();
}
const shot=async label=>{
  if (dir && await page.evaluate(()=>window.__atc?.graphicsApi==='webgpu' && window.draws>2))
    await page.screenshot({path:join(dir,label+'.jpg'),quality:90,timeout:6000});
};
async function ready() {
  await page.waitForFunction(room=>window.__atc?.graphicsApi==='webgpu' && window.draws>2 &&
    __atc.game.mode==='play' && __atc.career.welcomeReady() && !document.getElementById('enter-overlay') &&
    (room?__atc.net?.online:__atc.career.welcome()?.phase==='explore'),room,{timeout:210000});
  const data=await page.evaluate(()=>({api:__atc.graphicsApi,money:__atc.wallet.money(),
    bag:__atc.world.stores.bag.count(),pos:__atc.player.pos,mode:__atc.career.live().choice.mode,
    kuba:__atc.career.welcome()?.kuba,net:!!__atc.net}));
  console.log('City',data,events);
  assert.equal(data.net,room);
  assert.equal(data.money,2198);
  assert.equal(data.bag,2);
  if (!room) assert.deepEqual(data.kuba,{});
  return data;
}
try {
  if (dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5637,strictPort:true,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'test-duel-entry',transform(code,id) {
      if (id.endsWith('/js/social/channel.js')) return code.replace(
        "import { SERVER_URL } from '../../server-config.js';","const SERVER_URL=location.origin;")+
        '\nwindow.readPeer=socialState;';
      if (!id.endsWith('/js/main.js')) return;
      if (room) code=code.replace('if (!choice) choice = await showMenu(playLoadingMusic);',
        "if (!choice && !sessionStorage.getItem('roomEntered')) {sessionStorage.setItem('roomEntered','1');await restoring;choice={mode:'server',world:'relaxed',version:1,resume:true};} if (!choice) choice=await showMenu(playLoadingMusic);");
      return code+'\nwindow.grid=()=>({race:raceSession,arrival:!!raceArrival,choice:raceChoice,now:worldT()});';
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack?.slice(0,480));});
  page.on('console',m=>{if (/\[welcome\]|TypeError|ReferenceError|GPUValidationError/.test(m.text())) console.log(m.text().slice(0,400));});
  await page.routeWebSocket('**/*',socket);
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:account});
    if (/\/local-assets\/|\/assets\/loading\//.test(u)) return r.abort();
    if (u.includes('/dubina-v1/')) {
      const a=u.split('/').pop();
      if (r.request().method()==='POST') events.push(a);
      return r.fulfill({json:a==='board'?{top:[],finisherCount:0}:{ticket:crypto.randomUUID()},
        headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type',
          'Access-Control-Allow-Methods':'POST, OPTIONS'}});
    }
    return u.startsWith(url)?r.continue():r.abort();
  });
  await page.addInitScript(({account,room})=>{
    window.draws=0;
    const get=GPUCanvasContext.prototype.getCurrentTexture;
    GPUCanvasContext.prototype.getCurrentTexture=function(...args) {
      if (this.canvas.id==='atc-webgpu') window.draws++;
      return get.apply(this,args);
    };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded','1');
    const key=room?'atc-mp-'+account.uid+'-relaxed':'guest01:atc-save-free-welcome';
    localStorage.setItem(key,JSON.stringify({v:3,money:2198,savedAt:10,tod:.83,pos:account.position,
      ...(!room?{welcome:{phase:'explore',v:1,revision:'demo',kuba:{},next:{}}}:{})}));
    localStorage.setItem(key+'-bag','{"voda":2}');
    localStorage.setItem('atc-race-dubina-v1-name-'+account.uid,'Jana Test');
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',
      season:'autumn',weather:'rain',volume:0,v:2}));
  },{account,room});
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded',timeout:170000});
  console.log('Loaded',mode);
  const card=page.locator('.db-invite');
  if (!room) {
    await page.waitForFunction(()=>window.readPeer?.().connected,null,{timeout:35000});
    invite();
    await card.getByText('Odmítnout',{exact:true}).click();
    await card.waitFor({state:'detached'});
    if (menu) {
      await page.locator('.db-entry').click();
      await page.locator('.db-input').fill('Jana Test');
    } else await page.locator('.atc-welcome').click();
  }
  const before=menu?null:await ready();
  if (!menu) assert.ok(Math.hypot(before.pos.x-origin.x,before.pos.z-origin.z)<5);
  invite();
  await card.getByText(friend.name,{exact:true}).waitFor();
  if (menu) assert.equal(await page.locator('.db-card .db-invite').count(),1);
  await page.getByText('Autorádio',{exact:true}).click();
  await shot('invite');
  await card.getByText('Přijmout',{exact:true}).click({clickCount:2,delay:18});
  if (!menu) await page.waitForFunction(()=>window.grid().arrival,null,{timeout:5000});
  console.log('Accepted',events);
  if (drop) {
    social.send(JSON.stringify({type:'left',uid:friend.uid,id:state.match.id}));
    state.match=null;
    stateFrame();
    await page.waitForEvent('domcontentloaded',{timeout:160000});
    assert.ok(!events.includes('ready') && !events.includes('pose'));
  } else {
    await page.waitForFunction(()=>window.grid?.().race?.locked===false,null,{timeout:210000});
    await page.keyboard.down('w');
    try { await page.waitForFunction(()=>__atc.game.car?.speed>2); } finally {await page.keyboard.up('w');}
    await shot('drive');
    const drive=await page.evaluate(()=>({api:__atc.graphicsApi,draws,car:__atc.game.car.kind,
      net:!!__atc.net,role:grid().choice.live?.role,mode:grid().choice.musicMode,
      name:grid().choice.name,now:grid().now,bag:__atc.world.stores.bag.count(),money:__atc.wallet.money()}));
    console.log('Drive',drive,events);
    assert.equal(drive.api,'webgpu');
    assert.equal(drive.money,balance);
    assert.equal(drive.bag,0);
    assert.ok(drive.draws>2 && drive.now>NOON && drive.now<NOON+8 && !drive.net);
    assert.equal(drive.role,'guest');
    assert.equal(drive.mode,'radio');
    assert.equal(drive.name,'Jana Test');
    assert.equal(drive.car,'octavia');
    for (const a of ['start','ready','acceptInvite','pose']) assert.equal(events.filter(x=>x===a).length,1,a);
    if (!room) assert.equal(events.filter(x=>x==='declineInvite').length,1);
    if (room) assert.ok(events.includes('bye') && events.indexOf('bye')<events.indexOf('ready'));
    if (!menu) {
      await page.keyboard.press('e');
      await page.getByText('Zpět k nádraží',{exact:true}).click();
    }
  }
  if (!menu) {
    const after=await ready();
    assert.ok(Math.hypot(after.pos.x-before.pos.x,after.pos.z-before.pos.z)<2);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('atc-welcome-race')),null);
    await shot('back');
  }
  assert.deepEqual(errors,[]);
  if (dir) await writeFile(join(dir,'guest.json'),JSON.stringify({mode,drop,events,before}));
  console.log('PASS',mode,events);
} catch (e) {
  const status=await Promise.race([
    page?.evaluate(()=>[window.__atc?.graphicsApi,window.draws,window.__atc?.net?.online,
      window.__atc?.career?.welcomeReady(),document.body.innerText.slice(0,700)]).catch(()=>null),
    new Promise(resolve=>setTimeout(resolve,3000,null)),
  ]);
  console.log(events,status);
  if (status?.[0]==='webgpu') await shot('failed').catch(()=>{});
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
