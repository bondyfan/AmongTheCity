import { test } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { freeCaptions, features, freeShots, inserts, openingLength, openingTimeout, shots } from '../js/welcome/film/cut.js';
import { downtown } from '../js/welcome/film/downtown.js';
import { paving } from '../js/welcome/film/paving.js';
import { createWelcome } from '../js/welcome/flow.js';
import { picture, reelCuts, reelLength } from '../js/welcome/film/reel-cut.js';
register(new URL('./three-alias.mjs', import.meta.url));
const { Group, PerspectiveCamera, Scene } = await import('three');
const { direct } = await import('../js/welcome/film/director.js');

function run({ mobile = false, reduced = false, missing = [], videos = true, missingVideo, skip, pause, breakChase, stuck, terminal, buffering = false, reel = false } = {}) {
  const scene = new Scene(), camera = new PerspectiveCamera(65, 16/9, .15, 750);
  const ctx = { scene, camera, world: {}, player: { y: 1, pos: { x: 0, z: 0 } },
    finishFilm() { ended++; } };
  let ended = 0, now = 0, left = 0, last, closed = 0, pauses = 0, flightClosed = 0, lit = false;
  const order = [], starts = [], times = [], requests = [], warmed = [], views = [], problems = [];
  const score = [], cues = [], live = [], walk = [], bus = [];
  const centre = [], squareLookups = [], decoderClosed = [];
  const yard = [], blocks = [];
  const dialogue = [], train = [], retired = [];
  ctx.releaseFilmView = frames => retired.push([last,frames,times.at(-1)?.[1]]);
  const factories = {};
  for (const [i, shot] of [...shots, ...features].entries()) {
    if (missing.includes(shot.name)) continue;
    factories[shot.name] = ({root}) => ({
      sample(t, from, to) {
        if (shot.name === 'arrival' && !train.length) train.push(last);
        if (breakChase && shot.name === 'pursuit' && t > 2) return null;
        if (shot.name === 'miru' && t < 0) walk.push(t);
        if (shot.name === 'terminal' && t < 0) bus.push(t);
        if (shot.feature) live.push({name:shot.name,t,from,to});
        if (shot.name === 'kitchen' && !root.visible) warmed.push([last, t]);
        return { eye: [i, 4, 1], target: [0, 3, 0], fov: 40 };
      },
    });
  }
  if (terminal) factories.terminal = terminal;
  function show(name) {
    if (last !== name) order.push(last = name);
  }
  const opening = {
    reel,
    montage: reel ? undefined : {
      ready(i) { return videos && i !== missingVideo; },
      prepare(i) { requests.push(i); },
      play(i, visible) { this.visible = visible; left = [13, 37, 19][i]; return videos && i !== missingVideo; },
      dispose() { decoderClosed.push(last); },
      update() { if (!stuck) this.visible(); return stuck || --left > 0; },
      pause() { pauses++; },
    },
    createFlights({root}) {
      root.add(new Group());
      return {
        prepare(name) { starts.push(name); },
        sample(name, u, from, to) {
          views.push({name, u, from, to});
          if (name === 'window' && u < .2 && (!lit || !scene.getObjectByName('welcome-film/kitchen')?.visible))
            problems.push('lost apartment');
          return { ...(to || from), interior:false };
        },
        dispose() { flightClosed++; },
      };
    },
    dispose() { closed++; },
  };
  const film = direct(ctx, factories, {
    mobile, reduced, opening, now: () => now,
    sites: { ready(name) { if (name === 'palac') squareLookups.push(last); return true; },
      interior(point) { return lit = point[1] === 3; }, leave() { lit = false; },
      prepareYard() {
        if (!yard.length) yard.push(['hold',last]);
        return {prepareDoors(){ yard.push(['doors',last]); }};
      },
      releaseYard() { yard.push(['release',last]); },
      prepareCentre() { centre.push(last); return {advance(u){ blocks.push(u); }}; } },
    overlay: { show(t, name) { show(name); }, insert: show, dispose() {} },
    sound: {
      pending() { return buffering && now < .22; },
      prepareDialogue() { dialogue.push([last,score.length]); },
      pause() {}, sync(t) { times.push([last, t]); },
      syncInsert(name,t) {
        cues.push([name,t]);
        const incoming = scene.getObjectByName('welcome-film/miru');
        if (name==='cigarette' && incoming && incoming.visible !== (t >= features.find(s=>s.name==='cigarette').duration-.65))
          problems.push('unexpected pedestrian entrance');
      },
      startScore() { score.push('start'); }, pauseScore() { score.push('pause'); },
      resumeScore() { score.push('resume'); }, dispose() { score.push('dispose'); },
    },
  });
  if (mobile && buffering) {
    const restore = film.primeOpening();
    assert.equal(typeof restore,'function');
    assert.deepEqual(score,[]);
    restore();
    assert.equal(camera.fov,65);
  }
  let paused = false;
  const primed = new Set();
  for (let frame = 0; frame < 2300 && !ended; frame++) {
    now += .05;
    film.update(.05);
    film.afterCamera();
    if (film.coversWorld) {
      assert.match(last,/^montage-[012]$/);
      const restore = film.primeCut();
      if (restore) {
        assert.notEqual(last,'montage-0');
        assert.ok(!primed.has(last));
        primed.add(last);
        restore();
      }
      assert.equal(camera.fov,65);
    } else film.presented();
    if (last === 'window' && camera.far !== 14) problems.push('lost window depth');
    if (skip === (last || 'loading')) { film.skip(); film.skip(); }
    if (!paused && last && pause === last) {
      film.pause(); film.pause();
      paused = true;
      now += 120;
    }
  }
  assert.equal(ended, 1);
  assert.equal(closed, 1);
  assert.equal(camera.far, 750);
  assert.equal(camera.fov, 65);
  assert.deepEqual(scene.children, []);
  assert.deepEqual(problems, []);
  assert.equal(lit, false);
  assert.equal(flightClosed, +!!starts.length);
  return { order, times, requests, starts, views, pauses, warmed, score, cues, live, walk, bus, centre, squareLookups, decoderClosed, dialogue, train, primed, retired, yard, blocks };
}

