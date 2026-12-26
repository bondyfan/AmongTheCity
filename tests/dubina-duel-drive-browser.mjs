// One WebGPU game, one local WebSocket peer and a private in-memory board.
// Only the middle of the route uses synthetic positions. No clock changes.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { createServer } from 'vite';
import { START, FINISH, formatTime, validTrace } from '../server-city/races/course.js';
import { sample } from '../js/race/timing.js';
import { NOON } from '../js/race/traffic.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
const {WebSocketServer}=createRequire(new URL('../server-city/package.json',import.meta.url))('ws');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.env.CAPTURE_DIR;
const mode=process.env.DUEL_CASE || 'win';
const uid='local-driver',rider=crypto.randomUUID(),id=crypto.randomUUID();
const friend={uid:'local-peer',name:'Bára',online:true};
const match={...friend,id,role:'host'};
const state={uid,rider,friends:[friend],incoming:[],outgoing:[],invite:null,match:null};
const frames=[],commands=[],poses=[],errors=[],submissions=[];
const h=-.83;
const own={id:crypto.randomUUID(),name:'Petr',trace:[],ms:mode==='lose'?80000:106000};
const otherMs=mode==='lose'?82000:99000;
let server,wsServer,socket,browser,page,goAt,loop,startY=221,endY=221,peerDone=false;
let submitted,readyAt;
const capture=async name=>{
  if (dir) await page.screenshot({path:dir+'/'+mode+'-'+name+'.jpg',quality:86,timeout:10000});
};
function routePose(t,total,side) {
  const approach=total>90000?13500:6500, end=total-approach;
  const f=Math.min(1,t/7000);
  const k=Math.max(0,Math.min(1,(t-7000)/(end-7000)));
  const distance=26-18.2*Math.max(0,(t-end)/approach);
  const x=START.x+f*62,z=START.z+side*f;
  return {x:x+(FINISH.x+Math.sin(h)*distance-x)*k,z:z+(FINISH.z+Math.cos(h)*distance-z)*k,
    y:startY+(endY-startY)*k,heading:k>.95?h:START.heading};
}
for (let t=0;t<=own.ms;t+=200) own.trace.push(sample(routePose(t,own.ms,-2),t));
assert.ok(validTrace(own.trace));
function push(data) { if (socket?.readyState===1) socket.send(JSON.stringify(data)); }
function publish() { push({type:'state',state,now:Date.now()}); }
function peer(t) {
  if (t<0 || peerDone || !state.match) return;
  if (t>=otherMs) {
    peerDone=true;
    push({type:'finish',id,uid:friend.uid,ms:otherMs,runId:crypto.randomUUID()});
    if (submitted) { state.match=null; publish(); }
  } else push({type:'pose',id,sample:sample(routePose(t,otherMs,2),t)});
}
function receive(frame) {
  const {action,n,data}=frame;
  if (action==='ping') return push({type:'pong',stamp:frame.stamp,now:Date.now()});
  if (action==='pose') {
    poses.push({id:frame.id,t:Date.now(),row:frame.sample});
    return;
  }
  commands.push(action);
  if (action==='invite') {
    state.invite={id,from:uid,to:friend.uid,name:friend.name,expiresAt:Date.now()+30000};
    publish();
    push({type:'reply',n,value:{id}});
    state.invite=null;
    state.match=match;
    publish();
    return;
  }
  if (action==='ready') {
    readyAt=Date.now();
    goAt=readyAt+data.leadMs+1000;
    push({type:'go',id,goAt});
    loop=setInterval(()=>peer(Date.now()-goAt),92);
  }
  if (action==='leave') { state.match=null; publish(); }
  if (action==='finish') {
    if (data.runId!==submitted || data.ms!==submissions[0]?.trace.at(-1)[0]) errors.push('Wrong finish');
    push({type:'finish',uid,...data});
    if (peerDone) { state.match=null; publish(); }
  }
  push({type:'reply',n,value:{}});
}
try {
  const port=5437;
  wsServer=new WebSocketServer({host:'127.0.0.1',port:0,path:'/social'});
  await once(wsServer,'listening');
  const peerOrigin='http://127.0.0.1:'+wsServer.address().port;
  server=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false,watch:null},
    logLevel:'error',plugins:[{name:'dubina-live-fixture',transform(code,path) {
      if (path.endsWith('/server-config.js')) return "export const SERVER_URL='"+peerOrigin+"';";
      if (path.endsWith('/js/main.js')) return code+'\nwindow.grid=()=>({session:raceSession,choice:raceChoice,arrival:raceArrival});';
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  wsServer.on('connection',ws=>{
    console.log('Connected to local socket');
    socket=ws;
    ws.on('message',row=>receive(JSON.parse(row)));
    publish();
  });
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page=await browser.newPage({viewport:{width:1180,height:740},serviceWorkers:'block',hasTouch:true});
  page.setDefaultTimeout(18000);
  // Keep the Vite reload socket idle, even when other sessions change files.
  // The actual social socket uses a separate ephemeral port.
  await page.routeWebSocket(url.replace('http:','ws:')+'**',()=>{});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,300));});
  page.on('console',m=>{if (/GPUValidationError|TypeError|ReferenceError|\[race\]|\[welcome\]|\[vite\]/.test(m.text())) console.log(m.text().slice(0,240));});
  let navigating=false;
  await page.route('**/*',route=>{
    const req=route.request(),u=req.url(),payload=req.method()==='POST'?req.postDataJSON():{};
    if (req.isNavigationRequest()) {
      if (navigating) { console.error('Unexpected reload'); return route.abort(); }
      navigating=true;
    }
    if (u.startsWith(url+'account/')) return route.fulfill({json:payload?.social?
      {ticket:'local-social-ticket'}:{uid,name:'Petr',saves:{}}});
    if (u.includes('/dubina-v1/')) {
      const action=u.split('/').pop();
      const json={board:{top:[],best:{id:own.id,name:own.name,ms:own.ms,rank:1},finisherCount:1},
        replay:own,start:{ticket:crypto.randomUUID()},finish:{top:[],best:null,runId:crypto.randomUUID()}}[action];
      if (req.method()==='POST' && action==='start') frames.push(['ticket',Date.now()]);
      if (req.method()==='POST' && action==='finish') {
        submissions.push(payload);
        submitted=json.runId;
        console.log('Private finish',submissions.length,payload.trace.at(-1)[0],validTrace(payload.trace));
      }
      return route.fulfill({json,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type'}});
    }
    if (/\/local-assets\/|\/assets\/loading\/|\/radio\/.*\.(mp3|ogg)/.test(u)) return route.abort();
    if (u.endsWith('/health')) return route.fulfill({json:{}});
    return u.startsWith(url)?route.continue():route.abort();
  });
  await page.addInitScript(()=>{
    window.draws=0;
    if (!window.GPUCanvasContext) return;
    const get=GPUCanvasContext.prototype.getCurrentTexture;
    GPUCanvasContext.prototype.getCurrentTexture=function(...args) {
      if (this.canvas.id==='atc-webgpu') window.draws++;
      return get.apply(this,args);
    };
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',graphicsApi:'webgpu',mouseLook:false,volume:0,v:2}));
  });
  await page.goto(url+'?devmode&people=off#dubina',{waitUntil:'domcontentloaded',timeout:170000});
  console.log('Menu modules loaded');
  await page.getByText('Závodit naživo',{exact:true}).click({timeout:60000});
  await page.locator('.db-input').fill('Petr');
  await page.getByText('Autorádio',{exact:true}).click();
  await page.getByText('Pozvat přítele',{exact:true}).click();
  console.log('Invited test peer');
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && draws>2 && window.grid?.().session,null,{timeout:160000});
  const initial=await page.evaluate(async finish=>{
    const {game,world,graphicsApi}=__atc,{choice,session}=grid();
    const y=world.surfaceY(finish.x,finish.z).y;
    const best=await choice.personal;
    for (const row of best.trace) row[3]=Math.round(10*(game.car.y+(y-game.car.y)*row[0]/best.ms));
    return {api:graphicsApi,start:game.car.y,end:y,locked:session.locked,live:choice.live.name};
  },FINISH);
  console.log('Grid',initial);
  assert.equal(initial.api,'webgpu');
  assert.ok(initial.locked);
  startY=initial.start; endY=initial.end;
  await page.waitForFunction(()=>document.querySelector('.db-count')?.dataset.cue==='2',null,{timeout:35000});
  assert.equal(commands.filter(a=>a==='ready').length,1);
  assert.ok(frames[0][1]<=readyAt && !poses.length);
  await page.keyboard.down('w');
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(()=>grid().session.locked && __atc.game.car.speed===0 && !grid().arrival));
  await page.keyboard.up('w');
  await page.waitForFunction(()=>!grid().session.locked);
  const skew=await page.evaluate(async()=>{
    const channel=await import('/js/social/channel.js');
    return Math.round(channel.serverNow()-Date.now());
  });
  const fade=await page.evaluate(()=>new Promise(resolve=>{
    const until=performance.now()+1200;
    function check() {
      const mesh=__atc.scene.getObjectByName('dubina-live');
      const body=mesh?.userData.hulls[0]?.material;
      if (mesh?.visible && body?.transparent && body.opacity>0 && body.opacity<1)
        return resolve({opacity:body.opacity,private:body!==__atc.game.car.mesh.userData.hulls[0].material,
          cabin:typeof body.userData.glassU.uCabC.value.toArray==='function'});
      if (performance.now()>until) return resolve(null);
      requestAnimationFrame(check);
    }
    check();
  }));
  console.log('GO',poses[0]?.t-goAt,'ms, first sample',poses[0]?.row[0],'clock skew',skew,'ms, overlap',fade);
  assert.ok(fade?.private && fade.cabin);
  await page.waitForFunction(()=>document.querySelectorAll('.db-tag:not([hidden])').length===2);
  assert.ok(poses[0].t>=goAt && poses[0].row[0]===0);
  const fps=await page.evaluate(async()=>{
    const n=draws,t=performance.now();
    await new Promise(resolve=>setTimeout(resolve,1500));
    return Math.round((draws-n)*1000/(performance.now()-t));
  });
  const driving=await page.evaluate(()=>{
    const {scene}=__atc;
    return {labels:[...document.querySelectorAll('.db-tag:not([hidden])')].map(e=>e.textContent),
      markers:grid().session.mapGhosts.length,visible:scene.getObjectByName('dubina-live')?.visible};
  });
  console.log('Driver',driving,'FPS',fps,'first pose after GO',poses[0].t-goAt);
  assert.equal(driving.markers,2);
  assert.ok(driving.visible && driving.labels.includes('Živě · Bára'));
  await capture('drive');
  if (mode==='dnf') {
    push({type:'left',id,uid:friend.uid});
    state.match=null;publish();
    await page.getByText(/Sólo · Soupeř/).waitFor();
    assert.ok(await page.evaluate(()=>!grid().session.locked && grid().session.mapGhosts.every(g=>g.personal)));
  }
  // Script only the middle poses at normal game speed. Leave the start and
  // last few metres to the car, with the original dt and board all the way.
  await page.evaluate(({finish,h,noon})=>{
    const {game,world,traffic}=__atc,{session}=grid(),car=game.car;
    const elapsed=()=>Math.round((traffic.now()-noon)*1000);
    const x=car.x,z=car.z,y=car.y;
    const tx=finish.x+Math.sin(h)*13,tz=finish.z+Math.cos(h)*13;
    const ty=world.surfaceY(tx,tz).y;
    const begin=elapsed(),until=87000;
    const advance=session.updateTraffic,update=session.update;
    let position;
    // Keep the physical chassis clear of rivers and buildings on the
    // artificial straight-line section between the two real driving shots.
    function withPose(fn) {
      const {x,y,z,heading,speed}=car;
      Object.assign(car,position);
      try {fn();} finally {if (!window.atGate) Object.assign(car,{x,y,z,heading,speed});}
    }
    session.updateTraffic=dt=>{
      const k=Math.min(1,(elapsed()-begin+dt*1000)/(until-begin));
      position={x:x+(tx-x)*k,z:z+(tz-z)*k,y:y+(ty-y)*k,heading:h,speed:0};
      if (k===1) {session.updateTraffic=advance;session.update=update;window.atGate=true;}
      withPose(()=>advance(dt));
    };
    session.update=()=>withPose(update);
  },{finish:FINISH,h,noon:NOON});
  await page.waitForFunction(()=>window.atGate || grid().session.locked,null,{timeout:130000});
  console.log('Approach',poses.length,commands);
  assert.ok(await page.evaluate(()=>window.atGate));
  await page.waitForTimeout(700);
  await page.evaluate(()=>{__atc.game.car.speed=8;});
  await page.locator('.db-watch:visible,.db-card:visible').first().waitFor();
  await page.waitForTimeout(300);
  assert.equal(submissions.length,1);
  assert.ok(validTrace(submissions[0].trace));
  assert.equal(submissions[0].rider,rider);
  const ms=submissions[0].trace.at(-1)[0];
  if (mode==='win') {
    const watch=page.locator('.db-watch');
    assert.match(await watch.innerText(),/Živě · Bára/);
    const view=()=>page.evaluate(()=>{
      const {game,scene,camera}=__atc,p=grid().session.spectatorFocus;
      const gate=scene.getObjectByName('dubina-finish'),fans=scene.getObjectByName('dubina-fans');
      const g=scene.getObjectByName('dubina-live');
      if (!gate.visible || !fans.visible || fans.position.distanceTo(gate.position)>1 || !g.visible ||
          Math.abs(Math.hypot(p.x-camera.position.x,p.z-camera.position.z)-8.6)>.01) throw Error('Lost live view');
      return [game.car.x,game.car.z,document.querySelector('.db-hud strong').textContent];
    });
    const frozen=await view();
    assert.equal(frozen[2],formatTime(ms));
    await page.keyboard.press('ArrowRight');
    assert.match(await watch.innerText(),/Tvůj duch/);
    await watch.locator('button').first().tap();
    await page.waitForTimeout(220);
    assert.deepEqual(await view(),frozen);
    await capture('watch');
    await page.keyboard.press('e');
    await page.getByText('Ukončit čekání',{exact:true}).waitFor();
  }
  const card=page.locator('.db-card:visible');
  if (mode==='dnf') {
    if (!await card.isVisible()) await page.keyboard.press('e');
    await card.waitFor();
    assert.doesNotMatch(await card.innerText(),/Výhra|Prohra/);
  } else {
    await card.getByText(mode==='lose'?/Prohra o/:/Výhra o/).waitFor();
    assert.ok((await card.innerText()).includes(formatTime(otherMs)));
    assert.equal(commands.filter(a=>a==='finish').length,1);
  }
  await capture('result');
  console.log('Result', (await card.innerText()).slice(0,215));
  await card.getByText('Jet sólo',{exact:true}).click();
  await page.waitForFunction(()=>!grid().session.locked,null,{timeout:25000});
  const last=poses.length;
  await page.waitForTimeout(500);
  assert.equal(poses.length,last);
  assert.equal(submissions.length,1);
  assert.equal(commands.filter(a=>a==='ready').length,1);
  assert.equal(frames.length,2);
  assert.deepEqual(errors,[]);
  console.log('Solo restart OK',commands,poses.length);
} catch (error) {
  console.error('Failure',commands,poses.length,await page?.evaluate(()=>[window.__atc?.graphicsApi,
    document.body.innerText.slice(-650)]).catch(()=>null));
  throw error;
} finally {
  clearInterval(loop);
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  socket?.terminate();
  wsServer?.close();
  await server?.close();
}
