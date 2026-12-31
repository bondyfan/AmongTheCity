import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { blank, parse, serialize, welcomeState } from '../js/savegame.js';
import { restoreKuba } from '../js/welcome/campaign.js';
import { STATION_DROPOFF } from '../js/welcome/station-meet.js';
import { createStory } from '../js/welcome/story/controller.js';

const platform = { x:-12994.85, z:-861.06 };
const path = './m2/index.js';

function restored(next = {transfer:'train'}, pos = STATION_DROPOFF) {
  const welcome = welcomeState({
    phase:next.won ? 'life' : 'station', kuba:{outcome:'delivered',paid:true}, next,
  });
  const saved = parse(serialize({...blank(), welcome, pos:{...pos,h:0}})).state;
  const state = saved.welcome;
  restoreKuba(state);
  return {
    state, phase:state.phase, active:true, player:{pos:saved.pos}, game:{},
    phone:{close(){}}, trains:{opts:{}}, express:{},
    hints:[], hint(text) { this.hints.push(text); },
    saves:0, save() { this.saves++; return true; },
  };
}

test('Vite loads both M2 legs with the controller, before a deployment can retire their URLs', async t => {
  // Use the real Vite glob expansion and imports, without a build or a listening server.
  const modules = new Set();
  const server = await createServer({
    server:{middlewareMode:true,hmr:false,watch:null}, logLevel:'error',
    optimizeDeps:{noDiscovery:true,include:[]},
    plugins:[{name:'observe-story-imports',enforce:'pre',load(id) {
      if (id.includes('/welcome/story/')) modules.add(id.split('/welcome/story/')[1]);
    }}],
  });
  t.after(() => server.close());
  const controller = await server.ssrLoadModule('/js/welcome/story/controller.js');
  for (const file of ['m2/index.js','m2/train/index.js','m2/drive/index.js']) assert.ok(modules.has(file),file);
  assert.ok(!modules.has('m4/index.js'));
  const atLaunch = new Set(modules);
  for (const [next,pos,label] of [
    [{transfer:'train'},STATION_DROPOFF,'Hlavní vchod'],
    [{transfer:'drive'},platform,'Po nástupišti'],
    [{trainReturn:true,completed:true,won:true},platform,'Po nástupišti'],
  ]) {
    const ctx = restored(next,pos);
    const story = controller.createStory(ctx);
    try {
      assert.equal(ctx.express.connection,undefined);
      assert.ok(await story.select(2));
      assert.equal(ctx.express.connection,undefined);
      story.update(.016);
      assert.equal(story.marker?.label,label);
      assert.equal(!!ctx.express.connection,next.transfer === 'train');
      assert.deepEqual(ctx.state.next,next);
      assert.equal(ctx.saves,0);
      assert.deepEqual(modules,atLaunch);
    } finally { story.dispose(); }
    assert.equal(ctx.express.connection,undefined);
  }
});

test('a failed import or bad entry never ejects, rewinds or saves over a resumed M2', async t => {
  const warnings = t.mock.method(console,'warn',()=>{});
  for (const [tag,load,message] of [
    ['import',async()=>{ throw new TypeError('Failed to fetch dynamically imported module'); },/obnov hru/],
    ['entry',async()=>({entry:()=>({x:NaN,z:1}),mount(){}}),/Začátek mise/],
  ]) {
    const ctx = restored({transfer:'drive'},platform);
    ctx.player.inCar = ctx.game.car = {...platform,speed:0,heading:0};
    ctx.storyCars = {exitCar() { ctx.player.inCar = ctx.game.car = null; }};
    const loaders = {[path]:load};
    const story = createStory(ctx,loaders);
    t.after(() => story.dispose());
    const attempt = story.select(2);
    ctx.player.pos.x += 3;
    const moved = {...ctx.player.pos};
    assert.equal(await attempt,false);
    assert.equal(warnings.mock.calls.at(-1).arguments[0],'[welcome] '+tag);
    assert.match(ctx.hints.at(-1),message);
    assert.equal(story.active,false);
    assert.ok(ctx.game.car);
    assert.deepEqual(ctx.player.pos,moved);
    assert.deepEqual(ctx.state.next,{transfer:'drive'});
    assert.equal(ctx.saves,0);
    loaders[path] = async () => ({start:platform,mount() { return {}; }});
    assert.ok(await story.select(2));
  }
});

test('late import rejection after cancellation cannot release the next run', async t => {
  const ctx = restored();
  let reject;
  const pending = new Promise((_,fail)=>{ reject=fail; });
  const loaders = {[path]:()=>pending};
  const story = createStory(ctx,loaders);
  t.after(() => story.dispose());
  const first = story.select(2);
  story.card().cancel();
  loaders[path] = async () => ({start:STATION_DROPOFF,mount() { return {}; }});
  assert.ok(await story.select(2));
  const hints = [...ctx.hints];
  reject(new Error('stale'));
  assert.equal(await first,false);
  assert.ok(story.active);
  assert.deepEqual(ctx.hints,hints);
  assert.equal(ctx.saves,0);
});
