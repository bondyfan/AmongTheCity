import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
Object.defineProperty(globalThis, 'navigator', { value:{ maxTouchPoints:5, userAgent:'iPhone' }, configurable:true });
globalThis.sessionStorage = { getItem:() => JSON.stringify({ at:Date.now(), phase:'Načítám mapu' }) };
const { MobileStart, startProblem } = await import('../js/loading/mobile-start.js');
const { interruptedPhase, RECOVERY } = await import('../js/mobile.js');

function phone() {
  const timers = new Map(), storage = new Map();
  const host = Object.assign(new EventTarget(), {
    document: Object.assign(new EventTarget(), { hidden:false }),
    sessionStorage: {
      getItem:key=>storage.get(key) ?? null,
      setItem:(key,value)=>storage.set(key,value),
      removeItem:key=>storage.delete(key),
    },
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    fire(ms) {
      assert.deepEqual([...timers.values()], [ms]);
      const [fn] = timers.keys();
      timers.delete(fn);
      fn();
    },
    hide(value) {
      this.document.hidden = value;
      this.document.dispatchEvent(new Event('visibilitychange'));
    },
  });
  const start = new MobileStart(host, (_, text) => {
    host.message = text;
    return () => { host.message = ''; };
  });
  return { host, start, timers };
}

test('only a returning solo character stages the saved view, including the older local slot', () => {
  const { host, start } = phone();
  const choice = { mode:'single', freeroam:true, resumePos:{x:1331,z:-599} };
  start.begin('Načítám hru',choice);
  assert.equal(start.savedView,true);
  host.hide(true);
  host.hide(false);
  assert.equal(start.savedView,true);
  assert.doesNotMatch(host.sessionStorage.getItem('atc-mobile-entering'),/1331/);
  start.entered();
  assert.equal(start.savedView,false);
  start.begin('Načítám hru',{mode:'single',freeroam:true,welcome:true,freeCheckpoint:0});
  assert.equal(start.savedView,true);
  for (const other of [{mode:'server'},{freeroam:false},{race:{}},{memory:{}},{restartFree:true},
    {freeOpening:'start'},{freeOpening:'replay'},{resumePos:null}]) {
    start.begin('Načítám hru',{...choice,...other});
    assert.equal(start.savedView,false);
  }
  start.stop();
});

test('only real progress resets a stall, hidden time and character selection do not count', () => {
  const { host, start, timers } = phone();
  start.begin('Načítám postavy');
  start.progress(8);
  const timer = start.timer;
  start.progress(8);
  start.progress(7);
  assert.equal(start.timer, timer);
  host.hide(true);
  assert.equal(timers.size, 0);
  host.hide(false);
  host.fire(25000);
  assert.match(host.message, /postavy/);
  start.progress(9);
  assert.equal(host.message, '');
  start.stop();
  assert.equal(interruptedPhase(host), '');
  host.hide(true);
  host.hide(false);
  assert.equal(timers.size, 0);
  start.begin('Načítám hru');
  start.phase('Načítám mapu');
  assert.equal(interruptedPhase(host), 'Načítám mapu');
  host.dispatchEvent(new Event('pagehide'));
  assert.equal(interruptedPhase(host), '');
});

test('a later visible draw on the same connected WebGPU device releases the cover', async () => {
  const { host, start } = phone();
  start.begin('Vykresluji první snímek');
  const first = Promise.withResolvers(), second = Promise.withResolvers();
  const backend = promise => ({canvas:{isConnected:true},pending:[promise]});
  const graphics = { active:'webgpu', backend:backend(first.promise) };
  assert.equal(start.ready(graphics), false);
  host.fire(25000);
  assert.match(host.message, /první snímek/);
  graphics.backend = backend(second.promise);
  assert.equal(start.ready(graphics), false);
  first.resolve();
  await Promise.resolve();
  assert.equal(start.ready(graphics), false);
  second.resolve();
  await Promise.resolve();
  graphics.backend.canvas.isConnected = false;
  assert.equal(start.ready(graphics), false);
  graphics.backend.canvas.isConnected = true;
  host.hide(true);
  assert.equal(start.ready(graphics), false);
  host.hide(false);
  assert.equal(start.ready(graphics), false);
  await Promise.resolve();
  assert.equal(start.ready(graphics), true);
  graphics.backend.pending.length = 0;
  start.entered();
  assert.equal(host.message, '');
  assert.match(interruptedPhase(host), /městě/);
  for (let i=0; i<3; i++) host.fire(15000);
  assert.equal(interruptedPhase(host), '');
});

