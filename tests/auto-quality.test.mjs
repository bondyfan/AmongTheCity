import test from 'node:test';
import assert from 'node:assert/strict';
import { AutoQuality, usableEstimate } from '../js/auto-quality.js';
import { GameDisplay, AUTO_SCALE } from '../js/gamedisplay.js';
import { QualityControl } from '../js/settings-quality.js';

function run({ mobile=false, scale=true, hint }={}) {
  const q = new AutoQuality(mobile, scale, hint);
  let t = 0;
  const changes = [];
  function frame(ms) {
    const result = q.sample(t += ms);
    if (result && result !== 'stable') changes.push([q.level,q.ratio]);
  }
  frame(1);
  return { q, frame, changes, at(fps, seconds) {
    for (let i=0; i<Math.round(fps*seconds); i++) frame(1000/fps);
  } };
}

test('the first step is the first presented frame after six full seconds strictly below 35', () => {
  for (const fps of [10, 20, 29.97, 30, 31, 32, 33, 34, 34.9, 34.999]) {
    const {q,frame,changes} = run();
    for (let i=1; i<Math.ceil(fps*6); i++) frame(1000/fps);
    assert.deepEqual(changes,[],String(fps));
    frame(1000/fps);
    assert.deepEqual(changes,[[2,.875]],String(fps));
    assert.equal(q.preset,'medium');
  }
});

test('35.0, fractional rates above it and settled 40–50 never trim the current Ultra tier', () => {
  for (const fps of [35, 35.001, 35.1, 39.9, 40, 45, 48, 50]) {
    const {at,changes} = run({hint:{level:4,ratio:1}});
    at(60,12);
    at(fps,70);
    assert.deepEqual(changes,[],String(fps));
  }
});

test('brief drops separated by full or partial recoveries do not add up', () => {
  for (const seconds of [1, .5, .2]) {
    const {at,changes} = run({hint:{level:4,ratio:1}});
    for (let i=0; i<8; i++) { at(30,5.8); at(35,seconds); }
    assert.deepEqual(changes,[],String(seconds));
  }
  const {at,changes} = run();
  for (let i=0; i<30; i++) { at(24,.5); at(45,.5); }
  assert.deepEqual(changes,[]);
});

test('a recovery starting 50 ms before the deadline prevents a speculative drop', () => {
  for (const fps of [35,60]) {
    const {at,changes} = run();
    at(20,5.95);
    at(fps,1);
    at(30,5.9);
    assert.deepEqual(changes,[]);
    at(30,1);
    assert.deepEqual(changes,[[2,.875]]);
  }
});

test('alternating frame times use actual throughput, not the mean of instantaneous rates', () => {
  for (const fps of [34,35,36]) {
    const {frame,changes} = run();
    for (let i=0;i<fps*3;i++) { frame(1000/60); frame(2000/fps-1000/60); }
    assert.deepEqual(changes,fps<35 ? [[2,.875]] : [],String(fps));
  }
});

test('film, menu, hidden tab, clock reset and long streaming gaps invalidate partial windows', () => {
  const {q,at,frame,changes} = run({scale:false});
  for (const gap of [null,NaN,0,-1,250,460,800,3000]) {
    at(30,5.9);
    if (!Number.isFinite(gap)) { q.sample(gap); frame(1); }
    else frame(gap);
  }
  assert.deepEqual(changes,[]);
  at(30,6);
  assert.deepEqual(changes,[[1,1]]);
});

test('a stable display below the floor or a CPU limit triggers one trial and one restoration', () => {
  for (const scale of [true,false]) for (const fps of [17,29.97,30,34.9]) {
    const {q,at,changes} = run({scale});
    at(fps,150);
    assert.deepEqual(changes,[scale ? [2,.875] : [1,1],[2,1]],String(fps));
    assert.equal(q.preset,'medium');
    q.sample(null);
    at(fps,60);
    assert.equal(changes.length,2);
  }
});

test('every tier checks the benefit, even at Ultra, and a changed load permits a new trial', () => {
  const {at,changes,q} = run({hint:{level:4,ratio:1}});
  at(30,75);
  assert.deepEqual(changes,[[3,1],[4,1]]);
  at(20,7);
  assert.equal(q.preset,'high');
  at(41,25);
  assert.deepEqual(changes,[[3,1],[4,1],[3,1]]);
});