const order = ['montage-0','arrival','island','pernerka','mason','hockey','kitchen','window','montage-1',
  'palac','cigarette','miru','pursuit','montage-2','street','station','terminal'];

test('Ultra master uses all 3521 pictures in order before the playable camera',()=>{
  assert.equal(reelLength,3521/60);
  assert.deepEqual(reelCuts.map(c=>c.name),order.slice(0,-3));
  for (const cut of reelCuts) {
    assert.equal(picture(cut.first/60).local,0);
    assert.equal(picture((cut.first+cut.count-1)/60).name,cut.name);
  }
  assert.equal(picture(reelLength).name,'montage-2');
});

test('the station handoff on both platforms needs no downtown, train, kitchen or second score',()=>{
  for (const mobile of [false,true]) {
    const r=run({mobile,reel:true,buffering:true});
    assert.deepEqual(r.order,order.slice(-3));
    assert.deepEqual(r.score,['resume','dispose']);
    assert.deepEqual(r.starts,['station']);
    for (const key of ['requests','centre','squareLookups','yard','train','warmed','live'])
      assert.deepEqual(r[key],[],key);
  }
});

test('only the mobile sweep retires the old platform view before the horizon opens',()=>{
  const platform=run({mobile:true}).retired.filter(([name])=>name==='terminal');
  assert.equal(platform.length,1);
  const [,frames,time]=platform[0];
  assert.equal(frames,30);
  const local=time-shots.at(-1).start;
  assert.ok(local>=6.4 && local<7.5);
  assert.deepEqual(run().retired,[]);
  assert.deepEqual(run({mobile:true,skip:'terminal'}).retired.filter(([name])=>name==='terminal'),[]);
});

test('mobile prepares one live view before video, and starts dialogue on the first picture', () => {
  const reel = run({mobile:true,buffering:true});
  assert.deepEqual(reel.order,order);
  assert.deepEqual(reel.dialogue,[['montage-0',1]]);
  assert.deepEqual(reel.train,[undefined]);
  const live = run({mobile:true,buffering:true,videos:false});
  assert.deepEqual(live.train,[undefined]);
  assert.deepEqual(live.dialogue,[[undefined,0]]);
  const failed = run({mobile:true,missingVideo:0});
  assert.equal(failed.order[0],'arrival');
  assert.deepEqual(failed.dialogue,[[undefined,0]]);
});

