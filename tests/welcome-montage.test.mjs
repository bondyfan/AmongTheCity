import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { resolveObjectURL } from 'node:buffer';
import { audioGraph, initAudio } from '../js/audio.js';
import { createMontage } from '../js/welcome/film/montage.js';

// Simulated DOM, decoder and Web Audio. No game, timers or network requests.
const nodes = [], requests = [], sources = [];
const node = () => ({
  connect(to) { this.to = to; },
  disconnect() { this.to = null; },
  frequency: {}, Q: {},
  gain: {
    events: [],
    setValueAtTime(...args) { this.events.push(args); },
    linearRampToValueAtTime(...args) { this.events.push(args); },
  },
});
const ctx = {
  state: 'running', currentTime: 0, createGain: node, createBiquadFilter: node,
  decodeAudioData: async () => ({ duration: 21.6 }),
  createBufferSource() {
    return {
      ...node(),
      start(at, offset, duration) {
        Object.assign(this, { at, offset, duration });
        sources.push(this);
      },
      stop() { this.stopped = true; },
    };
  },
};
globalThis.window = { AudioContext: class { constructor() { return ctx; } } };
initAudio();
const { film:filmOutput } = audioGraph();
const connection = {};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { connection } });
globalThis.document = {
  body: { append(layer) { layer.isConnected = true; } },
  createElement(tag) {
    const element = {
      tag, style: {}, dataset: {}, isConnected: false, readyState: 4, currentTime: 0,
      buffered: { length: 1, start: () => 0, end: () => 21.6 },
      append(child) { this.child = child; }, remove() { this.isConnected = false; },
      setAttribute() {}, removeAttribute(key) { delete this[key]; },
      load() { this.currentTime = 0; this.loads = (this.loads || 0) + 1; },
      play() { this.paused = false; this.onplaying(); return Promise.resolve(); },
      pause() { this.paused = true; },
    };
    nodes.push(element);
    return element;
  },
};
const layer = () => nodes.findLast(n => n.className === 'wf-montage');
const card = () => nodes.findLast(n => n.className === 'wf-montage-title');
const video = () => nodes.findLast(n => n.tag === 'video');
let film;
beforeEach(t => {
  ctx.currentTime = 0;
  ctx.state = 'running';
  document.hidden = false;
  t.mock.method(performance, 'now', () => ctx.currentTime * 1000);
  globalThis.fetch = async (url, { signal }) => {
    requests.push({ url, signal });
    return { ok: true, arrayBuffer() { return new ArrayBuffer(0); },
      blob() { return new Blob(['compact'], {type:'video/mp4'}); } };
  };
});
afterEach(() => {
  film?.dispose();
  nodes.length = requests.length = sources.length = 0;
  for (const key of Object.keys(connection)) delete connection[key];
});

async function prepare(options = {}, index = 0) {
  film = createMontage(options);
  film.prepare(index);
  assert.equal(film.play(index), false, 'do not block on a pending decode');
  await setImmediate();
  video()?.onloadedmetadata?.();
}

function firstFrame() {
  video().currentTime = .01;
  assert.ok(film.update(.01));
}

test('only the first file loads at start, with no transfer on reduced motion, data saver or slow connection', async () => {
  for (const [options, net] of [[{ reduced:true },{}], [{},{saveData:true}],
    [{},{downlink:1.75}], [{},{effectiveType:'2g'}]]) {
    Object.assign(connection,net);
    await prepare(options);
    assert.equal(film.play(0), false);
    assert.equal(nodes.length + requests.length, 0);
    film.dispose();
    for (const key of Object.keys(net)) delete connection[key];
  }
  for (const [mobile, downlink, height] of [[false,8,'1-1440'],[false,6,720],[true,8,480],[false,3,480]]) {
    connection.downlink = downlink;
    await prepare({ mobile });
    film.prepare(0);
    const compact = height===480 || height===720;
    if (compact) assert.match(video().src,/^blob:/);
    const url = compact ? requests.at(-1).url.href : video().src;
    assert.ok(url.endsWith('/Strih-' + height + '.mp4'));
    assert.equal(video().loads, 1);
    assert.ok(video().muted && video().playsInline && !layer().isConnected);
    assert.ok(requests.at(compact ? -2 : -1).url.href.endsWith('/obraz.mp3'));
    film.dispose();
  }
  assert.equal(requests.length, 7);
  assert.equal(nodes.filter(n => n.tag === 'video').length, 4);
});

