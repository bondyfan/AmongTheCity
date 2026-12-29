import test from 'node:test';
import assert from 'node:assert/strict';
import { transmit } from '../js/police-radio/transmitter.js';
import { RadioChannel } from '../js/police-radio/channel.js';
import { PoliceMegaphone } from '../js/police-megaphone.js';
import { clips } from '../js/police-radio/clips.js';
import { description } from '../js/police-radio/phrases.js';
import { initAudio } from '../js/audio.js';
import { talker } from '../js/heist-talk.js';
import { radioPlate, radioBare } from '../js/heist-dialogue.js';

// Inspect the Web Audio schedule without relying on wall time or an audio device.
function fixture() {
  const nodes = [], sources = [], bank = {}, dry = {};
  function param() {
    return {
      events: [],
      setValueAtTime(value, t) { this.events.push([value,t]); },
      setTargetAtTime(value, t) { this.events.push([value,t]); },
      linearRampToValueAtTime(value, t) { this.events.push([value,t]); },
      exponentialRampToValueAtTime(value, t) { this.events.push([value,t]); },
      cancelScheduledValues(t) { this.events = this.events.filter(([,at]) => at < t); },
    };
  }
  function node() {
    const n = {
      gain:param(), frequency:{}, Q:{}, threshold:{}, knee:{}, ratio:{}, attack:{}, release:{},
      connect(next) { this.next = next; return next; },
      disconnect() { this.next = null; },
    };
    nodes.push(n);
    return n;
  }
  const ctx = {
    currentTime: 0,
    createDelay: () => Object.assign(node(), {delayTime:param()}),
    createStereoPanner: () => Object.assign(node(), {pan:param()}),
    createConstantSource() { return Object.assign(this.createBufferSource(), {offset:param()}); },
    createGain:node, createBiquadFilter:node, createDynamicsCompressor:node, createWaveShaper:node, createAnalyser:node,
    createBuffer(channels, frames) {
      const data = new Float32Array(frames);
      return { getChannelData: () => data };
    },
    createBufferSource() {
      const src = Object.assign(node(), {
        start(at, offset, duration) { Object.assign(this,{at,offset,duration}); },
        stop(at) { this.end = at; },
      });
      sources.push(src);
      return src;
    },
  };
  return { ctx, dry, bank, nodes, sources };
}

const plate = description({kind:'bmw',color:0x15171b,mesh:{userData:{registration:'5E3 7082'}}}, 'alert1');
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, `${a} vs ${b}`);

test('one switch and one carrier per turn, no extra squelch inside a plate or sentence', () => {
  const f = fixture();
  let start = 1;
  for (const parts of [plate, [['ack2',0]], [['impact',0],['hurt3',180],['aid1',175]]]) {
    const before = f.sources.length;
    const tx = transmit(f, f.bank, parts, start);
    const turn = f.sources.slice(before);
    const effects = turn.filter(s => s.buffer !== f.bank);
    assert.equal(effects.length,2);
    const key = effects.find(s => !s.loop), carrier = effects.find(s => s.loop);
    assert.ok(key.buffer.getChannelData(0).some(v => Math.abs(v) > .3));
    close(key.at,start);
    close(carrier.at,start);
    const speech = turn.filter(s => s.buffer === f.bank);
    assert.equal(speech.length, parts.length);
    const lead = speech[0].at - start;
    assert.ok(lead >= .17 && lead <= .25);
    assert.ok(carrier.next.gain.events.some(([v,t]) => v >= 1 && t > start && t < speech[0].at));
    let t = speech[0].at;
    parts.forEach(([id,gap],i) => {
      const [offset,length] = clips[id];
      if (i) t += gap / 1000;
      close(speech[i].at,t);
      close(speech[i].offset,offset / 1000);
      close(speech[i].duration,length / 1000);
      t += length / 1000;
    });
    assert.ok(tx.until > t && tx.until < t + .25);
    close(carrier.end,tx.until);
    carrier.onended();
    assert.ok(f.nodes.every(n => n.next === null));
    start = tx.until + .35;
  }
});

test('a command ducks both voice and effects, then restores the same output gain', () => {
  const f = fixture();
  const tx = transmit(f,f.bank,[['lost1',0]]);
  const output = f.nodes.filter(n => n.next === f.dry);
  assert.equal(output.length,1);
  const level = output[0].gain;
  for (const src of f.sources) {
    let node = src;
    while (node && node !== f.dry) node = node.next;
    assert.equal(node,f.dry);
  }
  f.ctx.currentTime = .3;
  tx.duck(true);
  close(level.events.at(-1)[0],level.value * .38);
  tx.duck(false);
  assert.equal(level.events.at(-1)[0],level.value);
});

