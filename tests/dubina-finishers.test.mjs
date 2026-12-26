import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { START, FINISH } from '../server-city/races/course.js';
import { setup, results, prune, RETENTION } from '../server-city/races/results.js';

function fixture(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const sql={exec(q,...args) {
    if (q.startsWith('CREATE')) return db.exec(q);
    const stmt=db.prepare(q);
    return q.startsWith('SELECT') ? {toArray:()=>stmt.all(...args)} : stmt.run(...args);
  }};
  setup(sql);
  const trace=Array.from({length:101},(_,i)=>[i*1000,
    Math.round(10*START.x+(FINISH.x-START.x)*i/10),
    Math.round(10*START.z+(FINISH.z-START.z)*i/10),2210,0]);
  const start=(rider,now)=>results(sql,'start',{rider},now-105000).ticket;
  const finish=(rider,now,name='Eva')=>{
    const input={rider,name,ticket:start(rider,now),trace};
    return ()=>results(sql,'finish',input,now);
  };
  const viewer=crypto.randomUUID();
  const board=now=>results(sql,'board',{rider:viewer},now);
  return {sql,start,finish,board};
}

test('only accepted runs count, once per rider, even beyond the first 20',t=>{
  const {sql,start,finish,board}=fixture(t);
  const now=300000, rider=crypto.randomUUID(), ticket=start(rider,now);
  assert.equal(results(sql,'finish',{rider,name:'Eva',ticket,trace:[]},now).error,422);
  assert.equal(board(now).finisherCount,0);
  const retry=finish(rider,now);
  assert.equal(retry().finisherCount,1);
  assert.equal(retry().finisherCount,1);
  assert.equal(finish(rider,now+1,'Petr')().finisherCount,1);
  for (let i=0;i<24;i++) assert.equal(finish(crypto.randomUUID(),now+2)().finisherCount,i+2);
  const result=board(now+2);
  assert.equal(result.finisherCount,25);
  assert.equal(result.top.length,20);
  assert.equal(result.best,null);
  assert.equal(JSON.stringify(result).includes(rider),false);
  assert.deepEqual(Object.keys(result.top[0]).sort(),['id','ms','name']);
});

test('inclusive 30-day cutoff also applies before cleanup and across repeat finishes',t=>{
  const {sql,finish,board}=fixture(t);
  assert.equal(RETENTION,30*24*3600000);
  const rider=crypto.randomUUID(), now=300000;
  finish(rider,now)();
  finish(crypto.randomUUID(),now+1)();
  finish(rider,now+2)();
  const end=now+RETENTION;
  assert.deepEqual([0,1,2,3].map(d=>board(end+d).finisherCount),[2,2,1,0]);
  prune(sql,end+3);
  assert.equal(board(end+3).finisherCount,0);
});
