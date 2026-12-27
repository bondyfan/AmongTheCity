import { audioGraph, spatialBufferCue, cachedSound, warmSounds } from './audio.js';

const deep = ['dog_watch_deep_1','dog_watch_deep_2','dog_watch_deep_3'];
const high = ['dog_watch_high_1','dog_watch_high_2','dog_watch_high_3'];
const guardPitch = {large:.83, medium:1, low:.95, small:1.13};

// A pulsed, slightly irregular throat excites vocal tract resonances.
// Opening and closing the mouth sweeps the first one. A yelp switches to
// a cleaner high register, then breaks up and trails off into breath.
const SR = 24000;
const TAU = Math.PI*2;
const voices = {
  large:  {pitch:151, tract:1,    rough:.38},
  medium: {pitch:186, tract:1.13, rough:.32},
  low:    {pitch:242, tract:1.29, rough:.29},
  small:  {pitch:329, tract:1.59, rough:.22},
};

function resonator(hz, bandwidth) {
  const damp = Math.exp(-Math.PI*bandwidth/SR);
  let a = 2*damp*Math.cos(TAU*hz/SR), b = damp*damp, prev = 0, last = 0;
  return (v, centre) => {
    if (centre) a = 2*damp*Math.cos(TAU*centre/SR);
    const y = (1-damp)*v + a*last - b*prev;
    prev = last; last = y;
    return y;
  };
}

export function dogSample(breed, kind, variant) {
  const voice = voices[breed], yelp = kind==='yelp', bite = kind==='bite';
  const k = voice.tract, t = variant/2;
  let seed = 2771 + variant*3529;
  const noise = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 2147483648)-1;
  const seconds = yelp ? .63+t*.17 : bite ? .21 : (.29+t*.156)/Math.sqrt(k);
  const samples = new Float32Array(Math.round(seconds*SR));
  const mouth = resonator(620,185*k), nasal = resonator((1410+t*140)*k,290*k);
  const hiss = resonator(3150*k,820), breath = resonator(1840*k,1280);
  const throat = resonator(362*k,235);
  const attack = [.025,.043,.018][variant]/k;
  let phase = 0, sub = 1, jitter = 0, prev = 0, pressure = 1, peak = .001;
  for (let i=0;i<samples.length;i++) {
    const u = i/samples.length, s = i/SR;
    const open = Math.min(1,s/attack)*Math.exp(-u*(2.45-t*1.25));
    const catchBreath = Math.exp(-((u-.38-t*.07)**2)/.003);
    const vibrato = Math.sin(s*(59+11*t)+.64*Math.sin(43*s));
    const pitch = yelp ? (333+voice.pitch*.84)*(1+.69*open-.28*u+.048*vibrato-.115*catchBreath) :
      voice.pitch*(.78+.69*open-.25*u+.16*t+.042*vibrato)*(bite ? .66 : 1);
    phase += pitch/SR*(1+jitter);
    if (phase>=1) {
      phase--;
      sub = -sub;
      jitter = noise()*(yelp ? .021+.063*u : .066+voice.rough*.23);
      pressure = 1 + noise()*(yelp ? .12 : .27);
    }
    const rough = yelp ? .035+.22*u*u : voice.rough;
    const pulse = (phase < .64 ? Math.sin(phase*Math.PI/.64)**2 : 0)*(1+sub*rough)*pressure;
    const air = noise();
    const source = (pulse-prev)*11+air*(rough+.21+.31*(1-open));
    prev = pulse;
    const vowel = mouth(source,i%16===0 ? k*(420+495*open+60*t) : 0);
    const edge = hiss(source+air*(bite ? 7 : 1.7)*Math.exp(-s*45));
    const tone = vowel*.51+nasal(source)*.73+edge*(yelp ? .18 : .31)+throat(source)*.22;
    const exhale = breath(air)*(.09+u*.36+(bite ? .7 : 0));
    const whine = yelp ? .28*Math.sin(TAU*phase)*Math.min(1,16*u)*(1-u) : 0;
    const envelope = Math.min(1,s/(bite ? .003 : .009))*(1-u)**(yelp ? 1.13 : 1.51);
    const voiceGain = yelp ? (.89+.105*vibrato-.73*catchBreath) :
      (.71+.31*open+.1*Math.sin(s*(103-8*t)));
    const thud = bite ? Math.sin(TAU*s*(167-400*s))*Math.exp(-s*31)*1.6 : 0;
    const v = envelope*Math.tanh(((tone+whine)*voiceGain+thud+exhale)*1.48);
    samples[i] = v;
    peak = Math.max(peak,Math.abs(v));
  }
  for (let i=0;i<samples.length;i++) samples[i] *= .83/peak;
  return samples;
}

export function dogSounds(graph = audioGraph, play = spatialBufferCue) {
  if (graph===audioGraph) warmSounds([...deep,...high],true);
  const bank = new Map();
  let nextCall = 0;
  return (d, event) => {
    const ctx = graph()?.ctx;
    if (!ctx || (d.dead && event!=='yelp')) return false;
    const kind = event==='yard' ? 'bark' : event;
    if (kind==='bark') {
      if (ctx.currentTime < nextCall || ctx.currentTime < d.nextCall) return false;
      nextCall = ctx.currentTime+.19;
      d.nextCall = ctx.currentTime+.34;
    }
    const variant = d.lastCall == null ? Math.floor(Math.random()*3) :
      (d.lastCall+1+Math.floor(Math.random()*2))%3;
    d.lastCall = variant;
    // Use the short recordings for the player's own encounter. Retain the
    // immediate synthesized fallback for a cache miss or unavailable asset.
    const warning = event==='yard' && d.atFence;
    const breed = d.breed.key;
    const takes = breed==='large' || breed==='medium' ? deep : high;
    const recording = warning && cachedSound(takes[variant]);
    const key = breed+'/'+kind+'/'+variant;
    let buf = recording || bank.get(key);
    if (!buf) {
      const samples = dogSample(d.breed.key,kind,variant);
      buf = ctx.createBuffer(1,samples.length,SR);
      buf.getChannelData(0).set(samples);
      bank.set(key,buf);
    }
    // At a large property the player may be at the opposite end from
    // the patrol. Keep the warning audible and anchored to the dog's head.
    const level = warning ? .75 : event==='yard' ? .31 : kind==='yelp' ? .59 : kind==='bite' ? .38 : .47;
    const range = warning ? 110 : kind==='bite' ? 13 : 43 + 34*d.breed.size;
    const pitch = recording ? guardPitch[breed] : 1;
    return play(buf,level*(.93+.07*Math.random()),pitch*(.94+.12*Math.random()),
      d.x,d.z,warning ? 18 : 4.2,range,(d.gy ?? 0)+.5*d.breed.size);
  };
}
