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

test('powerful and tightly capped machines can reach Ultra without exceeding refresh', () => {
  for (const fps of [120,60,50,40,30,29.97]) {
    const {q,at,changes} = run();
    assert.equal(q.preset,'medium');
    at(fps,40);
    assert.deepEqual(changes,[[3,1],[4,1]],String(fps));
  }
  const phone = run({mobile:true});
  assert.deepEqual([phone.q.preset,phone.q.ratio],['low',.75]);
  phone.at(60,55);
  assert.equal(phone.q.preset,'ultra');
});

test('initial settling is separate from the six seconds below 30, brief stalls do not count', () => {
  const {q,at,frame,changes} = run();
  at(20,1.8);
  at(20,5.95);
  assert.deepEqual(changes,[]);
  at(20,.10);
  assert.deepEqual(changes,[[1,1]]);
  assert.equal(q.preset,'low');
  at(60,14.9);
  assert.equal(q.level,1);
  at(60,5);
  assert.equal(q.level,2);
  at(60,45);
  assert.equal(q.preset,'ultra');
  frame(460);
  at(18,3);
  at(60,3);
  assert.equal(q.preset,'ultra');
});

test('film, menu, hidden tab and long streaming gaps invalidate partial windows', () => {
  const {q,at,frame,changes} = run();
  for (let i=0;i<5;i++) {
    at(25,6);
    q.sample(null);
    frame(3000);
    at(25,6);
    frame(800);
  }
  assert.deepEqual(changes,[]);
  at(25,9);
  assert.equal(q.level,1);
});

test('a failed promotion is rolled back, with no oscillation near the boundary', () => {
  const {q,at,changes} = run();
  at(60,6);
  assert.equal(q.preset,'high');
  at(48,9);
  assert.equal(q.preset,'medium');
  for (let i=0; i<10; i++) { at(59,3); at(46,2); }
  assert.deepEqual(changes,[[3,1],[2,1]]);
});

test('prolonged slowdown reduces distance first, recovery takes longer', () => {
  const {q,at,changes} = run();
  at(60,20);
  at(40,8);
  assert.equal(q.preset,'ultra');
  at(40,6);
  assert.equal(q.preset,'high');
  at(60,12);
  assert.equal(q.preset,'high');
  at(60,8);
  assert.deepEqual(changes,[[3,1],[4,1],[3,1],[4,1]]);
});

test('weak CPU restores a fruitless scale trial, fixed resolution is never touched', () => {
  for (const scale of [true,false]) {
    const {q,at,changes} = run({scale});
    at(17,70);
    assert.equal(q.level,0);
    assert.equal(q.ratio,1);
    assert.equal(changes.some(([,ratio])=>ratio!==1),scale);
    assert.equal(q.target,30);
    at(17,120);
    assert.equal(changes.filter(([,ratio])=>ratio!==1).length,scale ? 1 : 0);
  }
});

test('a scale trial with measurable benefit can preserve shadows and detail', () => {
  const {q,at} = run();
  at(60,3);
  at(44,12);
  assert.equal(q.ratio,.875);
  at(54,8);
  assert.equal(q.preset,'medium');
  assert.equal(q.ratio,.875);
  at(60,19);
  assert.equal(q.ratio,1);
});

test('one fast second after a resize does not justify a permanently softer image', () => {
  const {q,at} = run();
  at(60,3);
  at(45,11);
  assert.equal(q.ratio,.875);
  at(51,1.1);
  at(45,4);
  assert.equal(q.ratio,1);
});

test('even a very fast starting machine need only sustain its target after promotion', () => {
  const {q,at} = run();
  at(120,6);
  at(75,6);
  at(60,10);
  assert.equal(q.preset,'ultra');
});

test('when reducing detail fails to improve stable play above 30, restore the light', () => {
  const {q,at} = run({scale:false});
  at(60,3);
  at(38,13);
  assert.equal(q.level,1);
  at(38,8);
  assert.equal(q.level,2);
  assert.equal(q.target,30);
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
  assert.deepEqual(sizes,[.875,1,.75]);
  display.resize(800,600,2,2,.75);
  frames(true);
  assert.equal(sizes.at(-1),2);
});

test('only validated estimates from compatible device conditions can be reused', () => {
  const hint = {v:1,level:4,ratio:.875,pixels:900000,scale:0,gi:true};
  assert.ok(usableEstimate(hint,900000,0,true));
  assert.equal(usableEstimate(hint,1800000,0,true),false);
  assert.equal(usableEstimate(hint,900000,1,true),false);
  assert.equal(usableEstimate(hint,900000,0,false),false);
  for (const change of [{v:0},{level:7},{level:'1'},{ratio:2},{pixels:null}])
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
  for(let i=0;i<180;i++) restart.frame(i*50);
  assert.equal(s.preset,'low');
  assert.ok(s.ortho && s.tramMasts && s.shadows && s.ao);
  restart.pick('custom');
  assert.equal(s.customBase,'low');
  assert.equal(restart.choice,'custom');
});
