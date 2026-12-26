import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Directory } from '../src/directory.js';
import { fixture, until } from './social-fixture.mjs';

test('legacy public names migrate once, retaining stable IDs and unique normalized handles',async t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE people(uid TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, rider TEXT UNIQUE);
    INSERT INTO people VALUES('u1','ABC','Jana','r1'),('u2','XYZ','jAnA','r2')`);
  const sql={exec(q,...args) {
    if(q.startsWith('CREATE')) return db.exec(q);
    const s=db.prepare(q);
    return q.startsWith('SELECT') ? {toArray:()=>s.all(...args)} : s.run(...args.map(a => a instanceof ArrayBuffer ? new Uint8Array(a) : a));
  }};
  const one=new Directory(sql);
  assert.equal(one.byName('JANA'),'u1');
  assert.equal(one.byName('jana2'),'u2');
  assert.ok(one.claim('u2','Jana'));
  assert.ok(one.claim('u2','a@b'));
  assert.equal(one.claim('u2','Šimon'),undefined);
  one.suggest('u2','New avatar');
  const digest=await one.digest('LocalTest@gmail.com');
  one.bind('u2',digest);
  const two=new Directory(sql);
  assert.equal(two.byName('ŠIMON'.normalize('NFD')),'u2');
  assert.equal(two.byEmail(await two.digest('localtest@GMAIL.com')),'u2');
  assert.equal(db.prepare('SELECT rider FROM people WHERE uid=?').get('u2').rider,'r2');
});

test('verified email is private, typed handles are unique, rename and deletion keep links consistent',async t=>{
  const w=await fixture(t);
  const a=await w.login('alpha'),b=await w.login('beta');
  async function tab(user) {
    const client=w.socket(await w.pass(user));
    const state=()=>client.msgs.findLast(m=>m.type==='state')?.state;
    await until(state,'login');
    let seq=0;
    async function call(action,data) {
      const n=++seq;
      client.send({n,action,data});
      return client.wait(m=>m.type==='reply'&&m.n===n);
    }
    return {state,client,call};
  }
  const A=await tab(a), B=await tab(b);
  assert.ok(A.state().emailReady && B.state().emailReady);
  assert.ok(!('code' in A.state()));
  const names=await Promise.all([A.call('username',{username:'Jirka'}),B.call('username',{username:'JIRKA'})]);
  assert.equal(names.filter(m=>!!m.error).length,1);
  assert.ok(!(await B.call('username',{username:'Jitka_1'})).error);
  assert.ok((await A.call('request',{query:'Jitka'})).error);
  const missing=await A.call('request',{query:'missing@gmail.com'});
  const request=await A.call('request',{query:'BeTa@Gmail.com'});
  assert.deepEqual(request.value,missing.value);
  assert.ok(request.value.privateRequest);
  await until(()=>B.state().incoming.length===1,'email request');
  assert.equal(A.state().outgoing.length,0);
  assert.equal(B.state().incoming[0].username,A.state().username);
  await A.call('cancelEmail',{query:'beta@gmail.com'});
  await until(()=>!B.state().incoming.length,'withdrawal');
  await A.call('request',{query:'beta@gmail.com'});
  assert.ok(!(await A.call('request',{query:'@JITKA_1'})).error);
  await until(()=>B.state().incoming.length===1,'exact handle');
  await until(()=>A.state().outgoing[0]?.username==='Jitka_1','visible by username');
  assert.equal(B.state().incoming.length,1);
  await B.call('accept',{uid:a.uid});
  await B.call('username',{username:'Jitka_2'});
  await until(()=>A.state().friends[0]?.username==='Jitka_2','rename');
  for(const c of [A,B]) assert.doesNotMatch(JSON.stringify(c.client.msgs),/@gmail|lookup|ticket|email_key/i);
  await w.api('delete',b.session,{uid:b.uid});
  await until(()=>!A.state().friends.length,'delete');
  assert.ok(!(await A.call('username',{username:'JITKA_2'})).error);
});

test('returning account keeps its username, room exposes only public names and older tabs remain usable',async t=>{
  const w=await fixture(t);
  const a=await w.login('first'), b=await w.login('second');
  const {client}=await import('./helpers.js');
  const old=client(w.base.replace('http:','ws:')+'/social',{protocols:['atc-social',await w.pass(a)]});
  t.after(()=>old.ws.terminate());
  const {state}=await old.wait(m=>m.type==='state');
  assert.equal(state.code,state.username);
  const next=w.socket(await w.pass(b));
  await next.wait(m=>m.type==='state');
  next.send({n:1,action:'username',data:{username:'Nela'}});
  await next.wait(m=>m.state?.username==='Nela');
  await w.api('character',b.session,{name:'Nina',look:'1-m03-m03',version:0});
  await w.api('logout',b.session,{uid:b.uid});
  const again=await w.login('second');
  const fresh=w.socket(await w.pass(again));
  assert.equal((await fresh.wait(m=>m.type==='state')).state.username,'Nela');
  fresh.send({n:2,action:'roster',data:{uids:[a.uid]}});
  assert.deepEqual((await fresh.wait(m=>m.n===2)).value,[{uid:a.uid,username:state.username}]);
  old.send({n:1,action:'request',data:{code:'NELA'}});
  assert.equal((await fresh.wait(m=>m.state?.incoming.length)).state.incoming[0].uid,a.uid);
});

test('a recipient can accept a private request directly after signing back in',async t=>{
  const w=await fixture(t);
  const a=await w.login('from'),b=await w.login('to');
  await w.api('logout',b.session,{uid:b.uid});
  const sender=w.socket(await w.pass(a));
  await sender.wait(m=>m.type==='state');
  sender.send({n:1,action:'request',data:{query:'to@gmail.com'}});
  assert.ok((await sender.wait(m=>m.n===1)).value.privateRequest);
  const receiver=w.socket(await w.pass(await w.login('to')));
  const {state}=await receiver.wait(m=>m.type==='state');
  assert.equal(state.incoming[0].uid,a.uid);
  assert.equal(sender.msgs.findLast(m=>m.state).state.friends.length,0);
  receiver.send({n:1,action:'accept',data:{uid:a.uid}});
  const accepted=await sender.wait(m=>m.state?.friends.length);
  assert.equal(accepted.state.friends[0].username,state.username);
  assert.doesNotMatch(JSON.stringify(accepted),/@gmail/i);
});
