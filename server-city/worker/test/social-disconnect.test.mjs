import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, until } from './social-fixture.mjs';
import { sleep } from './helpers.js';

test('cancellation, decline, conditional access, disconnect, invite expiry and removal',async t=>{
  const w=await fixture(t);
  const a=await w.login('one'), b=await w.login('two');
  async function tab(user) {
    const s=w.socket(await w.pass(user));
    const state=()=>s.msgs.findLast(m=>m.type==='state')?.state;
    await until(state,'login');
    let seq=0;
    async function call(action,data,error=false) {
      const n=++seq;
      s.send({n,action,data});
      const result=()=>s.msgs.find(m=>m.n===n);
      await until(result,action);
      assert.equal(!!result().error,error,action);
      return result().value;
    }
    return {s,state,call};
  }
  const A=await tab(a),B=await tab(b);
  const me={uid:a.uid}, other={uid:b.uid};
  await A.call('request',other);
  await B.call('decline',me);
  await A.call('request',other);
  await A.call('cancel',other);
  await B.call('accept',me,true);
  await A.call('request',other);
  await B.call('accept',me);
  const declined=await A.call('invite',other);
  await B.call('declineInvite',declined);
  await B.call('acceptInvite',declined,true);
  const cancelled=await A.call('invite',other);
  await A.call('cancelInvite',cancelled);
  await B.call('acceptInvite',cancelled,true);
  await sleep(1100);
  const old=await A.call('invite',other);
  await B.call('acceptInvite',old);
  await A.call('ready',{...old,leadMs:35000});
  B.s.ws.close();
  await until(()=>!A.state().match && !A.state().friends[0].online,'socket gone');
  assert.ok(A.s.msgs.some(m=>m.type==='left' && m.id===old.id && m.uid===b.uid));
  const later=await tab(b);
  assert.equal(later.state().match,null);
  await later.call('ready',{...old,leadMs:3500},true);
  const expired=await A.call('invite',other);
  await until(()=>later.state().invite,'invited');
  await until(()=>!A.state().invite && !later.state().invite,'alarm',36000);
  await later.call('acceptInvite',expired,true);
  const current=await A.call('invite',other);
  await later.call('acceptInvite',current);
  await A.call('remove',other);
  await until(()=>!later.state().friends.length && !later.state().match,'both cleared');
  await later.call('invite',me,true);
  await A.call('best',other,true);
  later.s.send('x'.repeat(513));
  assert.equal(await later.s.waitClose(),4008);
});