test('a single good second after settling does not justify a permanently softer image', () => {
  const {at,changes} = run();
  at(30,7);
  at(60,1);
  at(30,20);
  assert.deepEqual(changes,[[2,.875],[2,1]]);
});

test('a noisy CPU ceiling and a transient gain cannot cascade into further reductions', () => {
  const {at,changes} = run({hint:{level:4,ratio:1}});
  for (const fps of [31,33,33,25,34,28]) at(fps,1);
  at(27,1.9); // wait for the scene to settle
  for (const fps of [34,34,33,29,28,30]) at(fps,1);
  at(30,60);
  assert.deepEqual(changes,[[3,1],[4,1]]);
});

test('a pause during a reduction requires fresh evidence for the whole benefit check', () => {
  const {q,at,changes} = run();
  at(30,6);
  at(40,3);
  q.sample(null);
  at(30,2.9);
  assert.deepEqual(changes,[[2,.875]]);
  at(30,1);
  assert.deepEqual(changes,[[2,.875],[2,1]]);
});

test('further steps require another full six seconds after settling and a real gain', () => {
  const {at,changes} = run();
  at(24,6);
  at(30,6.8);
  assert.deepEqual(changes,[[2,.875]]);
  at(30,.3);
  assert.deepEqual(changes,[[2,.875],[2,.75]]);
  at(40,40);
  assert.equal(changes.length,2);
});

test('a helpful step stays put at 35, then recovers cautiously after sustained headroom', () => {
  const {at,changes,q} = run();
  at(34.9,6.1);
  at(35,40);
  assert.deepEqual(changes,[[2,.875]]);
  at(60,14.9);
  assert.equal(q.ratio,.875);
  at(60,2);
  assert.equal(q.ratio,1);
  at(40,25);
  assert.deepEqual(changes,[[2,.875],[2,1]]);
});

test('a promotion accepts stable 35–48 FPS however high the previous rate was', () => {
  for (const fps of [35,40,48]) {
    const {q,at,changes} = run();
    at(120,4.1);
    assert.equal(q.preset,'high');
    at(fps,60);
    assert.deepEqual(changes,[[3,1]]);
    assert.equal(q.trial,null);
  }
});

test('failed promotion needs six uninterrupted low seconds and stays blocked on the same load', () => {
  const {at,q,changes} = run();
  at(60,4);
  at(30,7.6);
  assert.equal(q.preset,'high');
  at(35,1);
  at(30,5.8);
  assert.equal(q.preset,'high');
  at(30,1.3);
  assert.equal(q.preset,'medium');
  at(60,150);
  assert.deepEqual(changes,[[3,1],[2,1]]);
});

test('powerful machines can still reach Ultra from desktop or mobile starting points', () => {
  for (const fps of [120,60,50]) {
    const {q,at,changes} = run();
    assert.equal(q.preset,'medium');
    at(fps,40);
    assert.deepEqual(changes,[[3,1],[4,1]],String(fps));
  }
  const phone = run({mobile:true});
  assert.deepEqual([phone.q.preset,phone.q.ratio],['low',.625]);
  phone.at(60,15);
  assert.equal(phone.q.ratio,.625);
  phone.at(60,120);
  assert.equal(phone.q.preset,'ultra');
});

test('one owner for the buffer, standalone resolution Auto still works in manual quality', () => {
  const sizes = [];
  const display = new GameDisplay({
    domElement:{style:{},addEventListener(){}},
    setDrawingBufferSize(w,h,r){sizes.push(r);},
    getPixelRatio(){return sizes.at(-1);},
  });
  let stamp = 1;
  function frames(active) {
    for (let i=0;i<90;i++) display.frame(stamp+=40,false,active);
  }
  display.resize(800,600,2,AUTO_SCALE,.875);
  frames(true);
  assert.deepEqual(sizes,[.875]);
  display.resize(800,600,2,AUTO_SCALE);
  frames(false);
  assert.deepEqual(sizes,[.875,1]);
  frames(true);
  frames(false);
  frames(true);
  assert.deepEqual(sizes,[.875,1]);
  frames(true);
  assert.deepEqual(sizes,[.875,1,.875]);
  display.resize(800,600,2,2,.75);
  frames(true);
  assert.equal(sizes.at(-1),2);
});

