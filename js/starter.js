import { audioGraph, cachedSound, warmSounds } from './audio.js';
import { engineKind } from './enginekinds.js';
import { crankTime } from './ignition.js';

const sample = 'story/starter-catch';
export function prepareStarter() { warmSounds([sample]); }

// A solenoid engaging, then the flywheel slowing on each compression stroke.
// The recording supplies the pinion and gear noise. On a cold cache the
// same pulses modulate a small synthesized motor instead of a late sample.
export function starterCompression(ctx, spec, duration, fallback) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.ceil(rate * (duration + .13)), rate);
  const samples = buffer.getChannelData(0);
  const revs = spec.air ? 2.85 : spec.eng.diesel ? 3.25 : 3.95;
  // One compression per rotor per shaft turn, or per cylinder every two turns.
  const pulses = spec.eng.rotors ?? spec.eng.cyl * .5;
  // A malformed engine profile must never send NaNs to the shared filters.
  if (!Number.isFinite(pulses) || pulses <= 0) return buffer;
  let phase = 0, motor = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate, run = Math.max(0, t - .045);
    const rps = revs * (1 - Math.exp(-run * 28));
    phase += rps * pulses / rate;
    const beat = phase % 1;
    const load = Math.exp(-beat * 6);
    const env = Math.min(1, run * 40) * Math.max(0, Math.min(1, (duration + .075 - t) * 11));
    motor += 2 * Math.PI * rps * (1 - .22 * load) / rate;
    const click = t < duration ? Math.exp(-t * 145) : .48 * Math.exp((duration - t) * 115);
    const body = Math.sin(motor * 23) + .57 * Math.sin(motor * 37);
    samples[i] = click * (.32 * (Math.random() * 2 - 1) + .16 * Math.sin(t * 1820))
      + env * ((.025 + .13 * load) * body + (fallback ? .055 * Math.sin(motor * 178) : 0));
  }
  return buffer;
}

let cancel;
export function stopStarter() { cancel?.(); cancel = null; }

export function playStarter(kind, remaining = crankTime(kind)) {
  stopStarter();
  const graph = audioGraph(true), spec = engineKind(kind);
  if (!graph || !spec || remaining < 40) return;
  const { ctx, master } = graph;
  const duration = crankTime(kind) / 1000;
  const offset = Math.max(0, duration - remaining / 1000);
  const recording = cachedSound(sample);
  if (!recording) prepareStarter();
  const body = starterCompression(ctx, spec, duration, !recording);
  const start = ctx.currentTime, catchAt = start + duration - offset;
  const mix = ctx.createGain(), tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = spec.air ? 3200 : 4900;
  tone.connect(mix).connect(master);
  mix.gain.setValueAtTime(0, start);
  mix.gain.linearRampToValueAtTime(.72, start + .003);
  mix.gain.setValueAtTime(.72, catchAt - .035);
  mix.gain.linearRampToValueAtTime(0, catchAt + .095);
  const sources = [];
  function layer(buffer, rate, delay = 0) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(tone);
    src.start(start + Math.max(0, delay - offset), Math.max(0, offset - delay) * rate);
    src.stop(catchAt + .1);
    sources.push(src);
    return src;
  }
  // Trim the recorded engine and exhaust. Only the game's driving voice fires.
  if (recording) layer(recording, (spec.air ? .78 : spec.eng.diesel ? .91 : 1) * (.98 + Math.random() * .04), .045);
  const last = layer(body, 1);
  const stop = cancel = () => {
    const now = ctx.currentTime;
    mix.gain.cancelScheduledValues(now);
    mix.gain.setTargetAtTime(0, now, .006);
    for (const src of sources) src.stop(now + .03);
  };
  last.onended = () => {
    if (cancel === stop) cancel = null;
    for (const src of sources) src.disconnect();
    tone.disconnect();
    mix.disconnect();
  };
}
