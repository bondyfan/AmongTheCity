import test from 'node:test';
import assert from 'node:assert/strict';
import { hostInvite } from '../js/race/invite.js';
import { profiles } from '../js/race/profiles.js';
import { begin } from '../js/race/client.js';
import { saveFinish } from '../js/race/finish.js';
import { DatabaseSync } from 'node:sqlite';
import { setup, results, RETENTION } from '../server-city/races/results.js';
import { START, FINISH } from '../server-city/races/course.js';

const uuid=()=>crypto.randomUUID();
const friend={uid:'second',name:'Petr',online:true};
const invite={id:'this',from:'first',to:friend.uid,name:friend.name,expiresAt:20000};
const match={id:invite.id,role:'host',uid:friend.uid,name:friend.name};
function social(overrides={}) {
  const listeners=new Set(),duels=new Set(),sent=[];
  let state={connected:true,uid:'first',rider:uuid(),friends:[friend],match:null,invite:null,...overrides};
  let now=0;
  const on=set=>fn=>{set.add(fn);return ()=>set.delete(fn);};
  return {
    socialState:()=>state,onSocial:on(listeners),onDuel:on(duels),serverNow:()=>now,
    emit(patch) { state={...state,...patch}; for (const fn of listeners) fn(state); },
    left(id) { for(const fn of duels) fn({type:'left',id}); },
    advance(ms) {now+=ms;this.emit({});},
    async socialAction(action,data) { sent.push([action,data]); return {id:invite.id}; },
    sent,get subscribers(){return listeners.size+duels.size;},
  };
}
const prepare=()=>({name:'Test',personal:Promise.resolve(null),soundtrack:null});
function fixture(t,channel=social(),accept=true) {
  const ends=[],starts=[],times=[];
  const controller=hostInvite(channel,{
    waiting:(_,left)=>times.push(left),ended:value=>ends.push(value),
    accepted:(match,choice)=>{starts.push([match,choice]);return accept;},
  });
  t.after(()=>controller.dispose());
  return {controller,channel,ends,starts,times};
}

test('only the requested host match starts once, even when it arrives before the invite response',async t=>{
  const c=social(),ack=Promise.withResolvers();
  c.socialAction=()=>ack.promise;
  const {controller,starts,times}=fixture(t,c);
  const choice=prepare();
  const sent=controller.send(friend.uid,()=>choice);
  await controller.send(friend.uid,()=>assert.fail('duplicate gesture'));
  c.emit({invite});
  c.emit({match:{...match,id:'old'}});
  c.emit({match:{...match,uid:'third'}});
  c.emit({match:{...match,role:'guest'}});
  c.left('old');
  assert.equal(starts.length,0);
  assert.equal(times.at(-1),20);
  c.emit({invite:null,match});
  c.emit({match});
  assert.equal(starts.length,0);
  ack.resolve({id:invite.id});
  await sent;
  assert.deepEqual(starts,[[match,choice]]);
  controller.dispose();
  assert.equal(c.subscribers,0);
});

test('a late match from a different invitation to this friend cannot start the race',async t=>{
  const c=social(),ack=Promise.withResolvers();
  c.socialAction=()=>ack.promise;
  const {controller,starts}=fixture(t,c);
  const sent=controller.send(friend.uid,prepare);
  c.emit({invite:{...invite,id:'previous'}});
  c.emit({invite:null,match:{...match,id:'previous'}});
  ack.resolve({id:invite.id});
  await sent;
  assert.equal(starts.length,0);
  c.emit({match});
  assert.equal(starts.length,1);
});

for (const reason of ['declined','expiry','cancel','close','disconnect','logout','profile','removed','offline','left']) {
  test('invite ends without starting after '+reason, async t=>{
    const {controller,channel:c,ends,starts}=fixture(t);
    await controller.send(friend.uid,prepare);
    c.emit({invite});
    if (reason==='declined') {
      c.emit({invite:null});
      await new Promise(resolve=>setTimeout(resolve,510));
    }
    if (reason==='expiry') c.advance(invite.expiresAt);
    if (reason==='cancel') controller.cancel();
    if (reason==='close') controller.dispose();
    if (reason==='disconnect') c.emit({connected:false});
    if (reason==='logout') c.emit({uid:null});
    if (reason==='profile') c.emit({rider:uuid()});
    if (reason==='removed') c.emit({friends:[]});
    if (reason==='offline') c.emit({friends:[{...friend,online:false}]});
    if (reason==='left') c.left(invite.id);
    assert.equal(controller.busy,false);
    assert.equal(ends.length,1);
    c.emit({match});
    assert.equal(starts.length,0);
    if (['expiry','cancel','close'].includes(reason))
      assert.deepEqual(c.sent.at(-1),['cancelInvite',{id:invite.id}]);
  });
}

test('late acknowledgement still cancels after dismissal and cannot cross accounts',async t=>{
  for (const changed of [false,true]) {
    const c=social(),ack=Promise.withResolvers();
    const send=c.socialAction;
    c.socialAction=(action,data)=>action==='invite'?ack.promise:send(action,data);
    const {controller}=fixture(t,c);
    const sent=controller.send(friend.uid,prepare);
    controller.dispose();
    if (changed) c.emit({uid:'third'});
    ack.resolve({id:invite.id});
    await sent;
    assert.deepEqual(c.sent,changed ? [] : [['cancelInvite',{id:invite.id}]]);
  }
});

