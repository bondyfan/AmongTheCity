import { audioGraph, cachedSound, gunshotAt, listenerPoint, spatialBufferCue, spatialCue, warmSounds } from './audio.js';
import { cityAcoustics } from './shot-space.js';
import { stars } from './wanted.js';

// Short transients layered with the game's recordings. Build each once per
// audio context. The same master and cabin filters apply to the entire mix.
const clips = new WeakMap();
function transient(ctx, name) {
  let bank = clips.get(ctx);
  if (!bank) clips.set(ctx, bank = {});
  if (bank[name]) return bank[name];
  const pass = name === 'pass', metal = name === 'panel';
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * (pass ? .135 : metal ? .36 : .22)), ctx.sampleRate);
  const a = buf.getChannelData(0);
  let seed = 49, last = 0, low = 0;
  for (let i=0; i<a.length; i++) {
    const t = i/ctx.sampleRate;
    seed = Math.imul(1664525,seed)+1013904223 | 0;
    const noise = seed/2147483648;
    low += .24*(noise-low);
    const sin = hz => Math.sin(2*Math.PI*hz*t);
    if (pass) {
      // A sharp pressure front followed by turbulent air and a falling hiss.
      const rise = Math.min(1,t/.005);
      a[i] = rise*(.56*(noise-last)*Math.exp(-t*205) +
        (.75*low + .11*sin(2910-8400*t))*Math.exp(-t*33));
    } else if (metal) {
      a[i] = Math.min(1,t*2600)*(.33*sin(317)*Math.exp(-t*31) +
        .24*sin(1163)*Math.exp(-t*16) + .17*sin(2891)*Math.exp(-t*24) +
        .1*sin(4147)*Math.exp(-t*51));
    } else {
      a[i] = Math.min(1,t*790)*(.65*sin(131-195*t)+.26*low)*Math.exp(-t*24);
    }
    last = noise;
  }
  bank[name] = buf;
  return buf;
}

export class PoliceShotAudio {
  constructor(world) {
    this.world = world;
    this.warmed = 0;
    this.nextTake = {p12:0,m249:0};
  }

  prepare(level = stars()) {
    if (!level || this.warmed >= level) return;
    if (!this.warmed) warmSounds(['atc_p12','atc_p12_b','hit_metal','hit_concrete','hit_brick',
      'hit_earth','hit_wood','hit_water','hit_snow','glass_break'],true);
    if (level >= 5) warmSounds(['atc_m249','atc_m249_b'],true);
    this.warmed = level;
  }

  report({x,y,z}, air) {
    const graph = audioGraph();
    if (!graph) return;
    const gun = air ? 'm249' : 'p12';
    const base = 'atc_'+gun;
    const take = this.nextTake[gun]++ % 2 ? base+'_b' : base;
    const name = cachedSound(take) ? take : base;
    const rate = (air ? .87 : 1)*(.965+.07*Math.random());
    const ref = air ? 29 : 12;
    spatialCue(name, air ? .9 : .55, rate, x,z,ref,420,
      () => gunshotAt(x,z,air ? .96 : .55),true,y,cityAcoustics(this.world,{x,y,z}));
    if (air) spatialBufferCue(transient(graph.ctx,'report'),.56,rate,x,z,ref,420,y);
  }

  panel({x,y,z}) {
    const graph = audioGraph();
    if (graph) spatialBufferCue(transient(graph.ctx,'panel'),.36,.74+Math.random()*.54,x,z,8,90,y);
  }

  pass({point,direction,clearance}) {
    const graph = audioGraph();
    if (!graph) return;
    const {ctx,exterior} = graph;
    // The usual distance panner centres sounds inside 3 m. Here the exact
    // side of the passing round, often within half a metre, is the cue.
    const ear = listenerPoint(0,0,0), right = listenerPoint(1,0,0);
    const pan = t => Math.max(-1,Math.min(1,(
      (point.x-ear.x+t*direction.x)*(right.x-ear.x) +
      (point.z-ear.z+t*direction.z)*(right.z-ear.z)
    ) / Math.hypot(.42,clearance,t)));
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    const stereo = ctx.createStereoPanner?.();
    source.buffer = transient(ctx,'pass');
    source.playbackRate.value = .88+.28*Math.random();
    gain.gain.value = .5*(1-clearance/2.5)**1.4;
    source.connect(gain);
    if (stereo) {
      stereo.pan.setValueAtTime(pan(-.75),ctx.currentTime);
      stereo.pan.linearRampToValueAtTime(pan(0),ctx.currentTime+.012);
      stereo.pan.linearRampToValueAtTime(pan(2),ctx.currentTime+.084);
      gain.connect(stereo);
      stereo.connect(exterior);
    } else gain.connect(exterior);
    source.onended = () => { source.disconnect(); gain.disconnect(); stereo?.disconnect(); };
    source.start();
  }
}
