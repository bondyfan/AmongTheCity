// Local WebGPU integration check, one page. Pass PLAYWRIGHT_MODULE and a
// directory for the trace. No live accounts, websockets or city relay.
import {createServer} from 'vite';
import {writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
if(!process.env.ATC_HEAVY_SLOT || !process.argv[2])throw Error('Use atc-heavy and supply an output directory');
const out=resolve(process.argv[2]);
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
mkdirSync(out,{recursive:true});
const tmp=mkdtempSync(join(out,'.vite-'));
let server,browser,page;
const report={checks:[],errors:[]};
async function close(){
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  rmSync(tmp,{recursive:true,force:true});
}
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,async()=>{await close();process.exit(1);});
const wait=(fn,arg,timeout=16000)=>page.waitForFunction(fn,arg,{timeout});
async function check(name,shot=false){
  const row=await page.evaluate(()=>{
    const {graphicsApi,player,antiStrike:h,footCombat,wallet}=__atc;
    if(graphicsApi!=='webgpu')throw Error('Active API '+graphicsApi);
    const m=h.match,r=m.renderer,canvas=m.active?r.canvas:document.getElementById('atc-webgpu');
    const ctx=canvas.getContext('webgpu'),device=ctx.getConfiguration().device;
    if(!(device instanceof GPUDevice) || ctx!== (m.active?r.context:cityContext) ||
        device!==(m.active?r.device:cityDevice) || (m.active&&!r.frames))throw Error('Device mismatch');
    const {vendor,architecture}=device.adapterInfo;
    const g=m.state;
    const city=[+(player.pos.x-HALL.x).toFixed(2),+(player.pos.z-HALL.z).toFixed(2),+player.y.toFixed(2)];
    return {api:graphicsApi,vendor,architecture,canvas:m.active?'match':'city',frames:r?.frames,
      city,cash:wallet.money(),cityArmed:footCombat.armed,cityInventory:footCombat.arms.snapshot(),
      phase:g?.phase??h.tickets?.phase,mode:g?.mode,round:g?.round,score:g?.score,
      hint:g?document.querySelector('.am-hint span').textContent:h.hint,
      players:g?.players.map(({x,z,team,armed,mag,hp,ack})=>({x,z,team,armed,mag,hp,ack}))};
  });
  report.checks.push({name,...row});
  console.log(name,row.phase,row.city,row.players?.map(p=>[p.x,p.z,p.armed,p.hp]),row.cash);
  if(shot)await page.screenshot({path:join(out,name+'.jpg'),quality:86,timeout:25000});
  return row;
}
const walk=async (x,z)=>page.evaluate(async([x,z])=>{
  const {input,player}=__atc,stick=input.touch,deadline=performance.now()+24000;
  try {
    while(performance.now()<deadline){
      const dx=HALL.x+x-player.pos.x,dz=HALL.z+z-player.pos.z;
      const d=Math.hypot(dx,dz),yaw=__atc.cam().camYaw;
      if(d<.38 && player.speed<.15)return;
      if(d>6) __atc.input.keys.add('ShiftLeft');
      else __atc.input.keys.delete('ShiftLeft');
      const k=d<.33?0:Math.min(1,d*.78)/d;
      Object.assign(stick,{active:true,mx:k*(Math.cos(yaw)*dx-Math.sin(yaw)*dz),
        mz:k*(Math.sin(yaw)*dx+Math.cos(yaw)*dz)});
      await new Promise(requestAnimationFrame);
    }
    throw Error('Street route blocked at '+[player.pos.x-HALL.x,player.pos.z-HALL.z,player.y]+' to '+[x,z]);
  } finally {__atc.input.keys.delete('ShiftLeft');Object.assign(stick,{active:false,mx:0,mz:0});}
},[x,z]);

