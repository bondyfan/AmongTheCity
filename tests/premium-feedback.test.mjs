import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { FeedbackBoard, feedbackCommand } from '../server-city/worker/src/feedback.js';

const post = {op:'create',category:'idea',title:'Vlak na letiště',description:'Dostat se tam i bez auta.'};
const list = {op:'list'};

function board(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sql = { exec(query,...args) {
    if (query.startsWith('CREATE')) return db.exec(query);
    const statement = db.prepare(query);
    if (!query.startsWith('SELECT')) return statement.run(...args);
    return {one:()=>statement.get(...args),toArray:()=>statement.all(...args)};
  }};
  const store = new FeedbackBoard({sql, transactionSync(fn) {
    db.exec('BEGIN');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }});
  return (uid,data) => store.run(uid,feedbackCommand(data));
}

test('feedback command accepts only public fields and normalizes user text', () => {
  assert.deepEqual(feedbackCommand({...post, uid:'other', adminEnabled:true, votes:42,
    title:'   Vlak    na  letiště  ', description:'Dostat se tam\ni bez auta.'}),{...post,filter:'all'});
  for (const bad of [{title:' '},{title:'\u200btest'},{description:'x＠example.org'},
      {description:'p'+'1'.repeat(32)}, {category:'unknown'}, {description:'a'.repeat(601)},
      {op:'setVotes'}, {op:'list',page:-1}, {op:'list',filter:'bad'}])
    assert.equal(feedbackCommand({...post,...bad}),null);
});

test('one-minute cooldown and five posts per rolling day, without charging a retry', t => {
  const run = board(t);
  t.mock.timers.enable({apis:['Date'],now:1000000000});
  for (let i=0;i<5;i++) {
    const next = {...post,title:'Vlak '+i};
    const result = run('a',next);
    assert.equal(result.status,200);
    assert.equal(run('a',next).changed,result.changed);
    assert.equal(run('a',post).status,429);
    t.mock.timers.tick(60000);
  }
  assert.equal(run('a',post).status,429);
  assert.equal(run('b',post).status,200);
  t.mock.timers.tick(86400000-300000);
  assert.equal(run('a',post).status,200);
});

test('a vote changes rank across pages. Fresh pages are complete, stable and viewer-specific', t => {
  const run = board(t);
  for (let i=0;i<23;i++) run('p'+i,{...post,title:'Vlak '+i,category:i%2?'bug':'idea'});
  const first = run('reader',list), last = run('reader',{...list,page:2});
  assert.deepEqual([first.total,first.pages,first.items.length,last.items.length],[23,2,20,3]);
  assert.equal(new Set([...first.items,...last.items].map(x=>x.id)).size,23);
  assert.equal(run('reader',{...list,filter:'bug'}).total,11);
  const id = last.items.at(-1).id, vote = {op:'like',liked:true,id};
  const moved = run('reader',vote);
  assert.deepEqual([moved.page,moved.items[0].id,moved.items[0].liked],[1,id,true]);
  assert.equal(run('other',list).items[0].liked,false);
  assert.equal(run('reader',{...vote,liked:false}).page,2);
  assert.deepEqual(run('reader',list),first);
});