test('mobile retains every shot and cue without holding the flat and downtown behind the train', () => {
  const r = run({mobile:true});
  assert.deepEqual(r.order,order);
  assert.deepEqual([...r.primed],['montage-1','montage-2']);
  assert.deepEqual(r.score,['start','dispose']);
  assert.deepEqual(r.starts,['island','window','station']);
  assert.deepEqual(r.cues.map(([name])=>name), run().cues.map(([name])=>name));
  // Pre-roll runs before overlay.show. These labels are the preceding cuts.
  assert.deepEqual(r.warmed,[['pernerka',0]]);
  assert.deepEqual(r.centre,['montage-1']);
  assert.equal(r.squareLookups[0],'montage-1');
  assert.deepEqual(r.decoderClosed,['montage-2']);
  assert.deepEqual(run({mobile:true, skip:'montage-0'}).centre,[]);
  assert.deepEqual(run({mobile:true, videos:false}).order,order.filter(name=>!name.startsWith('montage')));
});

test('the courtyard is held from the flat pre-roll through the cut, independently of video', () => {
  for (const missingVideo of [undefined,0]) {
    const r = run({mobile:true,missingVideo});
    assert.deepEqual(r.yard,[['hold','pernerka'],['release','window']]);
    assert.deepEqual(r.centre,['montage-1']);
  }
  const live = run({mobile:true,missingVideo:1});
  assert.deepEqual(live.yard,[['hold','pernerka'],['doors','kitchen'],['release','window']]);
  assert.deepEqual(live.requests,[1,1,2]);
  assert.equal(live.blocks[0],0);
  assert.ok(live.blocks.some(u=>u>0 && u<1));
  assert.equal(live.blocks.at(-1),1);
  assert.deepEqual(run().yard,[]);
});

test('mobile can leave the window without streaming the square and tolerates missing video', () => {
  const skip = run({mobile:true, skip:'window'});
  assert.deepEqual(skip.centre,[]);
  assert.deepEqual(skip.squareLookups,[]);
  const middle = run({mobile:true, missingVideo:1});
  assert.deepEqual(middle.centre,['window']);
  assert.deepEqual(middle.order,order.filter(name=>name!=='montage-1'));
  const title = run({mobile:true, missingVideo:2});
  assert.deepEqual(title.decoderClosed,['pursuit']);
  assert.deepEqual(title.order,order.filter(name=>name!=='montage-2'));
  assert.deepEqual(run().decoderClosed,[]);
});

test('free cut follows media completion, rehearses the apartment, and resumes each live cue once', () => {
  const r = run({ pause:'montage-1' });
  assert.deepEqual(r.order, order);
  assert.deepEqual(r.requests, [1,2]);
  assert.equal(r.pauses, 1);
  assert.deepEqual(r.score, ['start','pause','resume','dispose']);
  assert.deepEqual(r.starts, ['window','island','station']);
  assert.ok(r.warmed.filter(([name]) => name == null).length >= 3);
  assert.ok(r.warmed.some(([name,t]) => name === 'montage-0' && t === 3));
  for (const [name,t] of r.times) {
    const shot = shots.find(s => s.name === name);
    assert.ok(shot && t >= shot.start && t < shot.end);
  }
  for (const [start,end] of freeCaptions) assert.ok(r.times.some(([,t]) => t >= start && t < end));
  for (const name of ['pernerka','palac']) {
    assert.equal(r.times.find(([n]) => name === n)[1], shots.find(s => s.name === name).start);
  }
  for (const name of ['pernerka','mason']) {
    const original = shots.find(s => s.name === name);
    const cut = freeShots.find(s => s.name === name);
    const times = r.times.filter(([n]) => name === n).map(([,t]) => t);
    assert.ok(Math.abs((cut.end-cut.start)*2 - (original.end-original.start)) < 1e-8);
    assert.ok(times[0] >= cut.start && times[0] < cut.start+.05);
    assert.ok(times.at(-1) < cut.end && times.at(-1) >= cut.end-.051);
  }
  const dinner = r.times.filter(([name]) => name === 'kitchen').map(([,t]) => t);
  assert.ok(dinner[0] >= 6.6 && dinner[0] < 6.651);
  assert.ok(dinner.at(-1) >= 9.549 && dinner.at(-1) < 9.6);
  assert.equal(inserts.find(s => s.name === 'hockey').duration, 3);
  assert.equal(inserts.find(s => s.name === 'window').duration, 2.4);
  const first = name => r.views.find(s => s.name === name);
  assert.equal(first('window').from.eye[0], 1);
  assert.equal(first('island').to.eye[0], 2);
  assert.equal(first('station').from.eye[0], 6);
  assert.equal(first('station').to.eye[0], 7);
  assert.ok(Math.abs(r.bus[0]+7.6)<1e-8);
  assert.ok(r.bus.every((t,i)=>!i || Math.abs(t-r.bus[i-1]-.05)<1e-8));
  const firstOnFoot=r.times.find(([n])=>n==='terminal')[1]-shots.at(-1).start;
  assert.ok(Math.abs(firstOnFoot-r.bus.at(-1)-.05)<1e-8);
  assert.ok(r.bus.at(-1) > -.051);
  assert.equal(r.bus.length, r.times.filter(([name])=>name==='street').length + r.cues.filter(([name]) => name === 'station').length);
  const drop = r.live.find(s=>s.name==='cigarette' && s.from);
  assert.equal(drop.from.eye[0], 4);
  assert.equal(drop.to.eye[0], 5);
  assert.ok(r.walk[0] >= -.651 && r.walk[0] < -.59);
  assert.ok(r.walk.at(-1) > -.051);
  for (const cut of inserts.filter(s=>s.name)) {
    const times = r.cues.filter(([name])=>name===cut.name).map(([,t])=>t);
    if (cut.name==='station') assert.ok(times[0]>=0 && times[0]<.051);
    else assert.equal(times[0], 0);
    assert.ok(times.at(-1) >= cut.duration-.051 && times.at(-1) < cut.duration);
    assert.ok(times.every((t,i)=>!i || t > times[i-1]));
  }
});

