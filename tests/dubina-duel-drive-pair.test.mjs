import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { liveDuel } from '../js/race/duel.js';
import { drivingClock, record, sample } from '../js/race/timing.js';
import { Duels } from '../server-city/worker/src/duel.js';
import { START, FINISH } from '../server-city/races/course.js';
import { results, setup } from '../server-city/races/results.js';

// Two independent clients against the actual duel dispatcher and ranking
// logic. The socket endpoints, RPC and database all stay in this process.
test('Two consenting drivers, independent clocks, slower finisher improves a PB, old faster PB survives',async t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const sql={exec(q,...args) {
    if (q.startsWith('CREATE')) return db.exec(q);
    const statement=db.prepare(q);
    if (!q.startsWith('SELECT')) return statement.run(...args);
    const rows=statement.all(...args);
    rows.toArray=()=>rows;
    return rows;
  }};
  db.exec('CREATE TABLE duels (id TEXT PRIMARY KEY,data TEXT)');
  setup(sql);
  let now=1760000000000;
  t.mock.method(Date,'now',()=>now);
  const clients=new Map(),calls=[];
  function seat(uid,frame,duration) {
    const p={uid,sid:uid+'-test',rider:crypto.randomUUID(),frame,duration,
      clock:drivingClock(),trace:[sample({...START,y:220},0)],received:0,
      name:'Sam',serializeAttachment(){}};
    clients.set(uid,p);
    return p;
  }
  const a=seat('first',20,87000),b=seat('second',40,91000);
  const board={ownedFinish(rider,id,ms,goAt){
    return !!db.prepare('SELECT id FROM runs WHERE rider=? AND id=? AND ms=? AND created>=?')
      .get(rider,id,ms,goAt+ms-250);
  }};
  const network=new Duels({
    sql,ctx:{storage:{setAlarm(){},deleteAlarm(){}}},env:{RACES:{getByName:()=>board}},
    friends:()=>true,person:uid=>clients.get(uid),sockets:uid=>[clients.get(uid)],active:p=>p,
    send(p,event){if (event.type==='pose') p.received++; p.receive?.(event);},
    refresh(uid){const p=clients.get(uid);p.check?.(p.read());},
  });
  function position(ms,duration) {
    const k=ms/duration;
    return {...START,y:220,x:START.x+(FINISH.x-START.x)*k,z:START.z+(FINISH.z-START.z)*k};
  }
  const {id}=network.invite(a,b.uid);
  await network.action(b,b,'acceptInvite',{id});
  for (const p of clients.values()) {
    const {uid,name,rider}=p;
    const prev=p===a?81000:102000;
    const trace=[sample({...START,y:220},0)];
    for (let ms=200;ms<=prev;ms+=200) if (record(trace,position(ms,prev),ms)) break;
    const start=results(sql,'start',{rider},now-prev-2000);
    p.old=results(sql,'finish',{...start,name,rider,trace},now-500).runId;
    p.ticket=results(sql,'start',{rider},now).ticket;
    p.read=()=>({uid,rider,connected:true,...network.view(p)});
    p.duel=liveDuel(p.read().match,{
      socialState:p.read,serverNow:()=>now,
      onDuel:fn=>{p.receive=fn;return ()=>{p.receive=null;};},
      onSocial:fn=>{p.check=fn;return ()=>{p.check=null;};},
      sendPose:(id,sample)=>network.pose(p,{id,sample}),
      socialAction(action,data){
        const reply=network.action(p,p,action,data);
        calls.push(reply);
        return reply;
      },
    });
  }
  a.duel.prepare();
  now+=7500;
  assert.equal(a.duel.remaining,null);
  assert.equal(a.duel.start(START),false);
  b.duel.prepare();
  assert.equal(a.duel.remaining,b.duel.remaining);
  now+=a.duel.remaining;
  for (const p of clients.values()) assert.ok(p.duel.start({...START,y:220}));
  const epoch=now;
  for (;now<epoch+95000;now+=20) {
    for (const p of clients.values()) {
      if (p.finished || (now-epoch)%p.frame) continue;
      const ms=p.clock.advance(p.frame/1000);
      const car=position(ms,p.duration);
      p.duel.drive(car,ms);
      p.duel.tick();
      if (ms===5000) assert.ok(p.duel.opponent(ms)?.live);
      if (!record(p.trace,car,ms)) continue;
      const confirm=p.duel.finish(ms);
      const {ticket,trace,rider,name}=p;
      const result=results(sql,'finish',{ticket,trace,rider,name},now);
      assert.ok(result.runId);
      p.finished=ms;
      p.id=result.runId;
      // The faster driver receives their upload response last.
      if (p===a) p.confirm=()=>confirm(result);
      else {confirm(result);await Promise.all(calls);a.confirm();}
    }
    if (a.finished && b.finished) break;
  }
  await Promise.all(calls);
  for (const p of clients.values()) {
    assert.ok(p.received>700);
    assert.equal(p.duel.mine,p.finished);
    assert.equal(p.duel.theirs,p===a?b.finished:a.finished);
    assert.equal(p.receive,null);
    assert.equal(p.check,null);
    assert.equal(p.read().match,null);
    const ranking=results(sql,'board',{rider:p.rider},now);
    assert.equal(ranking.top.length,2);
    assert.equal(ranking.best.id,p===a?p.old:p.id);
    assert.deepEqual(results(sql,'replay',{id:p.id},now).trace,p.trace);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM runs').get().n,4);
});
