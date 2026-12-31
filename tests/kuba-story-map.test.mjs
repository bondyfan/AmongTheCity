import test from 'node:test';
import assert from 'node:assert/strict';
import { welcomeState } from '../js/savegame.js';
import { createWelcome } from '../js/welcome/flow.js';
import { storyPanelOpen } from '../js/welcome/activity.js';
import { walking } from '../js/welcome/story/m2/walk.js';

test('Kuba keeps walking through the map transition, only the map receives input', t => {
  let settings = false, hidden = false, paused = false, actions = 0;
  const dataset = {};
  globalThis.document = {
    body:{dataset},
    getElementById:id => id === 'atc-set' && {classList:{contains:() => settings}},
  };
  t.after(() => { delete globalThis.document; });
  const host = { phone:{}, worldMap:{}, player:{pos:{x:12,z:0}}, world:{supportY:() => 0} };
  const body = {pos:{x:0,z:0}, y:0, heading:0, walkT:0, _cit:{walk(){}},
    mesh:{position:{set(){}}, rotation:{}}};
  const actor = walking(host,body);
  const state = welcomeState({phase:'kuba'});
  const act = () => { actions++; return true; };
  const run = createWelcome(host,{
    state, ready:() => !hidden, active:() => !paused && !storyPanelOpen(host),
    modules:{kuba:ctx => ({
      update(dt) { if (ctx.active) actor.move(dt,ctx.player.pos,2); },
      ringing:true, answer:act, use:act,
    })},
  });
  t.after(() => run.dispose());
  const tick = () => run.update(.05,.125);
  tick();
  dataset.panelOpen = '1';
  host.phone.isOpen = true;
  tick();
  assert.equal(state.elapsed,.125,'a normal phone screen still pauses');
  host.phone.openingMap = true;
  tick();
  assert.equal(state.elapsed,.25);
  assert.equal(run.use(),false);
  host.phone.isOpen = host.phone.openingMap = false;
  host.worldMap.open = true;
  for (let i=0;i<8;i++) {
    const x = body.pos.x;
    tick();
    assert.ok(Math.abs(body.pos.x-x-.1)<1e-8,'one normal walk step per frame');
    assert.equal(run.use(),false);
    assert.equal(run.answer(),false);
  }
  assert.equal(actions,0);
  assert.equal(state.elapsed,1.25);
  const before = body.pos.x;
  settings = true; tick(); settings = false;
  paused = true; tick(); paused = false;
  hidden = true; tick(); hidden = false;
  host.worldMap.open = false;
  tick(); // Another overlay still owns the panel flag.
  assert.equal(state.elapsed,1.25);
  assert.equal(body.pos.x,before);
  delete dataset.panelOpen;
  tick();
  assert.equal(state.elapsed,1.375);
  assert.equal(run.use(),true);
  assert.equal(actions,1);
});

test('an active mission advances once per visible frame and cannot consume E under the map', async t => {
  const start = {x:1,z:2};
  const host = {player:{pos:start},game:{},worldMap:{setWaypoint(){}},phone:{close(){}}};
  const state = welcomeState({phase:'station',kuba:{outcome:'delivered'},next:{transfer:'drive'}});
  let ready = true, distance = 0, frames = 0;
  const story = {'./m2/index.js':async () => ({
    start, mount:ctx => ({
      update(dt) { if (ctx.active) distance += 10*dt; },
      afterCamera() { if (ctx.active) frames++; },
      use:() => true,
    }),
  })};
  const run = createWelcome(host,{state,modules:{story},ready:() => ready,active:() => true});
  t.after(() => run.dispose());
  const tick = () => { run.update(.05); run.afterCamera(.05); };
  tick();
  assert.ok(await run.campaign().train());
  tick();
  host.worldMap.open = true;
  tick();
  assert.equal(run.use(),false);
  ready = false;
  tick();
  assert.equal(distance,1);
  assert.equal(frames,2);
  ready = true;
  host.worldMap.open = false;
  tick();
  assert.equal(run.use(),true);
  assert.equal(distance,1.5);
  assert.equal(frames,3);
});