test('a fresh mobile start keeps artwork through city completion and waits for a visible film picture', async () => {
  const { host, start } = phone();
  const first = Promise.withResolvers();
  const backend = { canvas:{isConnected:true}, pending:[first.promise] };
  const graphics = { active:'webgpu', backend };
  const draw = () => start.canReveal(graphics,true,text=>start.phase(text));
  start.begin('Vykresluji první snímek');
  assert.equal(draw(),false);
  assert.match(interruptedPhase(host),/WebGPU/);
  assert.equal(start.picture(graphics,true),false);
  first.resolve();
  await Promise.resolve();
  assert.equal(draw(),false);
  assert.match(interruptedPhase(host),/film/);
  host.fire(25000);
  assert.match(host.message,/film/);
  host.hide(true);
  assert.equal(start.picture(graphics,true),false);
  host.hide(false);
  assert.equal(start.picture({...graphics,backend:{...backend}},true),false);
  backend.canvas.isConnected = false;
  assert.equal(start.picture(graphics,true),false);
  backend.canvas.isConnected = true;
  assert.equal(start.picture(graphics,true),true);
  start.entered();
  assert.equal(host.message,'');
});

test('without a movie, the live shot needs a different fence and recovers after a context interruption', async () => {
  const { host, start, timers } = phone();
  const pending = [Promise.resolve()];
  const graphics = { active:'webgpu', backend:{canvas:{isConnected:true},pending} };
  const draw = () => start.canReveal(graphics,true,text=>start.phase(text));
  start.begin('Město');
  draw();
  await Promise.resolve();
  assert.equal(draw(),false);
  const shot = Promise.withResolvers();
  pending.push(shot.promise);
  assert.equal(start.picture(graphics,false),false);
  start.contextInterrupted(true);
  shot.resolve();
  await Promise.resolve();
  assert.equal(start.picture(graphics,false),false);
  assert.match(host.message,/obnovení/);
  assert.equal(timers.size,0);
  start.contextInterrupted(false);
  assert.equal(host.message,'');
  pending.push(Promise.resolve());
  assert.equal(start.picture(graphics,false),false);
  await Promise.resolve();
  assert.equal(start.picture(graphics,false),true);
});

test('device loss after a long intro stays actionable even after a stalled fence resolves', async () => {
  const { host, start, timers } = phone();
  const wait = Promise.withResolvers();
  const pending = [Promise.resolve()];
  const graphics = {active:'webgpu',backend:{canvas:{isConnected:true},pending}};
  host.document.body = {classList:{contains:s=>s==='story-cinema'}};
  start.begin('Město');
  assert.equal(start.canReveal(graphics,false,()=>{}),false);
  await Promise.resolve();
  assert.equal(start.canReveal(graphics,false,()=>{}),true);
  start.entered();
  pending.length = 0;
  for (let i=0;i<4;i++) host.fire(15000);
  pending.push(wait.promise);
  host.fire(15000);
  host.fire(15000);
  assert.match(host.message,/WebGPU/);
  start.fail({name:'GPUOutOfMemoryError'},true);
  wait.resolve();
  await Promise.resolve();
  start.contextInterrupted(false);
  assert.match(host.message,/paměti/);
  assert.equal(timers.size,0);
});