test('a reply overlaps only the final 145 ms, custody can still stop both voices', () => {
  for (const warning of [false,true]) {
    const f = fixture();
    const channel = new RadioChannel(() => f);
    channel.graph = f;
    channel.bank = f.bank;
    channel.play([['lost1',0]]);
    assert.ok(channel.busy(true));
    f.ctx.currentTime = channel.current.handover - .10;
    assert.ok(!channel.busy(true) && channel.busy());
    const clip = warning ? {duration:2} : f.bank;
    if (warning) channel.playSpikeWarning(clip);
    else channel.play([['coords1',0]]);
    const [a,b] = f.sources.filter(s => s.buffer === f.bank || s.buffer === clip);
    close(a.at + a.duration - b.at,.145);
    assert.ok(a.next && b.next);
    assert.equal(a.end,undefined);
    f.ctx.currentTime = b.at + .04;
    channel.release();
    assert.ok(f.sources.every(s => s.end === f.ctx.currentTime));
    assert.ok(f.nodes.every(n => n.next === null));
  }
});

test('megaphone reflections survive the last word, reset silences even overlapping returns', () => {
  const f = fixture();
  const horn = new PoliceMegaphone();
  const graph = {ctx:f.ctx, master:{}};
  const buffer = {duration:2.1};
  horn.play(graph,buffer,.95);
  const [speech,tail] = f.sources;
  assert.equal(speech.buffer,buffer);
  const delays = f.nodes.filter(n => n.delayTime).map(n => n.delayTime.value);
  assert.ok(delays.length >= 3 && Math.max(...delays) > .35);
  assert.ok(tail.end > speech.at + buffer.duration + Math.max(...delays));
  tail.onended();
  assert.ok(f.nodes.every(n => n.next === null));
  horn.play(graph,buffer,.95);
  f.ctx.currentTime += 2;
  horn.play(graph,buffer,.95);
  horn.stop();
  assert.ok(f.nodes.every(n => n.next === null));
  assert.equal(horn.voices.size,0);
});

test('stop disconnects the entire graph immediately, even before start or while spelling a plate', () => {
  for (const now of [0,1.08,1.6,6]) {
    const f = fixture();
    const tx = transmit(f,f.bank,plate,1);
    const carrier = f.sources.find(s => s.loop);
    const output = f.nodes.find(n => n.next === f.dry);
    f.ctx.currentTime = now;
    tx.duck(true);
    tx.stop();
    assert.ok(f.nodes.every(n => n.next === null));
    assert.equal(carrier.onended,null);
    assert.ok(f.sources.every(s => s.end === now));
    const events = output.gain.events.slice();
    f.ctx.currentTime += .5;
    tx.duck(false);
    tx.stop();
    assert.deepEqual(output.gain.events,events);
    assert.ok(f.sources.every(s => s.end === now));
  }
});

test('campaign police lines share the switch, a stopped load stays silent and a phone call remains a phone call', async t => {
  const {ctx,sources} = fixture();
  Object.assign(ctx,{sampleRate:48000,state:'running',destination:{},decodeAudioData:async url => ({url,duration:3.75})});
  const prior = globalThis.window;
  t.after(() => { if (prior === undefined) delete globalThis.window; else globalThis.window = prior; });
  globalThis.window = {AudioContext: class { constructor() { return ctx; } }};
  t.mock.method(globalThis,'fetch',async url => ({ok:true,arrayBuffer:async () => url}));
  initAudio();
  const talk = talker({say() {}});
  t.after(() => talk.stop());
  const tick = () => new Promise(resolve => setImmediate(resolve));
  talk.one(radioPlate,{phone:true});
  talk.stop();
  await tick();
  assert.equal(sources.length,0);
  for (const line of [radioPlate,radioBare]) {
    const first = sources.length;
    talk.one(line,{phone:true});
    await tick();
    const turn = sources.slice(first);
    assert.equal(turn.length,3);
    const voice = turn.find(s => s.buffer.url?.endsWith(line[0] + '.mp3'));
    const carrier = turn.find(s => s.loop);
    assert.ok(voice.at > carrier.at + .17);
    close(voice.duration,voice.buffer.duration);
    assert.ok(carrier.end > voice.at + voice.duration);
    talk.stop();
    assert.ok(turn.every(s => s.next === null && s.end === ctx.currentTime));
  }
  const count = sources.length;
  talk.one(['call','Test','Test','friend'],{phone:true});
  await tick();
  assert.equal(sources.length,count+1);
  assert.equal(sources.at(-1).next.type,'highpass');
  assert.equal(sources.at(-1).next.next.type,'lowpass');
});
