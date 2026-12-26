import { test } from 'node:test';
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { fixture, trace, until } from './social-fixture.mjs';
import { sleep } from './helpers.js';
import { liveDuel } from '../../../js/race/duel.js';
import { START, validTrace } from '../../races/course.js';

// Two independent ESM instances of the actual channel, account and race
// clients. Replace the browser's cookie routing and transport destinations
// only. Public endpoints cannot receive any requests from this harness.
async function clients(t,w,users) {
  const savedFetch = globalThis.fetch;
  const sockets = [];
  const hooks = registerHooks({
    resolve(spec,ctx,next) {
      const resolved = next(spec,ctx);
      const tab = ctx.parentURL && new URL(ctx.parentURL).searchParams.get('tab');
      if (tab && /\/(account|channel|client)\.js$/.test(resolved.url))
        return {...resolved,url:resolved.url+'?tab='+tab};
      return resolved;
    },
  });
  const accounts = [];
  for (const [i,user] of users.entries()) {
    const acc = await import('../../../js/account.js?tab='+i);
    accounts.push(acc);
  }
  globalThis.fetch = async (url, opts) => {
    if (typeof url === 'string' && url.startsWith('/account/')) {
      const data = JSON.parse(opts.body);
      const session = users.find(u=>u.uid===data.uid)?.session;
      assert.ok(session);
      return w.post(url.split('/').pop(),session,data);
    }
    const target = new URL(url);
    assert.ok(/^\/dubina-v1\/(start|finish|board|replay)$/.test(target.pathname));
    const input = JSON.parse(opts.body);
    for (const u of users) assert.ok(!opts.body.includes(u.uid) && !opts.body.includes(u.session));
    assert.deepEqual(Object.keys(input).sort(),({
      start:['rider'],board:['rider'],replay:['id'],finish:['name','rider','ticket','trace'],
    })[target.pathname.split('/').pop()]);
    return savedFetch(w.base+target.pathname,opts);
  };
  globalThis.window = new EventTarget();
  globalThis.WebSocket = class extends WebSocket {
    constructor(url,protocols) {
      assert.equal(new URL(url).pathname,'/social');
      super(w.base.replace('http:','ws:')+'/social',protocols);
      sockets.push(this);
    }
  };
  t.after(async()=>{
    window.dispatchEvent(new Event('pagehide'));
    for (const ws of sockets) ws.terminate();
    for (const acc of accounts) if (acc.account()) await acc.request('logout').catch(()=>{});
    hooks.deregister();
    globalThis.fetch = savedFetch;
  });
  const tabs=[];
  for (const [i,user] of users.entries()) {
    const account=accounts[i];
    const channel=await import('../../../js/social/channel.js?tab='+i);
    const race=await import('../../../js/race/client.js?tab='+i);
    const {saveFinish}=await import('../../../js/race/finish.js?tab='+i);
    const events=[];
    channel.onDuel(e=>events.push(e));
    const {socialState:state,socialAction:act} = channel;
    assert.equal(state().uid,null);
    await account.request('profile',{uid:user.uid});
    await until(()=>state().connected,'connect '+i);
    assert.equal(state().uid,user.uid);
    assert.equal(race.raceProfile().rider,state().rider);
    tabs.push({channel,state,act,account,race,saveFinish,events,ws:sockets.at(-1)});
  }
  return tabs;
}