test('a free berth lets the real boarding cast approach during the station flight', async () => {
  const {createShot} = await import('../js/welcome/film/terminal/index.js');
  const original = globalThis.document;
  const paint = new Proxy({}, {get:(_,key)=>key==='measureText' ? ()=>({width:200}) : ()=>{}});
  const frames = [];
  try {
    globalThis.document ??= {createElement:()=>({getContext:()=>paint})};
    const r = run({terminal(params) {
      const actor = createShot(params);
      const axle = params.root.getObjectByName('terminal-bus');
      return {...actor, sample(t) {
        const view = actor.sample(t);
        if (t < 0 || (t < .051 && frames.length)) frames.push({t,x:axle.position.x,view});
        return view;
      }};
    }});
    assert.equal(r.order.at(-1), 'terminal');
    assert.ok(Math.abs(frames[0].t+7.6)<1e-8);
    assert.ok(frames.at(-1).t>=0 && frames.at(-1).t<.051);
    assert.ok(frames[0].x - frames.at(-1).x > 18);
    for (const [i,frame] of frames.entries()) {
      if (!i) continue;
      assert.ok(frame.x <= frames[i-1].x);
      assert.ok(Math.abs(frame.t-frames[i-1].t-.05)<1e-8);
      assert.notDeepEqual(frame.view.eye,frames[i-1].view.eye);
    }
  } finally {
    if (original) globalThis.document = original;
    else delete globalThis.document;
  }
});

test('the mall and chase keep their own city blocks until the last relevant cut', () => {
  let releases = 0;
  const world = {built:new Map(),mats:{ortho:{holdTiles:()=>({release(){releases++;}})}}};
  const hold = downtown(world, true);
  const complete = world._streamHold;
  assert.deepEqual([...complete.cells.keys()].slice(0,2), ['7,-5','8,-5']);
  const chase = ['1,-2','2,-2','2,-3','3,-2','3,-3'];
  assert.ok(chase.every(key=>complete.cells.get(key)?.lod==='full'));
  hold.releaseCentre();
  assert.notEqual(world._streamHold,complete);
  assert.deepEqual([...world._streamHold.cells.keys()],chase);
  hold.release();
  assert.equal(world._streamHold,undefined);
  assert.equal(releases,1);
  const other = world._streamHold = {cells:new Map()};
  const skipped = downtown(world,true);
  skipped.releaseCentre();
  skipped.release();
  assert.equal(world._streamHold,other);
});

test('one continuous score across unavailable media, failed pursuit, and an unresponsive decoder', () => {
  for (const args of [{videos:false}, {breakChase:true}, {stuck:true}, {missing:features.map(s=>s.name)}]) {
    const r = run(args);
    assert.deepEqual(r.score, ['start','dispose']);
    assert.equal(r.order.at(-1),'terminal');
    assert.equal(r.order.filter(name=>name==='pursuit').length, args.missing ? 0 : 1);
  }
  assert.deepEqual(run({pause:'cigarette'}).score, ['start','pause','resume','dispose']);
  assert.deepEqual(run({reduced:true}).score, ['dispose']);
  assert.deepEqual(run({skip:'loading'}).score, ['dispose']);
});