async function setup(){
  server=await createServer({configFile:false,root:process.cwd(),cacheDir:tmp,logLevel:'error',
    resolve:{alias:{three:resolve('libs/three.module.js')}},worker:{format:'es'},
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
    plugins:[{name:'synthetic-local-peer',transform(src,id){
      if(id.endsWith('/js/anti-strike/hall.js'))return src.replace(/getNet\(\)/g,'(window.localPeer ?? getNet())');
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1200,height:740}});
  page.setDefaultTimeout(25000);
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.stack?.slice(0,600));});
  page.on('console',m=>{
    if(/GPUValidation|WebGPU:|Anti Strike|shader error|route error/.test(m.text()))console.log(m.text().slice(0,350));
    if(/GPUValidation|shader error/.test(m.text()))report.errors.push(m.text().slice(0,250));
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>r.request().url().startsWith(url)&&['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    const config=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      config.call(this,opts);
      if(this.canvas.id==='atc-webgpu'){window.cityDevice=opts.device;window.cityContext=this;}
    };
    localStorage.setItem('atc-settings',JSON.stringify({preset:'high',v:2,graphicsApi:'webgpu',
      season:'summer',weather:'clear',volume:0,mouseLook:false,chatter:false,chatVoice:false,traffic:0,peds:0}));
    localStorage.setItem('atc-look','1-m01-m01');
    const live={name:'Local',choice:{mode:'single',freeroam:true,realistic:true,start:null}};
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:-49340,z:-11228,heading:0},carry:{devPlace:'Polabská',live}}));
  });
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded'});
  await wait(()=>window.__atc?.game.mode==='play' && __atc.graphicsApi==='webgpu' && window.cityDevice instanceof GPUDevice &&
    __atc.world.ready(__atc.player.pos)&&__atc.antiStrike?.building,null,150000);
  await page.evaluate(async()=>{
    window.HALL=(await import('/js/anti-strike/hall-site.js')).HALL;
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
  });
  report.before=await check('01-polabska',true);
  await page.evaluate(attachPeer);
}

// Only the other participant is synthetic. Use the actual party, ticket
// and match protocols, including their timeouts and controls-only movement.
async function attachPeer(){
  const {Tickets}=await import('/js/anti-strike/hall-tickets.js');
  const {MatchChannel}=await import('/js/anti-strike/match-channel.js');
  const {nowMs}=await import('/js/worldclock.js');
  const h=__atc.antiStrike,player=__atc.player;
  const peer={pos:{x:HALL.x-4,z:HALL.z+137.5},y:HALL.y};
  const net=(uid,other,n)=>({uid,online:true,net:{joined:n},remotes:new Map([[other,{state:{joined:3-n},name:other}]])});
  const a=window.localPeer=net('local-A','local-B',1),b=net('local-B','local-A',2);
  let link,game,step=0,round,live,active=false;
  const events=[];
  function sync(){
    for(const [client,other,p] of [[a,b,peer],[b,a,player]]){
      const r=client.remotes.get(other.uid);
      if(!r)continue;
      Object.assign(r,{lastSeen:performance.now(),x:p.pos.x,z:p.pos.z,y:p.y});
      Object.assign(r.state,{x:r.x,z:r.z,y:r.y,rg:'cz'});
    }
  }
  sync();
  const tickets=window.peerTickets=new Tickets({net:b,player:peer,bank:{
    pay:()=>true,earn(){},canPay:()=>true,money:()=>2500},
    onEnter(s){
      link=new MatchChannel(b,s,nowMs(),g=>game=g,()=>{active=false;tickets.finish(false);});
      active=true;game=undefined;step=0;round=0;live=false;
      return true;
    }});
  for(const [client,other] of [[a,b],[b,a]]){
    client.net.sendEvent=(packet,to)=>{
      if(to!==other.uid)throw Error('Bad addressee');
      const ev=structuredClone({...packet,from:client.uid,rg:'cz'});
      if(ev.type==='anti-hall')events.push([client.uid,ev.kind]);
      queueMicrotask(()=>{
        if(other===a)h.receive(ev);
        else if(ev.type==='anti-hall')tickets.receive(ev);
        else link?.receive(ev,nowMs());
      });
    };
  }
  window.routeEvents=events;
  window.placePeer=(x,z)=>{Object.assign(peer.pos,{x:HALL.x+x,z:HALL.z+z});sync();};
  window.routeTimer=setInterval(()=>{
    sync();
    if(!active){tickets.update();return;}
    const now=nowMs(),g=game,p=g?.players[1];
    if(!g)return;
    window.botStep=step;
    const playing=g.phase==='live';
    if(round!==g.round || playing!==live){step=0;round=g.round;live=playing;}
    // Hold the common spawn briefly, then choose the opposite lane.
    const side=tickets.mode==='bomb'?1:-1;
    const route=playing?
      [[13.45,28],[13.45,14.25],[0,14.25],[0,7],[-6.3,7],[-6.3,0],[-7.6,-5],[-7.6,-14.25],[-13.45,-14.25],[-13.45,-28]].map(([x,z])=>[x*side,z*side]):
      [...(g.round===1?[[-50,3.3*side],[-41.5,3.3*side],[-41.5,44*side]]:[]),[7*side,44*side],[7*side,28*side]];
    const c={slot:2,pitch:0,yaw:p.yaw,round:g.round,phase:g.phase,forward:0,side:0};
    const target=route[step];
    if(target){
      const dx=p.x-target[0],dz=p.z-target[1],d=Math.hypot(dx,dz);
      if(g.phase==='teams' && !window.guestGo)return link.update(.04,now,c);
      if(d>.32){c.forward=Math.min(1,d*.88);c.yaw=Math.atan2(dx,dz);}
      else if(step===route.length-2 && !playing && !p.armed)c.usePressed=true;
      else step++;
    } else if(playing){
      const q=g.players[0];
      c.yaw=Math.atan2(p.x-q.x,p.z-q.z);c.pitch=.015;c.held=true;
    }
    link.update(.04,now,c);
  },40);
}