test('two actual channels, mutual consent, synchronized race and shared PB/replay', {timeout:140000}, async t=>{
  const w = await fixture(t);
  const a = await w.login('host'), b = await w.login('guest');
  const [A,B] = await clients(t,w,[a,b]);
  const c = await w.login('outsider');
  const C = w.socket(await w.pass(c));
  await C.wait(m=>m.type==='state');
  assert.notEqual(A.state().rider,B.state().rider);
  await assert.rejects(A.act('request',{uid:a.uid}));
  await assert.rejects(A.act('best',{uid:b.uid}));
  await assert.rejects(A.act('invite',{uid:b.uid}));
  await A.act('request',{query:B.state().username.toLowerCase()});
  await until(()=>B.state().incoming.length,'request');
  assert.deepEqual(Object.keys(B.state().incoming[0]).sort(),['name','online','uid','username']);
  await assert.rejects(A.act('accept',{uid:b.uid}));
  await assert.rejects(B.act('request',{uid:a.uid}));
  C.send({n:1,action:'accept',data:{uid:a.uid},from:b.uid});
  assert.ok((await C.wait(m=>m.n===1)).error);
  assert.equal(A.state().friends.length,0);
  B.ws.close();
  await until(()=>!B.state().connected,'close guest');
  await until(()=>B.state().connected && B.state().incoming.length===1,'restore queue');
  await B.act('accept',{uid:a.uid});
  await until(()=>A.state().friends[0]?.online,'mutual');
  assert.equal(B.state().friends[0].uid,a.uid);
  const extra=w.socket(await w.pass(a));
  await extra.wait(m=>m.type==='state');
  const invite=async()=>{
    await A.act('invite',{uid:b.uid});
    await until(()=>B.state().invite,'invited');
    const id=B.state().invite.id;
    await B.act('acceptInvite',{id});
    await until(()=>A.state().match?.id===id,'matched');
    return id;
  };
  const old=await invite();
  await B.act('leave',{id:old});
  await until(()=>!A.state().match,'leave');
  assert.equal(A.events.at(-1).type,'left');
  await sleep(1100);
  const id=await invite();
  assert.equal(A.state().match.role,'host');
  assert.equal(B.state().match.role,'guest');
  const ready={action:'ready',n:2,data:{id,leadMs:3500}};
  extra.send(ready); C.send(ready);
  for (const tab of [extra,C]) assert.ok((await tab.wait(m=>m.n===2)).error);
  await assert.rejects(A.act('ready',{id:old,leadMs:3500}));
  const raceA=liveDuel(A.state().match,A.channel), raceB=liveDuel(B.state().match,B.channel);
  const startA=await A.race.begin(), startB=await B.race.begin(), slower=await B.race.begin();
  // Fill the local board only after the duel, so we can also check an
  // offline friend's PB when the public page no longer contains that run.
  const post=async(action,input)=>{
    const response=await fetch(w.base+'/dubina-v1/'+action,{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    assert.equal(response.status,200);
    return response.json();
  };
  const others=[];
  for (let i=0;i<20;i++) {
    const rider=crypto.randomUUID();
    const {ticket}=await post('start',{rider});
    others.push({rider,ticket});
  }
  raceA.prepare();
  await sleep(250);
  assert.equal(raceB.remaining,null);
  raceB.prepare();
  await until(()=>raceA.remaining!=null && raceB.remaining!=null,'both ready');
  const go=A.events.at(-1).goAt;
  assert.equal(go,B.events.at(-1).goAt);
  assert.ok(go>Date.now()+3500);
  await assert.rejects(A.act('finish',{id,ms:60000,runId:crypto.randomUUID()}));
  assert.equal(raceA.start({...START,y:221}),false);
  console.log('Both authenticated drivers received the same future GO');
  await until(()=>raceA.remaining<=0 && raceB.remaining<=0,'go',42000);
  const car={...START,y:221};
  assert.ok(raceA.start(car) && raceB.start(car));
  await until(()=>raceA.opponent(0) && raceB.opponent(0),'two way pose');
  await sleep(120);
  A.channel.sendPose(id,[100,119999,0,100,0]);
  const poses=B.events.filter(e=>e.type==='pose').length;
  await sleep(150);
  assert.equal(B.events.filter(e=>e.type==='pose').length,poses);
  const first=trace(60000), second=trace(62000);
  assert.ok(validTrace(first) && validTrace(second));
  // Synthetic course positions in real time. Never feed an opponent's
  // visual samples into either driver's trace.
  for (let ms=500;ms<60000;ms+=500) {
    await sleep(Math.max(0,go+ms-Date.now()));
    for (const [duel,rows] of [[raceA,first],[raceB,second]]) {
      const [,x,z]=rows[Math.floor(ms/200)];
      duel.drive({...car,x:x/10,z:z/10},ms);
      duel.tick();
      assert.equal(duel.closed,false,duel.reason);
    }
  }
  const save = async(tab,ticket,rows,duel,name)=>{
    const callback = duel.finish(rows.at(-1)[0]);
    let response, count=0;
    await tab.saveFinish({success:r=>response=r,message:()=>{}},name,ticket,rows,
      r=>{count++;callback(r);});
    assert.equal(count,1);
    return response;
  };
  await sleep(Math.max(0,go+60050-Date.now()));
  const savedA=await save(A,startA.ticket,first,raceA,'Adam');
  await until(()=>raceB.theirs===60000,'first finish');
  await assert.rejects(B.act('finish',{id,ms:60000,runId:savedA.runId}));
  await assert.rejects(B.act('finish',{id,ms:60000,runId:crypto.randomUUID()}));
  await sleep(Math.max(0,go+62050-Date.now()));
  const savedB=await save(B,startB.ticket,second,raceB,'Barbora');
  await until(()=>raceB.mine && raceA.theirs,'both finishes');
  assert.deepEqual([raceA.mine,raceB.mine,raceA.theirs,raceB.theirs],[60000,62000,62000,60000]);
  assert.equal(savedB.best.id,savedB.runId);
  assert.equal(savedB.best.rank,2);
  assert.equal(A.state().match,null);
  const slowerResult=await B.race.publish('Barbora',slower.ticket,trace(64000));
  assert.notEqual(slowerResult.runId,savedB.runId);
  assert.equal(slowerResult.best.id,savedB.runId);
  await B.account.request('logout');
  await until(()=>!A.state().friends[0].online,'offline');
  for (const entry of others) await post('finish',{...entry,name:'Test',trace:first});
  const board=await A.race.leaderboard();
  assert.equal(board.top.length,20);
  assert.equal(board.finisherCount,22);
  assert.ok(!board.top.some(run=>run.id===savedB.runId));
  const {best}=await A.act('best',{uid:b.uid});
  assert.deepEqual(best,{id:savedB.runId,ms:62000,name:'Barbora'});
  assert.deepEqual((await A.race.replay(best.id)).trace,second);
  await A.act('remove',{uid:b.uid});
  await assert.rejects(A.act('best',{uid:b.uid}));
  assert.equal(A.state().friends.length,0);
  assert.ok(!JSON.stringify(C.msgs).includes(id));
  assert.ok(!JSON.stringify(C.msgs).includes(A.state().rider));
  assert.ok(!JSON.stringify(C.msgs).includes(a.session));
  const reconnected=await w.login('guest');
  const again=w.socket(await w.pass(reconnected));
  assert.deepEqual((await again.wait(m=>m.type==='state')).state.friends,[]);
  await A.account.request('logout');
  console.log('Valid 60 s and 62 s finishes, 64 s retry preserved losing PB, offline replay identical');
});