test('one decoder switches QHD chapters between live shots and keeps effects on the original timeline', async () => {
  await prepare();
  const decoder = video();
  for (const [i,end,origin] of [[0,8.7,0],[1,6.6,7.8],[2,2.4,19.2]]) {
    const url = decoder.src;
    assert.ok(url.endsWith('/Strih-' + (i+1) + '-1440.mp4'));
    assert.equal(decoder.currentTime,0);
    assert.ok(film.play(i));
    if (i<2) film.prepare(i+1);
    await Promise.resolve();
    assert.equal(video(), decoder);
    assert.equal(decoder.src,url);
    assert.equal(decoder.loads,i+1);
    firstFrame();
    assert.equal(sources.at(-1).offset,origin+.01);
    decoder.currentTime=end;
    assert.equal(film.update(.01),false);
    assert.ok(sources.at(-1).stopped);
  }
  assert.equal(requests.length,1);
  assert.equal(nodes.filter(n => n.tag === 'video').length,1);
});

test('a QHD error before playback cues the same chapter in the compact reel once', async () => {
  await prepare({},1);
  video().onerror();
  assert.equal(film.play(1),false);
  await setImmediate();
  assert.ok(requests.at(-1).url.href.endsWith('/Strih-720.mp4'));
  assert.match(video().src,/^blob:/);
  video().onloadedmetadata();
  assert.equal(video().currentTime,8.7);
  assert.equal(video().loads,2);
  video().onerror();
  assert.ok(!video().src && requests[0].signal.aborted);
});

test('only video effects follow the compact cuts and the original pursuit is skipped', async () => {
  await prepare({mobile:true});
  const src = video().src;
  assert.match(src,/^blob:/);
  const cuts = [[0,8.7,0,7.8],[8.7,15.3,7.8,14.4],[15.3,17.7,19.2,21.6]];
  for (let i=0; i<3; i++) {
    const [start,end,origin,finish] = cuts[i];
    assert.equal(video().currentTime, start);
    assert.equal(film.play(i), true);
    assert.equal(film.play(i), false);
    assert.ok(layer().isConnected);
    if (i<2) film.prepare(i+1);
    await Promise.resolve();
    assert.equal(video().currentTime, start, 'preloading cannot seek the active video');
    assert.equal(sources.length,i,'a parked frame must remain silent');
    video().currentTime += .01;
    film.update(.01);
    const source = sources.at(-1);
    assert.equal(source.to.to, filmOutput);
    assert.equal(source.offset, origin + (video().currentTime-start));
    assert.equal(source.duration, finish - source.offset);
    assert.deepEqual(source.to.gain.events[0], [0,ctx.currentTime]);
    assert.equal(source.to.gain.events.at(-1)[0], 0);
    ctx.currentTime += .7;
    video().currentTime += .7;
    assert.equal(film.update(.01), true);
    assert.equal(video().style.opacity, 1);
    ctx.currentTime += end - start - .7;
    video().currentTime = end;
    assert.equal(film.update(.01), false);
    assert.equal(source.stopped, true);
    assert.ok(video().paused && !layer().isConnected);
  }
  assert.equal(sources.length, 3);
  assert.equal(requests.length, 2);
  assert.equal(video().src,src);
  assert.equal(video().loads,1);
  film.dispose();
  assert.equal(resolveObjectURL(src), undefined);
  assert.ok(sources.at(-1).stopped);
});

test('a late compact download cannot attach after skipping or delay a live shot', async t => {
  const original = globalThis.fetch;
  let release, transfer;
  const pending = new Promise(resolve => { release = resolve; });
  globalThis.fetch = (url, opts) => {
    if (!url.href.endsWith('.mp4')) return original(url, opts);
    transfer = opts.signal;
    return Promise.resolve({ok:true, blob:() => pending});
  };
  const create = t.mock.method(URL, 'createObjectURL');
  await prepare({mobile:true});
  film.prepare(1);
  assert.equal(film.play(1),false);
  film.dispose();
  assert.equal(transfer.aborted,true);
  release(new Blob(['late']));
  await setImmediate();
  assert.equal(create.mock.callCount(),0);
  assert.equal(video().src,undefined);
  assert.ok(!layer().isConnected);
});