test('no invitation for strangers or offline friends, leave after a refused handoff',async t=>{
  const {controller,channel:c}=fixture(t,social(),false);
  c.emit({friends:[{...friend,online:false}]});
  await controller.send(friend.uid,prepare);
  await controller.send('stranger',prepare);
  assert.equal(c.sent.length,0);
  c.emit({friends:[friend]});
  await controller.send(friend.uid,prepare);
  c.emit({match});
  assert.deepEqual(c.sent.at(-1),['leave',{id:invite.id}]);
});

test('account rider survives browser changes and late connect without claiming a guest',async()=>{
  const shared=uuid(),calls=[];
  async function post(action,data) { calls.push([action,data.rider]); return {ticket:uuid(),runId:uuid()}; }
  for(const guest of [uuid(),uuid()]) {
    const s=social({rider:null,connected:false});
    const p=profiles(s,()=>guest);
    const board=p.board(post), start=p.begin(post);
    s.emit({rider:shared,connected:true});
    await board;
    const {ticket}=await start;
    s.emit({rider:null,connected:false});
    await p.publish(post,'Test',ticket,[]);
    s.emit({uid:null});
    await p.board(post);
    assert.deepEqual(calls.splice(0),[['board',shared],['start',shared],['finish',shared],['board',guest]]);
  }
});

test('one board across browsers and modes, a slower duel preserves the PB and a faster one supplies the replay',async t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const sql={exec(q,...args) {
    if (q.startsWith('CREATE')) return db.exec(q);
    const stmt=db.prepare(q);
    return q.startsWith('SELECT') ? {toArray:()=>stmt.all(...args)} : stmt.run(...args);
  }};
  setup(sql);
  let now=1000;
  const post=async(action,data)=>results(sql,action,data,now);
  const account=uuid();
  const desktop=profiles(social({rider:account}),uuid), phone=profiles(social({rider:account}),uuid);
  const ride=async(p,ms)=>{
    const {ticket}=await p.begin(post);
    now+=ms+100;
    const trace=Array.from({length:101},(_,i)=>[i*ms/100,
      Math.round(START.x*10+(FINISH.x-START.x)*i/10),
      Math.round(START.z*10+(FINISH.z-START.z)*i/10),2210,0]);
    return p.publish(post,'Test',ticket,trace);
  };
  const first=await ride(desktop,120000);
  const slower=await ride(phone,132000);
  assert.equal(slower.best.id,first.runId);
  const faster=await ride(phone,98000);
  const {best,finisherCount}=await desktop.board(post);
  assert.equal(finisherCount,1);
  assert.equal(best.id,faster.runId);
  assert.equal((await post('replay',{id:best.id})).ms,98000);
  now+=RETENTION+1;
  assert.equal((await phone.board(post)).best,null);
});

test('a change during board load, start or between start and finish never reassigns data',async()=>{
  const c=social(),p=profiles(c,uuid),begin=Promise.withResolvers(),seen=[];
  const post=async action=>{seen.push(action);return begin.promise;};
  const board=p.board(post), start=p.begin(post);
  await Promise.resolve();
  c.emit({uid:'next',rider:uuid()});
  begin.resolve({ticket:uuid()});
  await assert.rejects(board,/Účet/);
  await assert.rejects(start,/Účet/);
  const {ticket}=await p.begin(post);
  p.select();
  c.emit({uid:null,rider:null});
  await assert.rejects(p.publish(post,'Test',ticket,[]),/Účet/);
  await assert.rejects(p.begin(post),/Účet/);
  assert.deepEqual(seen,['board','start','start']);
});

test('a signed-in player without a private rider can read public times but never races as the local guest',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const c=social({rider:null,connected:false}),p=profiles(c,()=>assert.fail('guest profile used'));
  const board=p.board(async()=>({top:[],best:{id:uuid()}}));
  const start=p.begin(()=>assert.fail('ticket requested'));
  t.mock.timers.tick(2500);
  assert.equal((await board).best,null);
  await assert.rejects(start,/trénink/);
  assert.equal(c.subscribers,1);
});

test('one verified finish callback even if the request and a failing notification are retried',async t=>{
  const ticket=uuid(),runId=uuid(),attempts=[];
  t.mock.method(globalThis,'fetch',async(url,{body})=>{
    attempts.push(JSON.parse(body));
    if (url.endsWith('start')) return Response.json({ticket});
    if (attempts.length===2) throw TypeError('offline');
    return Response.json({runId});
  });
  let retry,success=0,saved=0;
  const display={message(_,fn){ if (fn) retry=fn; },success(){success++;}};
  const result=await begin();
  await saveFinish(display,'Test',result.ticket,[],r=>{
    assert.equal(r.runId,runId);
    saved++;
    throw Error('socket lost');
  });
  await Promise.all([retry(),retry()]);
  await retry();
  assert.equal(saved,1);
  assert.equal(success,1);
  assert.equal(attempts.length,3);
  assert.equal(attempts[0].rider,attempts[2].rider);
  assert.deepEqual(attempts[1],attempts[2]);
});
