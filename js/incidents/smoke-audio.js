import { audioGraph, listenerPoint, panAt } from '../audio.js';
import { airCutoff, distanceGain } from '../spatialsfx.js';
import { getSettings } from '../settings.js';

const RANGE = 115;
const VOICES = 3;
const envelopeCurve = Float32Array.from({length:65},(_,i) =>
  Math.sin(Math.PI * .5 * Math.min(1,i/24,(64-i)/24)));

// Original mono fire bed. Two time scales of filtered turbulence, irregular
// snaps and a shorter shower of embers after each large split in the wood.
function burningWood(ctx) {
  const rate = 24000;
  const buffer = ctx.createBuffer(1, rate*4, rate);
  const samples = buffer.getChannelData(0);
  let seed = 937427;
  const noise = () => ((seed = Math.imul(seed,1664525) + 1013904223 | 0) / 2147483648);
  let roar = 0, air = 0, gust = 0, dc = 0;
  for (let i = 0; i < samples.length; i++) {
    const n = noise();
    air += .19 * (n - air);
    roar += .052 * (air - roar);
    dc += .009 * (roar - dc);
    gust += .00081 * (noise() - gust);
    samples[i] = (roar - dc + .13 * air + .012 * n) * (.79 + 9 * gust);
  }
  for (let at = 300; at < samples.length; at += 2500 + Math.floor(1900 * noise())) {
    const strength = .16 + .28 * (1 + noise());
    for (let j = 0; j < 1 + strength * 4; j++) {
      const start = at + Math.floor(j * (420 + 280 * noise()));
      const pitch = .58 + .39 * noise();
      let ring = 0, envelope = strength / (1 + j);
      for (let i = start; i < start + 530 && i < samples.length; i++) {
        ring += pitch * (noise() - ring);
        samples[i] += envelope * (ring + .44 * Math.sin((i-start)*pitch*.55));
        envelope *= .987;
      }
    }
  }
  return buffer;
}

// Each grain has its own end even if the simulation stops calling update.
// Equal-power crossfades keep overlapping, uncorrelated noise from pulsing.
function feed(v, buffer, t) {
  if (t < v.next || v.active.size >= 3) return;
  const ctx = v.filter.context;
  const source = ctx.createBufferSource(), envelope = ctx.createGain();
  source.buffer = buffer;
  const rate = source.playbackRate.value = .89 + Math.random()*.22;
  const offset = Math.random() * (buffer.duration - .32 * rate);
  envelope.gain.setValueCurveAtTime(envelopeCurve,t,.32);
  source.connect(envelope);
  envelope.connect(v.filter);
  source.onended = () => {
    source.disconnect();
    envelope.disconnect();
    v.active.delete(source);
  };
  v.active.add(source);
  source.start(t,offset);
  source.stop(t+.32);
  v.next = t+.18;
}

function voice({ ctx, exterior }, level, hz, pan) {
  const filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  const side = ctx.createStereoPanner?.();
  filter.type = 'lowpass';
  filter.Q.value = -3;
  filter.frequency.value = hz;
  gain.gain.value = level;
  filter.connect(gain);
  if (side) {
    side.pan.value = pan;
    gain.connect(side);
    side.connect(exterior);
  } else gain.connect(exterior);
  return { filter, gain, side, next: 0, active: new Set() };
}

function stop(v) {
  for (const s of v.active) s.stop();
  v.filter.disconnect();
  v.gain.disconnect();
  v.side?.disconnect();
}

export function fireAudio() {
  const voices = new Map(), audible = [];
  let bed, last = -Infinity;

  function reset() {
    for (const v of voices.values()) stop(v);
    voices.clear();
    audible.length = 0;
    last = -Infinity;
  }

  function update(incidents, earY) {
    const graph = audioGraph();
    // A disconnected bus can retain its previous AudioParam value until
    // a source plays. Use the slider to skip work, let master apply gain.
    if (!graph || globalThis.document?.hidden || getSettings().volume === 0) {
      if (voices.size) reset();
      return;
    }
    const t = graph.ctx.currentTime;
    if (t - last < .025 && incidents.length) return;
    last = t;
    const ear = listenerPoint(0,0,0);
    audible.length = 0;
    for (const fire of incidents) {
      if (fire.phase === 'out' || fire.age < .42 || fire.intensity <= 0) continue;
      const d = Math.hypot(fire.x-ear.x, fire.z-ear.z, fire.y-earY);
      if (d >= RANGE) continue;
      const heat = Math.sqrt(fire.intensity) * (1 - .86 * fire.wetness);
      const level = heat * (fire.phase === 'smoulder' ? .083 : .34) *
        Math.min(1,fire.age-.42) * distanceGain(d,Math.min(11,5+fire.radius),RANGE);
      if (level > .001) audible.push({ fire, d, level });
    }
    audible.sort((a,b) => b.level-a.level);
    if (audible.length > VOICES) audible.length = VOICES;
    let needed = 0;
    for (const a of audible) if (!voices.has(a.fire.id)) needed++;
    for (const [id,v] of voices) {
      if (audible.some(a => a.fire.id === id)) continue;
      if (v.active.size && voices.size + needed <= VOICES) continue;
      stop(v);
      voices.delete(id);
    }
    for (const { fire, d, level } of audible) {
      let v = voices.get(fire.id);
      const hz = airCutoff(d,RANGE) * (1 - .62 * fire.wetness);
      const pan = .87 * panAt(fire.x, fire.z);
      if (!v) {
        v = voice(graph, level, hz, pan);
        voices.set(fire.id, v);
      } else {
        v.gain.gain.setTargetAtTime(level,t,.06);
        v.filter.frequency.setTargetAtTime(hz,t,.08);
        v.side?.pan.setTargetAtTime(pan,t,.055);
      }
      feed(v, bed ??= burningWood(graph.ctx), t);
    }
  }
  return { update, reset };
}