test('missing media, missing live scenes and reduced motion skip only the corresponding inserts', () => {
  assert.deepEqual(run({videos:false}).order, order.filter(s => !s.startsWith('montage')));
  assert.deepEqual(run({reduced:true}).order, shots.map(s => s.name));
  const absent = ['kitchen','palac','terminal'];
  const r = run({missing: absent});
  assert.deepEqual(r.order, order.filter(s => !['hockey','kitchen','window','palac','station'].includes(s)));
  assert.ok(r.times.every(([,t]) => t < 6.6 || t >= 13.4));
});

test('skip cleans up once on every chapter, live shot, flight and covered frame', () => {
  for (const skip of ['loading', ...order]) {
    const r = run({skip});
    assert.equal(r.order.at(-1), skip === 'loading' ? undefined : skip);
  }
});

test('skip before readiness abandons both downloads without an early save or a late mount', () => {
  const calls = [];
  let ready = false;
  const f = createWelcome({camReset(){}}, {
    modules: { filmSound:{dispose:()=>calls.push('audio')}, opening:{dispose:()=>calls.push('video')},
      film:()=>calls.push('mount') },
    ready:()=>ready, active:()=>true, cinema(){},
    free:{opening:'start',finish:()=>calls.push('finish')},
  });
  f.skip(); f.skip();
  f.update(.05);
  assert.deepEqual(calls, ['audio','video']);
  ready = true;
  f.update(.05);
  f.dispose();
  assert.deepEqual(calls, ['audio','video','finish']);
});

test('the safety timeout allows the full cut and ignores time spent hidden', () => {
  assert.ok(Math.abs(openingLength - 75.725) < .001);
  assert.equal(openingTimeout, 96);
  let ready = true, finishes = 0;
  const f = createWelcome({camReset(){},loanCar:{},trains:{}}, {
    modules:{opening:{reduced:false},film:()=>({update(){}})}, ready:()=>ready, active:()=>true, cinema(){},
    free:{opening:'start',finish:()=>finishes++},
  });
  f.update(.05);
  f.update(.05, 92);
  ready = false;
  f.update(.05, 90);
  assert.equal(finishes, 0);
  ready = true;
  f.update(.05, 17);
  assert.equal(finishes, 1);
  f.dispose();
});

test('covered frames retain the new apartment uploads through the train and release them at teardown', async () => {
  const { ResourceCache } = await import('../js/webgpu/geometry.js');
  const { rehearsal } = await import('../js/welcome/film/rehearsal.js');
  const { BufferGeometry, Texture } = await import('three');
  const cache = new ResourceCache();
  const street = new BufferGeometry(), table = new BufferGeometry(), map = new Texture();
  const stub = size => ({size, destroy() {}});
  cache.get(street).vertices = stub(56 * 1024 * 1024);
  const set = {root:new Group(),actor:{sample:()=>({eye:[1,1,1],target:[0,0,0],fov:50})}};
  const warm = rehearsal({ctx:{filmCache:()=>cache},mobile:true,prepare:()=>set,rig:{frame(){}}});
  for (let i=0; i<5; i++) {
    warm.advance(0);
    warm.prime();
    cache.advance();
    cache.get(street);
    if (i===2) {
      cache.get(table).vertices = stub(10000);
      cache.get(map).texture = { width:128, height:128, destroy() {} };
    }
  }
  warm.end();
  for (let i=0; i<420; i++) { warm.advance(2); cache.advance(); }
  assert.ok(!cache.items.has(street) && cache.items.has(table) && cache.items.has(map));
  table.dispose();
  for (let i=0; i<70; i++) { warm.advance(5); cache.advance(); }
  assert.ok(!cache.items.has(table));
  warm.dispose();
  for (let i=0; i<180; i++) cache.advance();
  assert.equal(cache.items.size, 0);
});