test('a stalled submission just after entry offers recovery until the queue drains', async () => {
  const { host, start, timers } = phone();
  const wait = Promise.withResolvers();
  const pending = [Promise.resolve()];
  start.begin('První snímek');
  const graphics = {active:'webgpu',backend:{canvas:{isConnected:true},pending}};
  start.ready(graphics);
  await Promise.resolve();
  assert.ok(start.ready(graphics));
  start.entered();
  pending[0] = wait.promise;
  host.fire(15000);
  host.hide(true);
  host.hide(false);
  host.fire(15000);
  assert.ok(!host.message);
  host.fire(15000);
  assert.match(host.message, /WebGPU/);
  host.hide(true);
  host.hide(false);
  wait.resolve();
  await Promise.resolve();
  assert.equal(host.message, '');
  assert.equal(interruptedPhase(host), '');
  assert.equal(timers.size, 0);
});

test('a player still choosing an appearance is not prompted to reload', () => {
  const { host, start } = phone();
  host.document.getElementById = id => id === 'atc-creator' && {};
  start.begin('Načítám postavy');
  host.fire(25000);
  assert.ok(!host.message);
  start.stop();
});

test('a rejected GPU fence reports a problem and late failure cannot break the next launch', async () => {
  const { host, start } = phone();
  start.begin('První snímek');
  const pending = [Promise.reject(Error('device lost'))];
  const graphics = {active:'webgpu',backend:{canvas:{isConnected:true},pending}};
  assert.equal(start.ready(graphics), false);
  await Promise.resolve();
  assert.match(host.message, /WebGPU/);
  assert.doesNotMatch(host.message, /paměti/);
  pending.push(Promise.reject(Error('out of memory')));
  assert.equal(start.ready(graphics), false);
  start.begin('Načítám hru');
  await Promise.resolve();
  assert.equal(host.message, '');
  assert.match(startProblem({name:'GPUOutOfMemoryError'}, true), /paměti/);
  assert.match(startProblem({name:'NotSupportedError'}, true), /HTTPS/);
});

test('a delayed supplementary catalogue never holds multiple expanded tiles', async () => {
  const { loadCity } = await import('../js/geo.js');
  const slow = Promise.withResolvers(), opened = Promise.withResolvers();
  const tiles = [0,1].map(tx => ({tx,tz:0,f:tx+'.json'}));
  const calls = [];
  globalThis.fetch = async url => {
    if (url === 'data/manifest.json') return {ok:true,json:async()=>({region:'test',tile:4800,tiles})};
    if (url === 'data/sports.json') return slow.promise;
    calls.push('get '+url);
    return {ok:true,json:async()=>{
      calls.push('open '+url);
      opened.resolve();
      return { roads:[], buildings:[] };
    }};
  };
  const city = await loadCity('data/manifest.json');
  assert.ok(Number.isFinite(city.indexSliceMs));
  city.onTileLoaded(tile=>calls.push('indexed '+tile.tx));
  const loading = city.ensureTiles(4800,100);
  await opened.promise;
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls, ['get 0.json','get 1.json','open 0.json']);
  slow.resolve({ok:true,json:async()=>({})});
  await loading;
  assert.deepEqual(calls.slice(-3), ['indexed 0','open 1.json','indexed 1']);
});

test('after interruption the chosen quality, range, API and pedestrian budget remain intact', async () => {
  assert.equal(RECOVERY, 'Načítám mapu');
  const saved = JSON.stringify({ preset:'ultra', resScale:1, graphicsApi:'webgpu', v:2 });
  globalThis.localStorage = {getItem:k=>k==='atc-settings-mobile' ? saved : null};
  globalThis.location = new URL('https://example.invalid/');
  const dom = new Proxy(()=>{}, {
    get(_, key) {
      if (key === 'length') return 0;
      if (key === Symbol.iterator) return [][Symbol.iterator].bind([]);
      if (key === 'value') return '';
      return dom;
    },
    set:()=>true, apply:()=>dom,
  });
  globalThis.document = globalThis.window = dom;
  const settings = await import('../js/settings.js');
  const { crowdBudget } = await import('../js/pedestrian-groups.js');
  settings.initSettings(()=>{});
  const s = settings.getSettings();
  assert.deepEqual([s.graphicsApi,s.preset,s.viewChunks,s.resScale,s.shadows,crowdBudget(s)],
    ['webgpu','ultra',6,1,true,124]);
});
