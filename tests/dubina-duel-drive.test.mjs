import test from 'node:test';
import assert from 'node:assert/strict';
import { START, FINISH, validTrace } from '../server-city/races/course.js';
import { liveDuel } from '../js/race/duel.js';
import { liveStream } from '../js/race/duel-stream.js';
import { duelResult } from '../js/race/duel-result.js';
import { begin } from '../js/race/client.js';
import { saveFinish } from '../js/race/finish.js';
import { ghostField, spectate } from '../js/race/ghosts.js';
import { drivingClock, personalRecord, sample, record } from '../js/race/timing.js';
import { duelTiming } from '../js/race/start-timing.js';
import { radarMarks } from '../js/race/radar.js';

const car={...START,y:220};
const match={id:'match',name:'Zuzka',uid:'peer',role:'host'};
const runId=crypto.randomUUID(), peerId=crypto.randomUUID();
const GO=1760000000000;
function setup() {
  const commands=[],sent=[],network=new Set(),users=new Set();
  let state={uid:'driver',connected:true,match},now=GO-6900;
  const subscribe=set=>fn=>{set.add(fn);return ()=>set.delete(fn);};
  const duel=liveDuel(match,{
    serverNow:()=>now,socialState:()=>state,onSocial:subscribe(users),onDuel:subscribe(network),
    socialAction:async(action,data)=>{commands.push({action,...data});},
    sendPose:(id,row)=>sent.push({id,now,row}),
  });
  const emit=event=>network.forEach(fn=>fn({id:match.id,...event}));
  const at=t=>{now=GO+50+t;};
  function launch() {
    duel.prepare();
    emit({type:'go',goAt:GO});
    at(0);
    assert.ok(duel.start(car));
  }
  return {duel,commands,sent,emit,at,launch,
    set:s=>{state=s; users.forEach(fn=>fn(s));},
    listeners:()=>network.size+users.size};
}

test('Live grid needs readiness, one shared GO and a current match',()=>{
  const {duel,commands,sent,emit,at}=setup();
  emit({type:'go',goAt:GO});
  assert.equal(duel.remaining,null);
  duel.prepare(); duel.prepare();
  assert.deepEqual(commands,[{action:'ready',id:match.id,leadMs:5900}]);
  emit({type:'go',id:'previous',goAt:GO});
  assert.equal(duel.start(car),false);
  emit({type:'go',goAt:GO});
  emit({type:'go',goAt:GO+8000});
  at(-42); // Even a clock running 8 ms ahead must keep the driver locked.
  assert.equal(duel.start(car),false);
  at(-1);
  assert.equal(duel.start(car),false);
  assert.equal(sent.length,0);
  at(11);
  assert.ok(duel.start(car));
  assert.equal(duel.start(car),false);
  assert.deepEqual(sent[0].row,sample(car,0));
});

test('Server deadline holds across display rates, latency, no sound and a skipped beat',()=>{
  for (const hz of [15,30,60,144]) for (const audio of [true,false]) {
    const calls=[],visual=[];
    const clock=duelTiming({cue:(beat,at)=>calls.push([beat,at]),begin(){},through(){},stop(){}});
    for (let frame=0;frame<6*hz;frame++) {
      const now=frame*1000/hz, left=5387-now;
      if (left<2300 && left>1100) continue;
      const ctx=audio ? {currentTime:now/1000+1,outputLatency:.045} : null;
      const view=clock(now,left,ctx,true);
      if (view.changed) visual.push(view.beat);
      if (!view.beat && view.beat!==null) {
        assert.ok(left<=0 && left>=-1000/hz);
        break;
      }
    }
    assert.deepEqual(visual,[3,2,1,0]);
    assert.deepEqual(calls.map(c=>c[0]),audio?[3,1,0]:[]);
    for (const [beat,at] of calls) assert.ok(Math.abs(at+beat-6.342)<.001);
  }
});

test('Late GO, lost connection, interrupted preparation or changed account never start locally',()=>{
  for (const why of ['late','stalled','left','timeout','cancel','account']) {
    const {duel,commands,sent,emit,at,listeners,set}=setup();
    duel.prepare();
    if (why==='late') at(-100);
    if (why!=='timeout') emit({type:'go',goAt:GO});
    if (why==='left') emit({type:'left',uid:match.uid});
    if (why==='account') set({connected:true,uid:'next',match});
    if (why==='cancel') duel.close();
    at(why==='timeout'?91000:why==='stalled'?330:0);
    assert.equal(duel.start(car),false);
    assert.equal(sent.length,0);
    assert.equal(listeners(),0);
    assert.ok(commands.filter(c=>c.action==='leave').length<=1);
  }
});

