// One game page, loopback-only Worker and a disposable WebSocket peer.
// Set CAPTURE_DIR, WRANGLER and PLAYWRIGHT_MODULE. Run via atc-heavy.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'vite';
import {startWorker,client,localAccounts} from '../server-city/worker/test/helpers.js';
import {readStreet} from '../js/streetroom.js';

if (!process.env.ATC_HEAVY_SLOT || !process.env.CAPTURE_DIR) throw Error('Run with atc-heavy and CAPTURE_DIR');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const {SignJWT,generateKeyPair,exportJWK}=await import(createRequire(new URL('../server-city/package.json',import.meta.url)).resolve('jose'));
const dir=process.env.CAPTURE_DIR;
const local=process.env.SHOOTER==='page';

test('relaxed server, WebGPU '+(local?'shooter':'observer')+' and a stationary socket peer', {timeout:300000},async t=>{
  const keys=await generateKeyPair('RS256'),aud='atc-local-queue.apps.googleusercontent.com';
  const w=await startWorker({GOOGLE_CLIENT_ID:aud,LOCAL_OAUTH_JWK:JSON.stringify(await exportJWK(keys.publicKey)),
    ADDITIONAL_DEV_ACCOUNT_EMAILS:'local-queue-one@gmail.com,local-queue-two@gmail.com',
    HEALTH_TTL_MS:'0',UPGRADES_PER_MIN:'1000'});
  let browser,page,server,timer,bot;
  t.after(async()=>{
    clearInterval(timer);
    bot?.ws.terminate();
    await browser?.close();
    await server?.close();
    await w.stop();
  });
  assert.equal(new URL(w.base).hostname,'127.0.0.1');
  async function api(action,token,body={}) {
    const response=await fetch(w.base+'/account/'+action,{method:'POST',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal(response.status,200,action);
    return response.json();
  }
  async function profile(sub,name) {
    const jwt=await new SignJWT({sub,email:sub+'@gmail.com',email_verified:true,iss:'https://accounts.google.com',aud})
      .setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('10m').sign(keys.privateKey);
    const {uid,session}=await api('login',jwt);
    await api('character',session,{name,look:'1-m01-m01'});
    return {uid,session};
  }
  const guest=await profile('local-queue-one','Roman'), friend=await profile('local-queue-two','Marek');
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error',
    plugins:[{name:'loopback',enforce:'pre',transform(_,id) {
      if (id.endsWith('/server-config.js')) return 'export const SERVER_URL='+JSON.stringify(w.base);
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1040,height:620},serviceWorkers:'block'});
  const errors=[];
  const clocks=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log('pageerror',e.stack?.slice(0,320));});
  page.on('console',m=>{ if (/GPUValidation|WebGPU:|Invalid ShaderModule/.test(m.text())) errors.push(m.text().slice(0,200)); });
  page.on('websocket',s=>{
    assert.equal(new URL(s.url()).hostname,'127.0.0.1');
    s.on('framereceived',({payload})=>{
      if (typeof payload!=='string' || !payload.includes('"pong"')) return;
      const m=JSON.parse(payload);
      if(m.t==='pong') clocks.push({rtt:Date.now()-m.ts,server:Date.now()-m.now});
    });
  });
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.includes('/local-assets/') || /\.(mp3|ogg|m4a)(\?|$)/i.test(u)) return r.abort();
    return u.startsWith(url) || u.startsWith(w.base+'/') ? r.continue() : r.abort();
  });
  await localAccounts(page,w.base);
  await page.context().addCookies([{name:'__Secure-atc',domain:'127.0.0.1',path:'/account',value:guest.session,httpOnly:true,secure:true,sameSite:'Strict'}]);
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,preset:'low',mouseLook:false,volume:0,weather:'clear',season:'summer'}));
    window.presented=0;
    const texture=GPUCanvasContext.prototype.getCurrentTexture;
    GPUCanvasContext.prototype.getCurrentTexture=function(...args) {
      if(this.canvas.id==='atc-webgpu') window.presented++;
      return texture.apply(this,args);
    };
  });
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-account.signed').waitFor({timeout:80000});
  await page.locator('.atc-multi').click();
  await page.locator('.mp-world.relaxed').click();
  await page.getByRole('button',{name:'Pardubice',exact:true}).click();
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && window.presented>3 &&
    __atc.game.mode==='play' && __atc.net && !document.getElementById('enter-overlay'),null,{timeout:155000});
  const device=await page.evaluate(async()=>{
    const d=document.getElementById('atc-webgpu').getContext('webgpu').getConfiguration().device;
    await d.queue.onSubmittedWorkDone();
    return {api:__atc.graphicsApi,world:__atc.career.live().choice.world,vendor:d.adapterInfo.vendor,chip:d.adapterInfo.architecture,presented};
  });
  console.log('device',device);
  assert.ok(device.api==='webgpu' && device.vendor && device.chip && device.world==='relaxed');
  const {ticket}=await api('join',friend.session,{world:'relaxed',version:1,adminEnabled:true});
  bot=client(w.base.replace('http:','ws:')+'/ws?world=relaxed',{protocols:['atc-v2',ticket]});
  await bot.hello(friend.uid);
  await bot.wait(m=>m.t==='welcome');
  await page.waitForFunction(()=>{
    const {traffic:t,player:p}=__atc;
    const edges=t.edges.filter(e=>!e.mw && e.twin && !e.road.br && !e.road.tun && e.road.w>=6.5 && e.len>=110 &&
      Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z)>e.len*.995 && Math.hypot(e.mx-p.pos.x,e.mz-p.pos.z)<750)
      .sort((a,b)=>Math.hypot(a.mx-p.pos.x,a.mz-p.pos.z)-Math.hypot(b.mx-p.pos.x,b.mz-p.pos.z));
    window.queueEdge=edges.find(e=>{
      const dx=(e.b.x-e.a.x)/e.len,dz=(e.b.z-e.a.z)/e.len;
      return ![...(t.parkedHulls??[]),...t.cars].some(c=>Math.hypot(c.x-e.mx,c.z-e.mz)<52 &&
        Math.abs((c.z-e.mz)*dx-(c.x-e.mx)*dz-2)<2.5);
    });
    return !!window.queueEdge;
  },null,{timeout:35000});
  const setup=await page.evaluate(async local=>{
    const {laneAt}=await import('/js/ailane.js'), {pedalTrapped}=await import('/js/traffic.js');
    const {traffic:t,player:p,net,footCombat:foot,peds}=__atc;
    const at=(e,s,off=0)=>laneAt([{e,base:0}],0,0,s,off,{});
    const e=window.queueEdge;
    const mid=e.len/2,stand=at(e,mid+27,(local?-1:1)*(e.road.w/2+1.6));
    p.pos.x=stand.x; p.pos.z=stand.z; p.y=__atc.world.terrain.heightAt(stand.x,stand.z);
    const now=t.now(),cars=[];
    for (const [i,delta] of [34,20,-7,-24,-44].entries()) {
      const startS=mid+delta;
      let seed=120+i;
      while(pedalTrapped(seed,0)) seed++;
      const a=t.addFixed({key:'0,0/'+(800+i),kind:'fabia',seed,t0:now,tEnd:now+120,vK:1,
        route:[{e,base:-startS,turnIn:0,turnOut:0}],startS,len:e.len-startS,stops:[],color:0x3388cc});
      a.stops=null;
      if (i<2) a.nwait=90;
      t._nomTo(a,now);
      t._attach(a,now,t._nomPose(a,now),{});
      a.body.speed=a.car.speed=i<2?0:6;
      cars.push(a.car);
    }
    // One scheduled pedestrian on the same pavement as the observer.
    const {buildTimeline}=await import('/js/dwell.js');
    const u=at(e,mid-10,(local?-1:1)*(e.road.w/2+1.6));
    const v=at(e,mid+50,(local?-1:1)*(e.road.w/2+1.6));
    const r={p:[[u.x,u.z],[v.x,v.z]],w:2,t:'footway',d:0};
    const walk=peds._attach({key:'0,0/980',seed:4,gen:5,steps:[{r,base:0,len:60,off:0,dir:1}],
      span:60,speed:1.25,lat:0,cross:[],tl:buildTimeline({span:60,speed:1.25,t0:now-22,tEnd:now+50,seed:4,stops:[],cross:[]})},now);
    const log=window.qlog={snapshots:[],traffic:[],peds:[],received:[]};
    const {nowMs}=await import('/js/worldclock.js');
    const event=net.net._handlers.event;
    net.net._handlers.event=function(ev) {
      if (ev.type==='shot') {
        const r=net.remotes.get(ev.from);
        log.received.push({seq:ev.seq,age:nowMs()-ev.at,dist:r && Math.hypot(ev.start[0]-r.x,ev.start[2]-r.z)});
      }
      return event.call(this,ev);
    };
    window.testQueue=cars;
    for (const [obj,list] of [[t,log.traffic],[peds,log.peds]]) {
      const orig=obj.onGunfire;
      obj.onGunfire=function(ev) { list.push(ev.id); return orig.call(this,ev); };
    }
    const send=net.net.sendEvent;
    net.net.sendEvent=function(ev,...args) {
      if(ev.type==='street') log.snapshots.push({time:ev.time,clockOffset:nowMs()-Date.now(),rows:cars.map(c=>[c.ai?.trip,c.x,c.z,c.speed,
        c.driver?.hp??100,!!c.ai?.wreck,c.damage||0,!!c.ai?.shotQueue]),n:t.cars.size,
        walker:[walk.sch?.key,walk.sch?.gen,walk.x,walk.z,walk.rush,walk.fright?.dir,walk.fright?.until]});
      return send.call(this,ev,...args);
    };
    return {street:e.road.n,length:e.len,foot:foot.traffic===t,standing:{x:p.pos.x,y:p.y,z:p.pos.z},
      targets:cars.map(c=>({id:'t:'+c.ai.trip,kind:c.kind,x:c.x,y:c.y+1,z:c.z}))};
  },local);
  console.log('staged',setup.street,setup.length,setup.foot);
  const peer={...setup.standing,x:setup.standing.x+(local?8:2),h:0};
  const tick=()=>bot.send({t:'state',state:peer});
  timer=setInterval(tick,120);
  tick();
  await bot.wait(m=>m.ev?.type==='street',15000);
  // Wait for the stationary peer's pose and for the street to stream in
  // after repositioning. A shot older than 1 s is intentionally stale.
  await page.waitForFunction(peer=>qlog.snapshots.length>=4 &&
    [...__atc.net.remotes.values()].some(r=>Math.hypot(r.x-peer.x,r.z-peer.z)<1),peer);
  if (local) {
    const hits=await page.evaluate(async()=>{
      const {player:p,camera,footCombat:f,combat}=__atc;
      const {shotPath}=await import('/js/foot-trace.js');
      const cam=camera.clone(), shots=[];
      cam.position.set(p.pos.x,p.y+p._cit.headTop*.8,p.pos.z);
      f.arms.equip(3,false);
      for (const c of testQueue.slice(0,2)) {
        const body=c.mesh.userData.carState.body,u=body.material.userData.glassU;
        const seat=u.uCabC.value, targets=[...combat.targets,f.pvp].filter(Boolean);
        for(let i=0;i<10 && !c.driver?.dead;i++) {
          let found,glass;
          aim: for(const dz of [-.02,.08,.16,.28,-.12]) for(const y of [.68,.61,.54,.73,.45,.57,.79]) {
            const point=body.localToWorld(cam.position.clone().set(Math.sign(u.uCabW.value.x)*seat.x,
              seat.y+y,u.uCabB.value.w+dz));
            const d=point.sub(cam.position).normalize();
            const hit=shotPath(f.world,cam.position,d,cam.position,f.arms.gun.range,f.cars(),targets).hit;
            if(hit?.object?.car===c) { found=d; break aim; }
            if(hit?.object===c && hit.pane && (c.panes?.[hit.pane.key]?.hits.length??0)<3) glass??=d;
          }
          found??=glass;
          if(!found) break;
          cam.lookAt(found.add(cam.position));
          f.fire(p,cam,0);
          shots.push([c.ai.trip,f.stats.last?.kind,f.stats.last?.part,c.driver?.hp,
            Object.values(c.panes??{}).map(w=>[w.key,w.hits.length]),u.uCabP.value.x]);
        }
      }
      return shots;
    });
    console.log('FootCombat.fire',JSON.stringify(hits));
    assert.equal(hits.filter(h=>h[3]===0).length,2);
  } else for(const [i,target] of setup.targets.slice(0,2).entries()) {
    const shot={type:'shot',seq:i+1,at:Date.now(),slot:1,start:[peer.x,peer.y+1.3,peer.z],end:[target.x,target.y,target.z],occupant:true};
    const change={type:'change',row:['driver',target.id,i+1,friend.uid,[0]]};
    const parts={type:'change',row:['parts',target.id,i+3,friend.uid,[target.kind,300,0,0]]};
    for(const ev of [shot,change,parts,shot,change]) bot.send({t:'event',ev});
  }
  await page.waitForFunction(()=>qlog.snapshots.filter(f=>f.rows[0][4]===0 && f.rows[1][4]===0).length>=30,null,{timeout:30000});
  await page.waitForTimeout(500);
  const log=await page.evaluate(()=>window.qlog);
  const frames=bot.msgs.filter(m=>m.ev?.type==='street').map(m=>m.ev);
  let rows=0,maxDist=0,maxSpeed=0,stopped=0,missing=0,wrong=0,fright=0;
  for(const ev of frames) {
    const f=readStreet(ev,setup.standing,ev.time);
    const snap=log.snapshots.find(s=>s.time===ev.time);
    if(!snap) continue;
    assert.ok(f,'decodable full street');
    for (const [id,x,z,v,hp,wreck] of snap.rows) {
      const m=f.sets[0].get(f.trips.get(id));
      if(!m || !id) {missing++;continue;}
      rows++;
      maxDist=Math.max(maxDist,Math.hypot(x-m.x,z-m.z));
      maxSpeed=Math.max(maxSpeed,Math.abs(v-m.v));
      if ((m.hp??100)!==hp || (m.impact===-1)!==wreck) wrong++;
      if(hp>0 && Math.abs(m.v)<.15) stopped++;
    }
    const [key,gen,x,z,rush,dir,until]=snap.walker, walker=f.sets[1].get(key);
    if(walker?.fright) {
      fright++;
      assert.equal(walker.gen,gen);
      assert.equal(walker.fright.dir,dir);
      assert.ok(Math.hypot(walker.x-x,walker.z-z)<.008 && Math.abs(walker.arc-rush)<.006 &&
        Math.abs(walker.fright.until-until)<.011);
    }
  }
  const changes=bot.msgs.filter(m=>m.ev?.type==='change').map(m=>m.ev.row);
  const damage=setup.targets.map(({id})=>{
    const row=log.snapshots.at(-1).rows.find(([key])=>'t:'+key===id);
    const sent=changes.filter(r=>r[1]===id);
    const hp=sent.filter(r=>r[0]==='driver').map(r=>r[4][0]);
    const parts=sent.findLast(r=>r[0]==='parts');
    return {id,actual:row[6],expected:local ? (parts?.[4][1]??0)/1000 :
      (setup.targets.slice(0,2).some(t=>t.id===id) ? .3 : 0),hp};
  });
  const result={device,setup,frames:frames.length,rows,missing,wrong,maxDist,maxSpeed,fright,stopped,damage,clocks,
    peak:Math.max(...frames.map(f=>Buffer.byteLength(JSON.stringify(f)))),errors,traffic:log.traffic,peds:log.peds,received:log.received};
  console.log('WebGPU metrics',JSON.stringify({...result,setup:undefined}));
  await writeFile(join(dir,'webgpu.json'),JSON.stringify({result,log,frames:frames.map(f=>({time:f.time,rows:f.rows.filter(r=>r[0]===0 && r[1].startsWith('0,0/8'))}))},null,2));
  assert.ok(rows>=120 && !missing && !wrong && stopped>0);
  assert.ok(maxDist<.008 && maxSpeed<.006);
  assert.ok(fright>0);
  for (const [i,c] of damage.entries()) {
    assert.ok(Math.abs(c.actual-c.expected)<.001 && (i>=2 || c.actual>0));
    assert.deepEqual(c.hp,local && i<2?[0]:[]);
  }
  assert.equal(log.traffic.length,local ? bot.msgs.filter(m=>m.ev?.type==='shot').length : 2);
  assert.deepEqual(log.traffic,log.peds);
  assert.deepEqual(errors,[]);
});