test('only validated estimates from compatible device conditions can be reused', () => {
  const hint = {v:2,level:4,ratio:.875,pixels:900000,scale:0,gi:true};
  assert.ok(usableEstimate(hint,900000,0,true));
  assert.equal(usableEstimate(hint,1800000,0,true),false);
  assert.equal(usableEstimate(hint,900000,1,true),false);
  assert.equal(usableEstimate(hint,900000,0,false),false);
  for (const change of [{v:0},{v:1},{level:7},{level:'1'},{ratio:2},{pixels:null}])
    assert.equal(usableEstimate({...hint,...change},900000,0,true),false);
});

test('manual choice cancels a trial, Auto has a separate cache, reset and restart', () => {
  const storage=new Map();
  globalThis.innerWidth=1280;
  globalThis.innerHeight=720;
  globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  const presets=Object.fromEntries(['low','medium','high','ultra'].map((name,i)=>[name,{
    viewChunks:i+3, ortho:i>0, tramMasts:i>0, shadows:i>0, ao:i>0,
  }]));
  const s={resScale:0,globalIllumination:true,traffic:120,volume:.31};
  const setup=()=>{
    const control=new QualityControl(s,presets,false,'profile');
    control.onChange=()=>{};
    control.start();
    return control;
  };
  const q=setup();
  for(let i=0;i<370;i++) q.frame(i*1000/60);
  assert.equal(s.preset,'high');
  assert.ok(q.auto.trial);
  assert.equal(storage.size,0);
  q.pick('medium');
  q.recheck();
  for(let i=370;i<3000;i++) q.frame(i*1000/60);
  assert.equal(q.store({...s}).preset,'medium');
  assert.equal(storage.size,0);
  q.pick('auto');
  for(let i=0;i<1800;i++) q.frame(i*1000/60);
  assert.equal(s.preset,'ultra');
  assert.deepEqual(q.store({...s}),{preset:'auto',resScale:0,globalIllumination:true,traffic:120,volume:.31});
  const restart=setup();
  assert.equal(restart.choice,'auto');
  assert.equal(s.preset,'ultra');
  restart.start(true);
  assert.equal(storage.size,0);
  assert.equal(s.preset,'medium');
  s.resScale = 1;
  restart.recheck();
  for(let i=0;i<180;i++) restart.frame(i*50);
  assert.equal(s.preset,'low');
  assert.ok(s.ortho && s.tramMasts && s.shadows && s.ao);
  restart.pick('custom');
  assert.equal(s.customBase,'low');
  assert.equal(restart.choice,'custom');
});

test('phone at two frames per second can still react to sustained pressure',()=>{
  const phone=run({mobile:true});
  phone.at(2,1);
  assert.deepEqual(phone.changes,[]);
  phone.at(2,.5);
  assert.deepEqual(phone.changes,[[0,.5]]);
  phone.at(2,9);
  assert.deepEqual(phone.changes,[[0,.5]]);
  phone.at(60,8);
  assert.equal(phone.q.ratio,.5);
  phone.at(60,24);
  assert.ok(phone.q.ratio>.5);
});

test('phone keeps manual choices and ignores interrupted measurements',()=>{
  const phone=run({mobile:true});
  phone.frame(500);
  phone.frame(1600);
  phone.frame(500);
  phone.q.sample(null);
  phone.frame(500);
  phone.frame(500);
  phone.frame(16);
  phone.at(60,3);
  assert.deepEqual(phone.changes,[]);
  const fixed=run({mobile:true,scale:false,hint:{level:4,ratio:1}});
  fixed.at(2,4);
  assert.deepEqual(fixed.changes,[[0,1]]);
  const standalone=AutoQuality.resolutionOnly(true);
  for (let ms=0;ms<=1500;ms+=500) standalone.sample(ms);
  assert.equal(standalone.ratio,.5);
  assert.equal(standalone.adaptiveDetail,false);
  const desktop=run();
  desktop.at(2,10);
  assert.deepEqual(desktop.changes,[]);
});
