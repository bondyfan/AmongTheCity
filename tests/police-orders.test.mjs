import test from 'node:test';
import assert from 'node:assert/strict';
import { PoliceOrders } from '../js/police-orders.js';
import { tierFor } from '../js/policetune.js';
import { readFile } from 'node:fs/promises';

function pursuit() {
  const spoken = [];
  const ctx = { tier: tierFor(2), pspeed: 5, onFoot: true };
  const orders = new PoliceOrders((text, cue) => spoken.push(cue));
  function step(seconds, contact = true) {
    let allowed = false;
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      if (orders.update(1 / 60, ctx, contact)) allowed = true;
    }
    return allowed;
  }
  return { ctx, orders, spoken, step };
}

test('one star never threatens, two warn immediately then require disobedience', () => {
  for (const car of [false,true]) {
    const {ctx,step,spoken,orders} = pursuit();
    if (car) Object.assign(ctx,{onFoot:false,pcar:{}});
    ctx.tier=tierFor(1);
    assert.equal(step(10),false);
    assert.deepEqual(spoken,[car?'voice_police_stop_car':'voice_police_stop']);
    ctx.tier=tierFor(2);
    assert.equal(step(3.3),false);
    assert.equal(spoken.at(-1),'voice_police_last_warning');
    assert.equal(step(.3),true);
    ctx.pspeed=0;
    assert.equal(step(1),false);
    orders.fired();
    assert.equal(step(1),true);
    assert.equal(step(1,false),false);
    assert.equal(step(2),false);
    assert.equal(spoken.length,2);
  }
});

test('escalation cancels the voice, downgrade and prolonged loss require a fresh warning', () => {
  const {ctx,step,orders} = pursuit();
  const lines=[];
  let cancelled=0;
  orders.say=text=>{lines.push(text);return ()=>cancelled++;};
  ctx.pspeed=0;
  assert.equal(step(.1),false);
  assert.deepEqual(lines,['Zastavte, nebo budeme střílet!']);
  for (const stars of [3,4,5]) {
    ctx.tier=tierFor(stars);
    assert.equal(step(1/60),true);
    assert.equal(cancelled,1);
    assert.equal(orders.voiceLeft,0);
    assert.equal(step(4,false),false);
    assert.equal(step(1/60),true);
    for(const field of ['lying','down']) {
      ctx[field]=true;
      assert.equal(step(1),false);
      ctx[field]=false;
    }
  }
  assert.equal(lines.length,1);
  ctx.tier=tierFor(2);ctx.pspeed=5;
  assert.equal(step(3.2),false);
  assert.equal(step(1),true);
  assert.equal(step(3,false),false);
  assert.equal(step(3.2),false);
  assert.equal(step(1),true);
  assert.equal(lines.length,3);
  ctx.tier=null;
  assert.equal(step(1),false);
  assert.equal(orders.order,null);
});

test('the three spoken Czech commands have distinct local audio assets', async () => {
  const clips = await Promise.all(['stop', 'stop_car', 'last_warning'].map(cue =>
    readFile(new URL('../public/assets/sounds/voice_police_' + cue + '.mp3', import.meta.url))));
  assert.ok(clips.every(b => b.length > 10000));
  assert.ok(!clips[0].equals(clips[1]) && !clips[1].equals(clips[2]));
});