test('Display queue accepts reordering and wrapped yaw, never extrapolates or rewinds',()=>{
  const feed=liveStream(match.name);
  for (const r of [[100,0,0,0],[-1,0,0,0,0],[10,NaN,0,0,0],[0,0,0,0,3143]]) feed.push(r);
  assert.equal(feed.at(100),null);
  feed.push([0,0,0,2210,3100]);
  feed.push([200,20,0,2210,-3100]);
  feed.push([100,10,0,2210,3141]);
  feed.push([100,9999,0,2210,0]);
  const first=feed.at(200);
  assert.ok(first.pose.heading>3 && first.pose.x<1);
  assert.equal(first.run,undefined);
  let prior=first.ms;
  for (let t=215;t<2100;t+=15) {
    if (t===380) feed.push([50,999,1,1,0]);
    const g=feed.at(t);
    assert.ok(g.ms>=prior && g.ms<=200 && g.pose.x<=2);
    prior=g.ms;
  }
  const [mark]=radarMarks([first],{ox:0,oz:0,c:1,s:0,k:1},90,10,8);
  assert.ok(mark.live && !mark.personal);
  assert.equal(mark.metres,2);
});

test('Delayed peer samples never set player time. A local freeze ends the duel, not the measured ride',()=>{
  const {duel,at,emit,launch,sent,commands}=setup();
  launch();
  at(3000);
  emit({type:'pose',sample:sample(car,2800),id:'old'});
  emit({type:'pose',sample:sample(car,7000)});
  assert.equal(duel.opponent(3000),null);
  emit({type:'pose',sample:sample(car,600)});
  assert.equal(duel.opponent(3000).ms,600);
  at(5100);
  assert.equal(duel.opponent(5100),null);
  const clock=drivingClock();
  clock.advance(5.1);
  at(11200);
  duel.drive(car,clock.advance(.05));
  assert.match(duel.reason,/rozešly/);
  assert.equal(clock.advance(.05),5200);
  assert.equal(sent.length,1);
  assert.equal(commands.at(-1).action,'leave');
});

test('A valid local trace survives either finish order, ties and slower PB attempts at 20–144 Hz',()=>{
  for (const [hz,other,best] of [[20,95000,100000],[30,85000,82000],[60,90000,85000],[144,85000,100000]]) {
    const {duel,sent,commands,at,emit,launch,listeners}=setup();
    launch();
    const clock=drivingClock(),pb=personalRecord(),trace=[sample(car,0)];
    pb.offer({ms:best});
    const peerFinish={type:'finish',uid:match.uid,ms:other,runId:peerId};
    for (let i=1;i<=hz*91;i++) {
      const ms=clock.advance(1/hz), k=ms/90000;
      const p={...car,x:START.x+(FINISH.x-START.x)*k,z:START.z+(FINISH.z-START.z)*k};
      at(ms);
      if (i%10===0) emit({type:'pose',sample:sample(car,ms)});
      if (ms===other) emit(peerFinish);
      duel.drive(p,ms);
      duel.tick();
      if (record(trace,p,ms)) break;
    }
    assert.ok(validTrace(trace));
    const ms=trace.at(-1)[0];
    for (let n=1;n<sent.length;n++) assert.ok(sent[n].now-sent[n-1].now>=1000/12);
    assert.ok(sent.length>600);
    const confirm=duel.finish(ms);
    assert.equal(duel.finish(ms),undefined);
    assert.equal(pb.offer({ms,trace}),best>ms);
    assert.equal(pb.best.ms,Math.min(best,ms));
    confirm({runId}); confirm({runId});
    assert.deepEqual(commands.filter(c=>c.action==='finish'),[{action:'finish',id:match.id,ms,runId}]);
    emit({type:'finish',uid:'driver',ms,runId:peerId});
    emit({type:'finish',uid:'driver',ms:ms-1,runId});
    assert.equal(duel.mine,undefined);
    emit({type:'finish',uid:'driver',ms,runId});
    at(Math.max(ms,other));
    emit(hz===60?{...peerFinish,ms}:peerFinish);
    assert.equal(duel.mine,ms);
    assert.equal(duel.theirs,hz===60?ms:other);
    assert.equal(listeners(),0);
  }
});