test('the station already visible at boot survives the rain montage, then ages out', async () => {
  const { ResourceCache } = await import('../js/webgpu/geometry.js');
  const { rehearsal } = await import('../js/welcome/film/rehearsal.js');
  const { BufferGeometry } = await import('three');
  const cache = new ResourceCache(), station = new BufferGeometry(), shadow = new BufferGeometry();
  cache.get(station).vertices = {size: 60 * 1024 * 1024, destroy() {}};
  cache.get(shadow).vertices = {size: 102 * 1024 * 1024, destroy() {}};
  let visible;
  const warm = rehearsal({ctx:{filmCache:()=>cache},prepare:shot=>({
    root:new Group(), actor:{sample:()=>({eye:[1,1,1],target:[0,0,0],fov:50,name:shot.name})}
  }),rig:{frame:view=>{visible=view.name;}}});
  for (let frame=0; frame<450; frame++) {
    warm.advance(.001);
    warm.underVideo(0, frame/60);
    cache.advance();
    if (visible === 'kitchen') cache.get(shadow);
    if (visible === 'arrival') cache.get(station);
  }
  warm.end();
  assert.equal(visible,'arrival');
  for (let i=0; i<216; i++) { warm.advance(.001); cache.advance(); }
  assert.ok(!cache.items.has(shadow));
  assert.ok(cache.items.has(station));
  for (let i=0; i<260; i++) { warm.advance(7); cache.advance(); }
  assert.ok(!cache.items.has(station));
  warm.dispose();
});

test('one decoded atlas is shared, restored at handoff and closed on a late skip', async () => {
  const { ResourceCache } = await import('../js/webgpu/geometry.js');
  const { rehearsal } = await import('../js/welcome/film/rehearsal.js');
  const { Texture } = await import('three');
  const original = globalThis.createImageBitmap;
  try {
    for (const skip of [true,false]) {
      const cache = new ResourceCache(), image = {naturalWidth:1792};
      const set = {root:new Group(),actor:{sample:()=>({eye:[1,1,1],target:[0,0,0],fov:50})}};
      const warm = rehearsal({ctx:{filmCache:()=>cache},prepare:()=>set,rig:{frame(){}}});
      let opened = 0, closed = 0;
      const bitmap = {close() { closed++; }};
      globalThis.createImageBitmap = async () => { opened++; return bitmap; };
      const atlas = new Texture(image);
      const crowd = Array.from({length:5}, () => Object.assign(atlas.clone(), {sharedAtlas:atlas}));
      warm.underVideo(0, .6);
      cache.advance();
      warm.advance(0);
      cache.advance();
      for (const tile of crowd) cache.get(tile).image = image;
      warm.advance(0);
      if (skip) warm.dispose();
      await Promise.resolve();
      assert.equal(opened, 1);
      if (!skip) for (const tile of crowd) {
        assert.equal(tile.image, bitmap);
        cache.get(tile).image = bitmap;
      }
      warm.dispose();
      assert.equal(closed, 1);
      assert.equal(atlas.image, image);
      for (const tile of crowd) assert.equal(cache.get(tile).image, image);
    }
  } finally {
    if (original) globalThis.createImageBitmap = original;
    else delete globalThis.createImageBitmap;
  }
});

test('paving survives material replacement and cleans up on either side of async decode', async () => {
  const original = globalThis.createImageBitmap;
  try {
    for (const skip of [false,true]) {
      const seen = [], closed = [], items = new Map();
      const image = src => ({src,width:2048,height:2048,naturalWidth:2048});
      const variant = () => ({granite:{value:{image:image('stone')}}, facets:{value:{image:image('normal')}}});
      let roadMaps = variant();
      const chunk = {traverse:visit => visit({material:{userData:{roadMaps}}})};
      const road = paving({world:{built:new Map([['12,-6',chunk]])},filmCache:()=>({items})});
      globalThis.createImageBitmap = async img => {
        seen.push(img.src);
        return {width:img.width,height:img.height,close(){closed.push(img.src);}};
      };
      for (let frame=0; frame<10; frame++) {
        road.request(true);
        road.render();
      }
      if (skip) road.dispose();
      await Promise.resolve();
      assert.deepEqual(seen, ['stone','normal']);
      roadMaps = variant();
      const map = roadMaps.granite.value, before = map.image;
      const other = roadMaps.facets.value, replacement = image('new');
      road.request(false);
      road.render();
      assert.equal(map.image === before, skip);
      items.set(map,{image:map.image});
      other.image = replacement;
      road.dispose();
      road.dispose();
      assert.equal(map.image, before);
      assert.equal(items.get(map).image, before);
      assert.equal(other.image, replacement);
      assert.deepEqual(closed, ['stone','normal']);
    }
  } finally {
    if (original) globalThis.createImageBitmap = original;
    else delete globalThis.createImageBitmap;
  }
});
