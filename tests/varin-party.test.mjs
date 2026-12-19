import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createParty, male, playhead } from '../js/varin/party.js';
import { setCatalog } from '../js/characters/cast.js';

const manifest = new URL('../public/assets/people/manifest.json',import.meta.url);
setCatalog(JSON.parse(readFileSync(manifest)).avatars);
const man='1-m01-m01', woman='1-f01-f01';
const standing={x:22,z:286,heading:.2};

// The real relay stamps sender and appearance. Deliver packets only after
// callbacks have unwound, like the WebSocket implementation.
function group() {
  let t=1000, seq=0;
  const wire=[],log=[],users=new Map();
  function add(uid,look=man,suite=0) {
    const state={x:2451.74,z:-143647.33,rg:'be-liege',ap:look};
    const net={uid,remotes:new Map(),online:true,net:{
      sendEvent(data,to) {
        assert.ok(to);
        const packet={...structuredClone(data),from:uid};
        wire.push({to,packet});log.push({to,packet});
      },
    }};
    for (const [other,user] of users) {
      net.remotes.set(other,{name:other,state:user.state});
      user.net.remotes.set(uid,{name:uid,state});
    }
    const party=createParty({net,suite,look,now:()=>t,id:()=>uid+'-visit-'+ ++seq});
    users.set(uid,{net,party,state});
    return party;
  }
  function flush() {
    while (wire.length) {
      const {to,packet}=wire.shift();
      users.get(to)?.party.receive(packet);
    }
  }
  function step(ms=250) {
    t+=ms;
    for (const u of users.values())u.party.tick(standing);
    flush();
  }
  const a=add('a'),b=add('b'),c=add('c',woman),d=add('d',man,1);
  step(); step();
  return {a,b,c,d,log,flush,step,users,add,now:()=>t};
}

test('multiple people share the salon, invitations require two validated male avatars in the same suite',()=>{
  const {a,b,c,d,users}=group();
  assert.deepEqual([...a.members.keys()].sort(),['b','c']);
  assert.deepEqual(a.members.get('b').pose,[22,286,.2]);
  assert.equal(d.members.size,0);
  assert.ok(a.eligible('b') && b.eligible('a'));
  assert.ok(!a.eligible('c') && !c.eligible('b'));
  for (const code of ['',null,'1-f01-m01','1-invented-invented',woman]) assert.equal(male(code),false);
  c.invite('a');a.invite('c');a.invite('d');
  assert.equal(a.link,null);assert.equal(c.link,null);
  users.get('b').state.ap=woman;
  assert.equal(a.eligible('b'),false);
});

test('decline, fresh two-party consent, shared playhead, controls and unilateral stop',()=>{
  const {a,b,c,flush,step,log,now}=group();
  a.invite('b');flush();
  assert.equal(b.link.status,'asked');assert.equal(a.link.sync,undefined);
  b.stop();flush();
  assert.equal(a.link,null);assert.equal(b.link,null);
  a.invite('b');flush();b.accept();flush();
  assert.equal(a.link.host,true);assert.equal(b.link.host,false);
  assert.equal(c.link,null);
  assert.ok(log.filter(m=>['ask','yes','beat','ack'].includes(m.packet.op)).every(m=>['a','b'].includes(m.to)));
  step(1200);
  b.control('speed');flush();
  a.control('mode2');flush();
  assert.equal(b.link.sync.rate,.5);assert.equal(b.link.sync.mode,2);
  step(1400);b.control('pause');flush();
  const pos=playhead(b.link.sync,now());
  step(2400);
  assert.equal(playhead(a.link.sync,now()),pos);
  a.control('resume');flush();step(500);
  assert.equal(playhead(b.link.sync,now()),pos+.25);
  b.stop();flush();
  assert.equal(a.link,null);assert.equal(b.link,null);
});

test('stale consent, a lost connection and a change of room cannot start or prolong a session',()=>{
  const {a,b,users,flush,step,log}=group();
  b.invite('a');flush();a.accept();flush();
  const old=log.find(m=>m.packet.op==='yes').packet;
  b.stop();flush();b.invite('a');flush();
  b.receive(old);assert.equal(b.link.status,'sent');
  a.accept();flush();
  assert.ok(b.link.sync);
  users.get('a').net.online=false;
  step();assert.equal(a.link,null);
  step(6100);assert.equal(b.link,null);
  users.get('a').net.online=true;
  step(1500);step();
  b.invite('a');flush();assert.equal(a.link.status,'asked');
  users.get('a').state.x+=10;
  step();assert.equal(b.link,null);
  b.receive(old);assert.equal(b.link,null);
});

test('an invitation times out and never survives re-entry',()=>{
  const {a,b,flush,step,add,log}=group();
  a.invite('b');flush();
  const ask=log.find(m=>m.packet.op==='ask').packet;
  step(25500);b.accept();flush();
  assert.equal(a.link,null);assert.equal(b.link,null);
  b.dispose();flush();
  const next=add('b');
  step(1500);step();
  next.receive(ask);
  assert.equal(next.link,null);
});