test('After crossing, switch between the original PB and the live driver, freeze the local result',()=>{
  const {duel,at,emit,launch}=setup();
  launch();
  const clock=drivingClock(), ms=clock.advance(90);
  at(ms);
  emit({type:'pose',sample:sample(car,ms)});
  const best={ms:98000,trace:[sample(car,0),sample(car,98000)]};
  const ghosts=ghostField('Zuzka',null)(ms,best,true);
  const watch=spectate([duel.opponent(ms),...ghosts],clock,ms,duel);
  duel.finish(ms)({runId});
  emit({type:'finish',uid:'driver',ms,runId});
  watch.switchView();
  assert.equal(watch.current.run,best);
  watch.switchView();
  at(ms+100);
  emit({type:'pose',sample:sample({...car,x:12},ms+100)});
  watch.advance(.1);
  assert.ok(watch.current.live && watch.current.pose.x>car.x);
  emit({type:'finish',uid:'peer',ms:ms+100,runId:peerId});
  watch.advance(.05);
  assert.equal(watch.current,undefined);
  assert.equal(duel.mine,ms);
});

test('DNF, offline, timeout, reset and slow upload isolate the next attempt',()=>{
  for (const why of ['left','disconnect','timeout','restart','upload']) {
    const {duel,commands,at,emit,launch,listeners,set}=setup();
    launch();
    at(85000);
    emit({type:'pose',sample:sample(car,85000)});
    const late=duel.finish(85000);
    if (why==='left') emit({type:'left',uid:match.uid});
    if (why==='disconnect') set({uid:'driver',connected:false});
    if (why==='restart') duel.close();
    if (why==='timeout') at(101000);
    if (why==='upload') at(111000);
    duel.tick();
    late({runId});
    duel.close();
    assert.equal(listeners(),0);
    assert.equal(duel.mine,undefined);
    assert.equal(duel.theirs,undefined);
    assert.ok(!commands.some(c=>c.action==='finish'));
    assert.ok(commands.filter(c=>c.action==='leave').length<=1);
  }
});

test('Results wait for both receipts, distinguish a 1 ms win from a tie and allow leaving',t=>{
  globalThis.document={createElement:()=>({
    hidden:false,append(...children){this.children=children;},setAttribute(){},
    addEventListener(type,fn){this[type]=fn;},
  })};
  t.after(()=>delete globalThis.document);
  for (const delta of [0,1,-1,null]) {
    const {duel,launch,emit,at,listeners}=setup();
    launch();
    at(91000);
    const confirm=duel.finish(90000);
    const body={prepend(node){this.box=node;}};
    const update=duelResult(body,duel);
    const [status,peer,leave]=body.box.children;
    if (delta!==null) emit({type:'finish',uid:'peer',ms:90000+delta,runId:peerId});
    update();
    assert.match(status.textContent,/Čekám/);
    assert.ok(!leave.hidden && peer.textContent.startsWith(match.name));
    if (delta===null) leave.click();
    confirm({runId});
    emit({type:'finish',uid:'driver',ms:90000,runId});
    update();
    assert.equal(status.textContent,delta===null?'Čekání ukončeno. Duel nemá výsledek.':
      delta===0?'Remíza':delta===1?'Výhra o 1 ms':'Prohra o 1 ms');
    assert.equal(listeners(),0);
    assert.ok(leave.hidden);
  }
});

test('saveFinish sends the local trace once even if a restart precedes the upload response',async t=>{
  const writes=[],done=[];
  let release;
  const delayed=new Promise(resolve=>{release=resolve;});
  t.mock.method(globalThis,'fetch',async(url,{body})=>{
    if (url.endsWith('/start')) return Response.json({ticket:crypto.randomUUID()});
    assert.ok(url.endsWith('/finish'));
    writes.push(JSON.parse(body));
    if (writes.length===1) await delayed;
    return Response.json({runId:writes.length===1 ? runId : peerId});
  });
  const {duel,launch,emit,at,commands}=setup();
  launch();
  const {ticket}=await begin();
  const trace=[sample(car,0)];
  for (let ms=200;ms<=90000;ms+=200) {
    const k=ms/90000;
    if (record(trace,{...car,x:START.x+(FINISH.x-START.x)*k,z:START.z+(FINISH.z-START.z)*k},ms)) break;
  }
  assert.ok(validTrace(trace));
  at(90000);
  emit({type:'pose',sample:sample(car,89900)});
  const display={message(){},success:response=>done.push(response.runId)};
  const pending=saveFinish(display,'Sam',ticket,trace,duel.finish(trace.at(-1)[0]));
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0].trace,trace);
  duel.close();
  const next=await begin();
  assert.notEqual(next.ticket,ticket);
  release();
  await pending;
  assert.deepEqual(done,[runId]);
  assert.deepEqual(commands.map(c=>c.action),['ready','leave']);
  assert.equal(writes.length,1);
});
