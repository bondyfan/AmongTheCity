// One WebGPU page, anonymous save, real social channel with an isolated peer.
import { createServer } from 'vite';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { START, FINISH } from '../server-city/races/course.js';
import { STATION_DROPOFF as stop, STATION_HOST as host } from '../js/welcome/station-meet.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const uuid=()=>crypto.randomUUID();
const dir=process.env.CAPTURE_DIR;
let server,browser,page,peer,poses=0;
const touch=!!process.env.TOUCH;
const menu=!!process.env.FROM_MENU;
const top=Array.from({length:20},(_,i)=>({id:uuid(),ms:92000+200*i,name:'Test '+i}));
const outside={id:uuid(),name:'Lenka',ms:119000};
const account=uuid(),guest=uuid(),errors=[],actions=[],bodies=[];
const state={uid:'host',rider:account,invite:null,match:null,incoming:[],outgoing:[],friends:[
  {uid:'1',name:'Petr',online:true},{uid:'2',name:'Lenka',online:false},{uid:'3',name:'Marek',online:false}]};
const send=frame=>peer.send(JSON.stringify(frame));
function emit(data={}) {
  Object.assign(state,data);
  send({type:'state',state,now:Date.now()});
}
function socket(ws) {
  peer=ws;
  ws.onMessage(raw=>{
    const {action,n,data,stamp,id,sample}=JSON.parse(raw);
    if (action==='ping') {
      send({type:'pong',stamp,now:Date.now()});
      return emit();
    }
    if (action==='pose') {
      assert.equal(id,state.match.id);
      poses++;
      // Independent synthetic opponent accelerating east from the shared grid.
      const metres=Math.min(24,1.15*(sample[0]/1000)**2);
      send({type:'pose',id,uid:'1',sample:[sample[0],Math.round((START.x+metres)*10),Math.round(START.z*10),2210,-1580]});
      return;
    }
    actions.push(action);
    let value={};
    if (action==='best' && data.uid==='1') return send({type:'reply',n,error:'Rekord se nepodařilo načíst.'});
    if (action==='best') value={best:data.uid==='2' ? outside : null};
    else if (action==='invite') {
      assert.equal(data.uid,'1');
      value={id:uuid()};
      emit({invite:{...value,from:state.uid,to:'1',name:'Petr',expiresAt:Date.now()+30000}});
    } else if (action==='cancelInvite' || action==='leave') emit({invite:null,match:null});
    else if (action==='ready') send({type:'go',id:data.id,goAt:Date.now()+data.leadMs+700});
    else throw Error('Unexpected '+action);
    send({type:'reply',n,value});
  });
}
function accept() {
  emit({match:{id:state.invite.id,role:'host',uid:'1',name:'Petr'},invite:null});
  emit();
}
async function shot(name) {
  assert.equal(await page.evaluate(()=>__atc.graphicsApi),'webgpu');
  assert.ok(await page.evaluate(()=>document.querySelector('#atc-webgpu')?.isConnected));
  if (dir) await page.screenshot({path:dir+'/'+name+'.jpg',quality:90});
}
const press=async target=>touch ? target.tap() : target.click();
const byText=text=>page.getByText(text,{exact:true});
const row=name=>page.locator('.db-friend').filter({hasText:name}).locator('button');
const waiting=()=>page.locator('.db-social-status').filter({hasText:'Čekám na odpověď'}).waitFor();
try {
  if (dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5496,watch:null,hmr:false},logLevel:'error',
    plugins:[{name:'fixture-peer',transform(code,id) {
      // Test account and socket origin only. Exercise the normal channel,
      // invitation controller, panel, scene handoff and race clock.
      if (id.endsWith('/js/account.js')) return code.replace('export const account = () => profile;',
        "export const account = () => window.localPlayer ? {uid:window.localPlayer,name:'Jezdec'} : profile;");
      if (id.endsWith('/js/social/channel.js')) return code
        .replace("import { SERVER_URL } from '../../server-config.js';","const SERVER_URL=location.origin;")+'\nwindow.syncPlayer=sync;';
      if (id.endsWith('/js/main.js')) return code+'\nwindow.racing=()=>raceSession;';
      if (id.endsWith('/js/menu.js')) return code.replace('const freeroam = !!freeChoice;',
        'if (online?.race) { const r=online.race; window.starts.push(["menu",r.live?.role,r.live?.uid,r.name,r.musicMode]); } const freeroam = !!freeChoice;');
      if (id.endsWith('/js/welcome/flow.js')) return code.replace('startRace(choice) {',
        'startRace(choice) { window.starts.push([state.phase,choice.live?.role,choice.live?.uid,choice.name,choice.musicMode]);');
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true});
  page=await browser.newPage({serviceWorkers:'block',hasTouch:touch,isMobile:touch,
    viewport:touch?{width:844,height:390}:{width:1280,height:720}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.on('console',m=>{
    if (/webgpu|GPUValidation|\[welcome\]|\[race\]/i.test(m.text())) console.log(m.text().slice(0,800));
  });
  await page.routeWebSocket('**/*',ws=>{
    if (ws.url()===url.replace('http:','ws:')+'social') socket(ws);
    else ws.close();
  });
  await page.route('**/*',route=>{
    const r=route.request(),u=r.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:u.endsWith('/profile')?{ticket:'fake'}:{}});
    if (u.includes('/local-assets/') || u.includes('/assets/loading/')) return route.abort();
    if (!u.includes('/dubina-v1/')) return u.startsWith(url)?route.continue():route.abort();
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type',
      'Access-Control-Allow-Methods':'POST, OPTIONS'};
    if (r.method()==='OPTIONS') return route.fulfill({headers,json:{}});
    const data=r.postDataJSON(),action=u.split('/').pop();
    bodies.push({action,...data});
    let json;
    if (action==='board') json={top,best:data.rider===account?{...top[0],rank:1}:null,finisherCount:27};
    else if (action==='replay') {
      const run=[...top,outside].find(x=>x.id===data.id);
      json={...run,trace:Array.from({length:101},(_,i)=>[run.ms*i/100,
        Math.round(START.x*10+(FINISH.x-START.x)*i/10),Math.round(START.z*10+(FINISH.z-START.z)*i/10),2210,0])};
    } else if (action==='start') json={ticket:uuid()};
    else throw Error('No publication permitted');
    return route.fulfill({json,headers});
  });
  await page.addInitScript(({guest,stop,host})=>{
    window.starts=[];
    window.drawn=0;
    const texture=GPUCanvasContext.prototype.getCurrentTexture;
    GPUCanvasContext.prototype.getCurrentTexture=function() {
      if (this.canvas.id==='atc-webgpu') window.drawn++;
      return texture.call(this);
    };
    localStorage.setItem('atc-race-dubina-v1-rider',guest);
    localStorage.setItem('atc-race-dubina-v1-name','Host');
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2891,played:147,savedAt:10,
      pos:{x:stop.x-4,z:stop.z,h:Math.atan2(stop.x-4-host.x,stop.z-host.z)},
      car:{kind:'fabia',color:0xab7635,x:35,z:-114,h:0,fuel:19,damage:.13},
      welcome:{v:1,phase:'explore',revision:'fixture',kuba:{}}}));
    for (const k of ['atc-settings','atc-settings-mobile']) localStorage.setItem(k,JSON.stringify({preset:'low',
      mouseLook:false,graphicsApi:'webgpu',season:'summer',weather:'clear',volume:0,v:2}));
  },{guest,host,stop});
  await page.goto(url+'?devmode#dubina',{waitUntil:'domcontentloaded',timeout:120000});
  await byText('Závodit naživo').waitFor({timeout:115000});
  await press(byText('Závodit naživo'));
  await page.getByText(/Přihlas se v hlavní nabídce/).waitFor();
  assert.equal(await page.locator('.db-input').inputValue(),'Host');
  await page.evaluate(()=>{window.localPlayer='host';syncPlayer();});
  await row('Petr').waitFor();
  assert.ok(await row('Lenka').isDisabled());
  await press(row('Petr'));
  await waiting();
  emit({invite:null});
  await page.getByText(/pozvánku nepřijal/).waitFor();
  await press(row('Petr'));
  await waiting();
  await press(byText('Zrušit pozvánku'));
  await page.getByText(/Pozvánku jsi zrušil/).waitFor();
  await press(byText('Duch přítele'));
  await press(row('Petr'));
  await byText('Rekord se nepodařilo načíst.').waitFor();
  await press(row('Marek'));
  await page.getByText(/nemá za posledních/).waitFor();
  await press(row('Lenka'));
  await byText('Start · Lenka').waitFor();
  assert.ok(!top.some(x=>x.id===outside.id) && bodies.some(x=>x.id===outside.id));
  assert.ok(bodies.some(x=>x.rider===guest) && bodies.some(x=>x.rider===account));
  console.log('Menu: guest, late account, offline friend, declined, cancelled, PB error, no PB, PB outside top 20');
  await page.keyboard.press('Escape');
  if (menu) {
    await press(page.locator('.db-entry'));
    await page.locator('.db-personal').filter({hasText:'pojede s tebou'}).waitFor();
  } else {
    await press(page.locator('.atc-welcome'));
    await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && document.querySelector('#atc-webgpu')?.isConnected &&
      __atc.game.mode==='play' && !document.getElementById('enter-overlay') && __atc.career.welcomeReady() &&
      __atc.scene.getObjectByName('dubina-organizer'),null,{timeout:260000});
    console.log('Renderer',await page.evaluate(()=>__atc.graphicsApi));
    await page.keyboard.down('w');
    try { await byText('Oslovit').waitFor({timeout:12000}); }
    finally { await page.keyboard.up('w'); }
    const ask=async()=>{
      if (touch) await byText('Oslovit').tap(); else await page.keyboard.press('e');
      await press(byText('Časovka, žebříček a přátelé'));
      await page.locator('.db-personal').filter({hasText:'pojede s tebou'}).waitFor();
    };
    await ask();
    await shot('solo');
    await press(byText('Duch přítele'));
    await shot('friends');
    await press(row('Lenka'));
    await byText('Start · Lenka').waitFor();
    await shot('ghost');
    await press(byText('Závodit naživo'));
    await press(row('Petr'));
    await waiting();
    await page.keyboard.press('Escape');
    await ask();
    assert.equal(actions.filter(a=>a==='cancelInvite').length,2);
  }
  await page.locator('.db-input').fill('Jezdec');
  await press(byText('Autorádio'));
  await press(byText('Závodit naživo'));
  if (!menu) await shot('live');
  await press(row('Petr'));
  await waiting();
  if (!menu) await shot('waiting');
  assert.deepEqual(await page.evaluate(()=>window.starts),[]);
  accept();
  await page.waitForFunction(()=>window.starts.length);
  assert.equal(await page.locator('.db-card .db-input').count(),0);
  assert.deepEqual(await page.evaluate(()=>window.starts),[[menu?'menu':'station','host','1','Jezdec','radio']]);
  assert.equal(await page.evaluate(()=>localStorage.getItem('atc-race-dubina-v1-rider')),guest);
  console.log('One host start, radio, guest ID unchanged, accepted via',menu?'menu':'station');
  if (menu) await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' &&
    document.querySelector('#atc-webgpu')?.isConnected,null,{timeout:260000});
  await page.waitForFunction(()=>__atc.graphicsApi!=='webgpu' || window.racing?.() && !racing().locked,null,{timeout:78000});
  await page.waitForFunction(()=>__atc.graphicsApi!=='webgpu' ||
    __atc.scene.getObjectByName('dubina-live')?.visible,null,{timeout:6000});
  await shot('go');
  const sample=await page.evaluate(async()=>{
    const start=performance.now(), n=window.drawn;
    const rival=__atc.scene.getObjectByName('dubina-live'),x=rival.position.x;
    await new Promise(resolve=>setTimeout(resolve,3000));
    return {api:__atc.graphicsApi,frames:window.drawn-n,fps:(window.drawn-n)*1000/(performance.now()-start),
      opponent:rival.visible,travel:rival.position.x-x};
  });
  assert.equal(sample.api,'webgpu');
  assert.ok(sample.frames>0 && sample.opponent && sample.travel>1);
  console.log('After GO with visible peer',sample);
  await page.keyboard.down('w');
  try { await page.waitForFunction(()=>__atc.graphicsApi!=='webgpu' || __atc.game.car?.speed>1,null,{timeout:7000}); }
  finally { await page.keyboard.up('w'); }
  await shot('duel');
  assert.equal(await page.evaluate(()=>__atc.game.car.kind),'octavia');
  assert.equal(await page.evaluate(()=>window.starts.length),1);
  assert.equal(actions.filter(a=>a==='ready').length,1);
  assert.ok(poses>0);
  assert.deepEqual(bodies.filter(x=>x.action==='start').map(x=>x.rider),[account]);
  assert.deepEqual(errors,[]);
  console.log('WebGPU Octavia, one ready, one private ticket, poses',poses,'actions',actions);
} catch (error) {
  if (page && !String(error).includes('260000ms')) {
    console.log(actions,await page.evaluate(()=>[window.__atc?.graphicsApi,
      window.__atc?.graphicsApi==='webgpu' && document.body.innerText.slice(-490)]).catch(()=>{}));
    await shot('failed').catch(()=>{});
  }
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
