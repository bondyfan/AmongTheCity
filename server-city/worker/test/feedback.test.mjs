import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './feedback-fixture.mjs';

const list = {op:'list'};
const post = {op:'create', category:'idea', title:'Noční linka', description:'Po půlnoci chybí spoj na nádraží.'};

test('local account sessions, Premium, concurrent votes, persistence and erasure', async t => {
  const {login,send,run,restart} = await fixture(t);
  const admin = await login('owner'), paid = await login('member'), free = await login('reader');
  await run(null,list,401);
  assert.equal((await send(free,list,'feedback','https://unrelated.invalid')).status,403);
  await run(free,{...list,uid:admin.uid},409);
  await run(free,{...list,uid:undefined},409);
  await run(free,{...post,adminEnabled:true,autoDev:true,active:true,premium:true},403);
  await run(paid,post,403);
  await run(admin,{...post,adminEnabled:false},403);
  await run(admin,post,403);
  const bug = {...post,category:'bug',adminEnabled:true,title:'Nesvítí tunel',description:'Při vjezdu z jihu je tma.'};
  for (const bad of [{category:'other'},{title:'  '},{description:admin.uid},{description:'a@gmail.com'},
    {description:'A'.repeat(601)},{description:'\u202eobrázek'},{title:'a'.repeat(81)}])
    await run(admin,{...bug,...bad},422);
  await run(admin,{...bug,description:'a'.repeat(5200)},413);
  const a = (await run(admin,bug)).changed;
  assert.equal((await run(admin,bug)).changed,a);
  await run(admin,{...bug,title:'Jiný problém'},429);
  await restart(paid.uid);
  const b = (await run(paid,{...post,description:'ě'.repeat(600)})).changed;
  assert.notEqual(a,b);
  const like = {op:'like',id:a,liked:true};
  await run(free,{...like,liked:1},422);
  await run(free,{...like,id:crypto.randomUUID()},404);
  await Promise.all([run(free,like),run(admin,like),run(paid,like),run(free,like),run(free,like)]);
  const result = await run(free,list);
  assert.deepEqual(result.items.map(x=>[x.id,x.votes,x.liked]),[[a,3,true],[b,0,false]]);
  assert.deepEqual(Object.keys(result.items[0]).sort(),['category','created','description','id','liked','title','votes']);
  for (const user of [admin,paid,free]) {
    assert.ok(!JSON.stringify(result).includes(user.uid));
    assert.ok(!JSON.stringify(result).includes(user.session));
  }
  await Promise.all([run(free,{...like,liked:false}),run(free,{...like,liked:false})]);
  assert.equal((await run(free,list)).items[0].liked,false);
  assert.equal((await run(paid,list)).items[0].liked,true);
  await run(free,{...like,id:b});
  await restart();
  assert.equal((await run(free,list)).items[0].votes,2);
  assert.equal((await run(paid,{...list,filter:'idea'})).items.length,1);
  await run(paid,post,403);
  assert.equal((await send(paid,{},'delete')).status,200);
  const after = await run(free,list);
  assert.deepEqual(after.items.map(x=>[x.id,x.votes]),[[a,1]]);
  await run(paid,list,401);
  assert.equal((await send(admin,{},'logout')).status,200);
  await run(admin,like,401);
  assert.equal((await run(free,list)).items[0].votes,1);
});