test('blocked audio, insufficient data and pending seeks give the cut back immediately', async () => {
  await prepare();
  ctx.state = 'suspended';
  assert.equal(film.play(0), false);
  ctx.state = 'running';
  video().buffered.end = () => 1.8;
  assert.equal(film.play(0), false);
  assert.equal(sources.length, 0);
  video().buffered.end = () => 16;
  film.prepare(1);
  video().seeking = true;
  assert.equal(film.play(1), false);
  video().seeking = false;
  assert.equal(film.play(1), true);
  await Promise.resolve();
  assert.equal(sources.length, 0);
  video().currentTime += .03;
  film.update(.03);
  assert.ok(Math.abs(sources.at(-1).offset-7.83)<1e-6);
});

test('pause holds both clocks, resume and drift recovery use the current video time', async () => {
  await prepare();
  assert.equal(film.play(0), true);
  await Promise.resolve();
  firstFrame();
  video().currentTime = 1.25;
  document.hidden = true;
  film.update(.05);
  assert.ok(video().paused && sources[0].stopped);
  ctx.currentTime = 60;
  assert.equal(film.update(.05), true);
  assert.equal(sources.length, 1);
  document.hidden = false;
  assert.equal(film.update(.05), true);
  await Promise.resolve();
  assert.equal(sources[1].offset, 1.25);
  ctx.currentTime += .45;
  video().currentTime = 1.5;
  assert.equal(film.update(.05), true);
  assert.equal(sources.at(-1).offset, 1.5);
  assert.ok(sources[1].stopped);
  video().onwaiting();
  video().onplaying();
  assert.equal(sources.length, 3, 'transient decoder events must not restart a buffered mix');
  video().buffered.end = () => video().currentTime;
  video().onwaiting();
  assert.ok(sources.at(-1).stopped);
  ctx.currentTime += .32;
  assert.equal(film.update(.01), true);
  video().onplaying();
  assert.equal(sources.at(-1).offset, 1.5);
  video().onwaiting();
  ctx.currentTime += .6;
  assert.equal(film.update(.01), false);
  assert.equal(video().src, undefined);
  assert.ok(!layer().isConnected && requests[0].signal.aborted);
});

test('a cold decoder reporting playing at zero does not repeat the opening beat', async () => {
  await prepare();
  assert.ok(film.play(0));
  await Promise.resolve();
  ctx.currentTime += .25;
  assert.ok(film.update(.02));
  assert.equal(sources.length,0);
  firstFrame();
  assert.equal(sources.length,1);
  assert.equal(sources[0].offset,.01);
});

test('a frozen decoder stops audio before the fallback deadline even with a full buffer', async () => {
  await prepare();
  assert.ok(film.play(0));
  await Promise.resolve();
  firstFrame();
  ctx.currentTime += .12;
  assert.ok(film.update(.02));
  assert.ok(sources[0].stopped);
  video().currentTime += .05;
  ctx.currentTime += .05;
  assert.ok(film.update(.02));
  assert.equal(sources.at(-1).offset,video().currentTime);
  ctx.currentTime += .56;
  assert.equal(film.update(.02),false);
  assert.ok(sources.at(-1).stopped);
});

test('a late rejection from a paused play cannot abort a newer attempt', async () => {
  await prepare();
  let reject;
  const play = video().play;
  video().play = () => new Promise((_, no) => { reject = no; });
  assert.equal(film.play(0),true);
  await Promise.resolve();
  film.pause();
  video().play = play;
  assert.equal(film.update(.05),true);
  reject(Error('pause'));
  await setImmediate();
  assert.ok(layer().isConnected);
  film.pause();
  video().play = () => Promise.reject(Error('NotAllowedError'));
  film.update(.05);
  await setImmediate();
  assert.equal(film.update(.05),false);
  assert.ok(!layer().isConnected && requests[0].signal.aborted);
});

test('skip while loading cancels both requests, even if the decoder resolves later', async () => {
  film = createMontage();
  film.prepare(0);
  film.dispose();
  film.dispose();
  film.prepare(1);
  await setImmediate();
  assert.equal(requests.length, 1);
  assert.ok(requests[0].signal.aborted && video().paused);
  assert.equal(video().src, undefined);
  assert.equal(video().loads, 2);
  assert.equal(film.play(1), false);
  assert.equal(film.update(.05), false);
  assert.equal(sources.length, 0);
});

