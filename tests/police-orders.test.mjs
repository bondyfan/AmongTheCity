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

test('getting out mid-command waits for the driver line and preserves its echo', () => {
  const {ctx,orders,step,spoken} = pursuit();
  const stops = [];
  orders.say = (text,cue) => {
    spoken.push(cue);
    return replacing => stops.push(!!replacing);
  };
  Object.assign(ctx,{onFoot:false,pcar:{}});
  step(.5);
  Object.assign(ctx,{onFoot:true,pcar:null});
  step(1);
  assert.deepEqual(spoken,['voice_police_driver_stop']);
  assert.deepEqual(stops,[]);
  step(.6);
  assert.deepEqual(spoken,['voice_police_driver_stop','voice_police_last_warning']);
  assert.deepEqual(stops,[true]);
  orders.reset();
  assert.deepEqual(stops,[true,false]);
});

test('one star never threatens, two warn then require disobedience', () => {
  for (const car of [false,true]) {
    const {ctx,step,spoken,orders} = pursuit();
    if (car) Object.assign(ctx,{onFoot:false,pcar:{}});
    ctx.tier=tierFor(1);
    assert.equal(step(10),false);
    assert.deepEqual(spoken,car ? [] : ['voice_police_stop']);
    ctx.tier=tierFor(2);
    assert.equal(step(3.3),false);
    assert.equal(spoken.at(-1), car ? 'voice_police_driver_warning' : 'voice_police_last_warning');
    assert.equal(step(car ? 5.7 : 3),true);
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
  for (const stars of [4,5]) {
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
  assert.equal(step(5.8),false);
  assert.equal(step(1),true);
  assert.equal(step(3,false),false);
  assert.equal(step(5.8),false);
  assert.equal(step(1),true);
  assert.equal(lines.length,3);
  ctx.tier=null;
  assert.equal(step(1),false);
  assert.equal(orders.order,null);
});

test('the five spoken Czech commands have distinct local audio assets', async () => {
  const clips = await Promise.all(['stop', 'stop_car', 'last_warning', 'driver_stop', 'driver_warning'].map(cue =>
    readFile(new URL('../public/assets/sounds/voice_police_' + cue + '.mp3', import.meta.url))));
  assert.ok(clips.every(b => b.length > 10000));
  assert.ok(!clips[0].equals(clips[1]) && !clips[1].equals(clips[2]));
});

test('two and three share both vehicle commands with time to brake after the second', () => {
  const {step,ctx,spoken,orders} = pursuit();
  Object.assign(ctx,{onFoot:false,pcar:{},pspeed:25});
  assert.equal(step(1),false);
  ctx.tier=tierFor(3);
  assert.equal(step(1.7),false);
  assert.equal(orders.pendingWarning,true);
  assert.deepEqual(spoken,['voice_police_driver_stop']);
  assert.equal(step(3),false);
  assert.equal(orders.voiceLeft,0);
  assert.equal(orders.pendingWarning,false);
  assert.deepEqual(spoken,['voice_police_driver_stop','voice_police_driver_warning']);
  ctx.tier=tierFor(2);
  assert.equal(step(2.8),false);
  ctx.pcar._serviceBrake=1;
  assert.equal(step(2),false);
  ctx.pspeed=0;
  ctx.pcar._serviceBrake=0;
  assert.equal(step(3),false);
  ctx.pspeed=4;
  assert.equal(step(.4),false);
  ctx.pspeed=0;
  assert.equal(step(1),false);
  assert.equal(spoken.length,2);
  ctx.pspeed=15;
  assert.equal(step(6),false);
  assert.equal(spoken.at(-1),'voice_police_driver_warning');
  assert.equal(spoken.length,3);
  assert.equal(step(1),true);
  ctx.pspeed=0;
  assert.equal(step(1),false);
});

test('loss pauses the response, longer loss resets, four cancels even in the middle of a word', () => {
  const {step,ctx,spoken,orders} = pursuit();
  Object.assign(ctx,{onFoot:false,pcar:{},tier:tierFor(3)});
  assert.equal(step(8),false);
  assert.equal(step(2,false),false);
  assert.equal(step(.5),false);
  assert.equal(step(1),true);
  assert.equal(step(3,false),false);
  assert.equal(step(1),false);
  assert.equal(spoken.at(-1),'voice_police_driver_stop');
  ctx.tier=tierFor(4);
  assert.equal(step(1/60),true);
  assert.equal(orders.voiceLeft,0);
  assert.equal(orders.order,null);
});

test('siren time belongs to one moving driver, never to a search, a PA witness or a pause', () => {
  const {ctx,orders,spoken} = pursuit();
  Object.assign(ctx,{onFoot:false,pcar:{},tier:tierFor(1)});
  const cars=[{},{}];
  const advance=(n,contact=true,following=true,dt=.01)=>{
    const events=[];
    for (let i=0;i<n;i++) {
      if (!(i%20)) orders.fired();
      assert.equal(orders.update(dt,ctx,contact,following && cars[i%2]),false);
      if (orders.bark || orders.escalate) events.push([i,!!orders.bark,orders.escalate]);
    }
    return events;
  };
  advance(1200,false);
  advance(1200,true,false);
  assert.equal(orders.sirenTime,0);
  assert.deepEqual(advance(399),[]);
  advance(100,true,true,0);
  assert.deepEqual(advance(1),[[0,true,false]]);
  advance(100,false);
  assert.deepEqual(advance(599),[]);
  assert.deepEqual(advance(110),[[0,false,true]]);
  ctx.pspeed=0;
  advance(200);
  assert.equal(orders.sirenTime,0);
  ctx.pspeed=8;
  advance(380);
  advance(260,false);
  assert.equal(orders.sirenTime,0);
  for (const reason of ['swap','lying','down','clear','reset']) {
    advance(900);
    if(reason==='swap') ctx.pcar={};
    else if(reason==='clear') ctx.tier=null;
    else if(reason==='reset') orders.reset();
    else ctx[reason]=true;
    advance(1);
    Object.assign(ctx,{lying:false,down:false,tier:tierFor(1)});
    assert.ok(orders.sirenTime<=.01,reason);
  }
  assert.deepEqual(spoken,[]);
});