async function counter(){
  // The free-play car is parked across the approach on Polabská.
  await walk(4,192);
  await walk(4,184);
  await walk(0,180);
  await walk(0,156);
  await check('01-front',true);
  await walk(0,148);
  await wait(()=>__atc.antiStrike.opening>.9);
  await walk(0,141);
  await walk(4,139.5);
  await walk(4,137.42);
}
const key=code=>page.keyboard.press(code);
async function buy(mode){
  await key('e');
  await page.locator('.as-option').nth(mode==='bomb'?0:1).click();
  await page.locator('.as-confirm').click();
  await wait(()=>__atc.antiStrike.tickets?.phase==='paid');
}
async function admit(mode,fail=false){
  const cash=await page.evaluate(()=>__atc.wallet.money());
  await page.evaluate(()=>{window.guestGo=false;placePeer(-4,137.5);});
  await buy(mode);
  assert.equal(await page.evaluate(m=>peerTickets.choose(m)&&peerTickets.buy(),mode),true);
  await wait(()=>__atc.antiStrike.tickets.drawer===1 && peerTickets.drawer===1);
  const drawer=await check(mode+'-02-drawer',!fail);
  assert.equal(drawer.cash,cash-250);
  await key('e');
  await wait(()=>__atc.antiStrike.tickets.phase==='carry');
  assert.equal(await page.evaluate(()=>peerTickets.take()),true);
  await walk(0,137.6);
  await walk(0,132);
  await wait(()=>__atc.antiStrike.gate>.9);
  await page.evaluate(()=>placePeer(1,115.6));
  await walk(-1,115.6);
  await check(mode+'-03-station',!fail);
  await wait(()=>peerTickets.peers.get('local-A')?.carried && __atc.antiStrike.tickets.peers.get('local-B')?.carried);
  assert.equal(await page.evaluate(()=>peerTickets.ready()),true);
  if(mode==='bomb'&&!fail){
    await walk(1,115.6);
    await wait(()=>__atc.antiStrike.tickets.occupied(__atc.antiStrike.tickets.station));
    await key('e');
    const taken=await check('occupied',true);
    assert.equal(taken.phase,'carry');
    assert.equal(taken.cash,cash-250);
    await walk(-1,115.6);
  }
  if(fail)await page.evaluate(()=>{
    const adapter=navigator.gpu.requestAdapter.bind(navigator.gpu);
    navigator.gpu.requestAdapter=async(...args)=>{
      if(!document.querySelector('#anti-match'))return adapter(...args);
      navigator.gpu.requestAdapter=adapter;
      window.didFail=true;
      return null;
    };
  });
  await key('e');
  await wait(()=>__atc.antiStrike.tickets.used);
  if(fail){
    await wait(()=>window.didFail && !__atc.antiStrike.tickets.paid && !document.querySelector('#anti-match'));
    const r=await check('gpu-refund');
    assert.equal(r.cash,cash);
    await page.evaluate(()=>peerTickets.cancel());
    return;
  }
  await wait(()=>__atc.antiStrike.tickets.progress>.73,null,42000);
  await check(mode+'-04-shift',true);
  await wait(()=>__atc.antiStrike.match.active && __atc.antiStrike.match.renderer.frames>=2);
  await wait(()=>getComputedStyle(document.querySelector('.am-hud')).opacity==='1');
  const first=await check(mode+'-05-gates',true);
  assert.equal(first.mode,mode);
  assert.ok(first.players.every(p=>!p.armed && !p.mag));
  assert.equal(await page.locator('.am-team').count(),0);
  await key('1');await key('2');await key('e');
  assert.equal(await page.evaluate(()=>__atc.antiStrike.match.state.players[0].team),null);
  await page.evaluate(()=>{window.guestGo=true;});
}
async function go(code,axis,n,sign){
  await page.keyboard.down(code);
  try{
    await wait(([axis,n,sign])=>{
      const p=__atc.antiStrike.match.state?.players[0];
      return p && (p[axis]-n)*sign>=0;
    },[axis,n,sign]);
  } finally {await page.keyboard.up(code);}
  await wait(()=>__atc.antiStrike.match.state?.players[0].speed===0);
}
async function takeAndStart(mode,second=false){
  const s=mode==='elimination'?1:-1;
  if(!second){
    await go(s===1?'d':'a','z',2.85*s,s);
    await go('w','x',-41.9,1);
    await check(mode+'-06-through');
    await go(s===1?'d':'a','z',43.6*s,s);
    await go('w','x',7*s-.15,1);
    const rack=await check(mode+'-07-rack',true);
    assert.ok(!rack.players[0].armed && rack.players[0].team===(s===1?1:0));
  }else await go('w','x',-7.2,1);
  await key('e');
  await wait(()=>__atc.antiStrike.match.state.players.every(p=>p.armed));
  const armed=await check(mode+'-08-armed',!second);
  assert.equal(armed.players[0].mag,30);
  // Face the open portal by dragging with the right mouse button.
  await page.evaluate(s=>{
    const canvas=__atc.antiStrike.match.renderer.canvas;
    const event=(type,options)=>canvas.dispatchEvent(new MouseEvent(type,{bubbles:true,button:2,...options}));
    event('mousedown');event('mousemove',{movementX:-655*s});event('mouseup');
  },s);
  if(!second){
    await go('w','z',33*s,-s);
    await check(mode+'-09-line',true);
  }
  await go('w','z',28.6*s,-s);
  await wait(()=>__atc.antiStrike.match.state.phase==='count',null,26000);
  if(!second){
    const start=await check(mode+'-09-first-count');
    assert.equal(start.phase,'count');
    await go('s','z',30*s,s);
    assert.equal((await check(mode+'-09-back')).phase,'staging');
    await go('w','z',28.6*s,-s);
    await wait(()=>__atc.antiStrike.match.state.phase==='count');
    await check(mode+'-10-count',true);
  }
  await wait(()=>__atc.antiStrike.match.state.phase==='live');
  const live=await check(mode+'-11-live',!second);
  assert.ok(live.players.every(p=>p.mag===30 && p.team!==null));
}
async function returned(name,cash){
  await wait(()=>!__atc.antiStrike.match.active && !document.querySelector('#anti-match') && document.querySelector('#atc-webgpu'));
  const r=await check(name,true);
  assert.equal(r.cash,cash);
  assert.equal(r.cityArmed,false);
  assert.deepEqual(r.cityInventory,report.before.cityInventory);
}
async function run(){
  await setup();
  await counter();
  await check('02-desk',true);
  await key('e');await page.locator('.as-confirm').waitFor();
  await key('Escape');
  await wait(()=>!__atc.antiStrike.open);
  await buy('bomb');
  await key('Escape');
  await wait(()=>!__atc.antiStrike.tickets.paid);
  assert.equal((await check('cancel-refund')).cash,report.before.cash);
  await buy('bomb');
  await page.evaluate(()=>{localPeer.online=false;});
  await wait(()=>!__atc.antiStrike.tickets.paid);
  assert.equal((await check('disconnect-refund')).cash,report.before.cash);
  await page.evaluate(()=>{localPeer.online=true;});
  await admit('bomb',true);
  await walk(0,138);await walk(4,139.5);await walk(4,137.42);
  await admit('bomb');
  await takeAndStart('bomb');
  await wait(()=>__atc.antiStrike.match.state.phase==='result',null,35000);
  assert.deepEqual((await check('bomb-12-result',true)).score,[0,1]);
  await wait(()=>__atc.antiStrike.match.state.round===2);
  const next=await check('bomb-13-round2');
  assert.ok(!next.players[0].armed && next.players[0].team===0);
  await takeAndStart('round2',true);
  await wait(()=>__atc.antiStrike.match.state.phase==='end',null,35000);
  assert.deepEqual((await check('bomb-14-end',true)).score,[0,2]);
  await returned('bomb-15-city',report.before.cash-250);
  await walk(0,138);await walk(4,139.5);await walk(4,137.42);
  await admit('elimination');
  await takeAndStart('elimination');
  await wait(()=>__atc.antiStrike.match.state.phase==='result',null,35000);
  assert.deepEqual((await check('elimination-11-result',true)).score,[1,0]);
  await key('Escape');
  await returned('elimination-12-city',report.before.cash-500);
  await walk(0,137.6);await walk(0,151);
  await check('exit',true);
  report.events=await page.evaluate(()=>routeEvents);
  assert.deepEqual(report.errors,[]);
  report.complete=true;
}
try{await run();}
catch(error){
  report.failed=error.message;
  console.error(await page?.evaluate(()=>({
    api:window.__atc?.graphicsApi,position:window.__atc?.player?.pos,
    phase:window.__atc?.antiStrike?.tickets?.phase,hint:window.__atc?.antiStrike?.hint,
    peer:window.peerTickets?.phase,bot:window.botStep,events:window.routeEvents?.slice(-10),
    match:window.__atc?.antiStrike?.match?.state,text:document.body.innerText.slice(-450)
  })).catch(()=>{}));
  if(report.before)await check('stop',true).catch(()=>{});
  throw error;
}finally{
  writeFileSync(join(out,'route.json'),JSON.stringify(report,null,2));
  await close();
}