test('a media error releases the layer and disconnects the playing source', async () => {
  await prepare();
  film.play(0);
  await Promise.resolve();
  firstFrame();
  video().onerror();
  assert.equal(film.update(.01), false);
  assert.ok(sources[0].stopped && !sources[0].to);
  assert.ok(!layer().isConnected && !video().src);
});

test('recover a late first frame once before revealing the chapter or starting audio', async () => {
  await prepare({mobile:true},1);
  video().play = () => {
    video().currentTime = 9.03;
    video().onplaying();
    return Promise.resolve();
  };
  assert.ok(film.play(1));
  await Promise.resolve();
  assert.equal(video().currentTime,8.7);
  assert.equal(video().style.opacity,0);
  assert.equal(sources.length,0);
  video().onplaying();
  assert.equal(sources.length,0);
  video().currentTime += .03;
  film.update(.03);
  assert.ok(Math.abs(sources.at(-1).offset-7.83)<1e-6);
});

test('skip in the switching frame invalidates the queued playback', async () => {
  await prepare();
  assert.ok(film.play(0));
  film.dispose();
  await Promise.resolve();
  assert.equal(sources.length,0);
  assert.ok(!layer().isConnected && !video().src);
});

test('a moving decoder clock cannot start music or effects before a presented frame', async () => {
  await prepare();
  const v=video(), callbacks=new Map();
  let n=0, visible=0;
  v.requestVideoFrameCallback=cb=>{ callbacks.set(++n,cb);return n; };
  v.cancelVideoFrameCallback=id=>callbacks.delete(id);
  const show=time=>{
    const [id,cb]=callbacks.entries().next().value;
    callbacks.delete(id);
    cb(0,{mediaTime:time});
  };
  assert(film.play(0,()=>visible++));
  await Promise.resolve();
  v.currentTime=.24;
  ctx.currentTime=.24;
  film.update(.05);
  assert.equal(visible,0);
  assert.equal(sources.length,0);
  show(0);
  assert.equal(visible,0);
  show(.1);
  assert.equal(visible,1);
  assert.equal(sources[0].offset,.1);
  assert(v.style.opacity>0);
  const late=[...callbacks.values()][0];
  film.pause();
  late(0,{mediaTime:.2});
  assert.equal(visible,1);
  assert.equal(callbacks.size,0);
  assert(sources[0].stopped);
  film.dispose();
  late(0,{mediaTime:.4});
  assert.equal(sources.length,1);
});

test('city names and logo follow the displayed picture on both chapter timelines', async () => {
  for (const mobile of [false,true]) {
    await prepare({mobile});
    const v = video();
    let show;
    v.requestVideoFrameCallback = cb => { show = cb; return 1; };
    for (const [i,start,end] of [[0,0,8.7],[1,8.7,15.3],[2,15.3,17.7]]) {
      film.prepare(i);
      assert.ok(film.play(i));
      await Promise.resolve();
      const present = t => show(0, { mediaTime:(mobile ? start : 0) + t });
      assert.ok(card().hidden || card().style.opacity === 0);
      // The decoder may be far ahead of the actual presented frame.
      v.currentTime += 1.8;
      if (i === 0) {
        present(.4);
        assert.equal(card().hidden,false);
        assert.equal(card().style.opacity,1);
        assert.match(card().innerHTML,/Praha.*Staré Město/);
        present(2.4);
        assert.equal(card().hidden,true);
        present(5);
        assert.match(card().innerHTML,/Pardubice.*Třída Míru/);
        assert.equal(card().hidden,false);
        present(7.2);
        assert.equal(card().hidden,true);
      } else if (i === 1) {
        present(.25);
        assert.ok(parseFloat(v.style.objectPosition) < 15);
        present(1.7);
        assert.equal(v.style.objectPosition,'50% 50%');
        present(5);
        assert.ok(v.style.objectPosition.endsWith('14%'));
        assert.equal(card().hidden,true);
      } else {
        present(.5);
        assert.equal(card().hidden,true);
        present(1.1);
        assert.equal(card().hidden,false);
        assert.match(card().innerHTML,/Among.*The City/);
        assert.equal(card().style.opacity,1);
        present(2.3);
        assert.ok(card().style.opacity < .5);
      }
      v.currentTime = mobile ? end : end - start;
      assert.equal(film.update(.016),false);
    }
    film.dispose();
  }
});
