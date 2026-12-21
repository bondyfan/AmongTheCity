import { audioGraph, panAt } from '../audio.js';

// A dedicated loop leaves the player and co-op aircraft voices untouched.
// Four blade pulses at 4.5 revolutions/s with a turbine and filtered air.
let sample;
function rotorLoop(ctx) {
  if (sample) return sample;
  sample = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const a = sample.getChannelData(0), tau = Math.PI * 2;
  let noise = 0;
  for (let i = 0; i < a.length; i++) {
    const t = i / a.length, phase = t * tau * 18;
    noise += (Math.random() * 2 - 1 - noise) * 0.055;
    const pulse = (0.5 + 0.5 * Math.cos(phase)) ** 4;
    a[i] = (0.17 + pulse) * (0.27 * Math.sin(4 * phase) + 0.15 * Math.sin(7 * phase) + noise * 0.77)
      + 0.021 * Math.sin(t * tau * 683);
  }
  return sample;
}

export function rotorSound(side) {
  let ctx, src, pan, gain, prev = 0, elapsed = 1;
  return {
    update(u, target, dt) {
      elapsed += dt;
      if (elapsed < 0.05) return;
      if (!src) {
        const graph = audioGraph();
        if (!graph) return;
        ctx = graph.ctx;
        gain = ctx.createGain();
        gain.gain.value = 0;
        pan = ctx.createStereoPanner();
        src = ctx.createBufferSource();
        src.loop = true;
        src.buffer = rotorLoop(ctx);
        src.connect(gain);
        gain.connect(pan);
        pan.connect(graph.exterior);
        src.onended = () => { src.disconnect(); gain.disconnect(); pan.disconnect(); };
        src.start();
      }
      const d = Math.hypot(u.x - target.px, u.y - target.py, u.z - target.pz);
      if (!Number.isFinite(d)) return;
      const approach = prev ? Math.max(-65, Math.min(65, (prev - d) / elapsed)) : 0;
      prev = d;
      elapsed = 0;
      const now = ctx.currentTime;
      pan.pan.setTargetAtTime(panAt(u.x, u.z), now, 0.09);
      src.playbackRate.setTargetAtTime(1 + side * 0.015 + approach / 355, now, 0.09);
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0.45 / Math.sqrt(1 + (d / 49) ** 2), now, 0.08);
      gain.gain.setTargetAtTime(0, now + 0.25, 0.06); // quiet on pause
    },
    dispose() {
      if (!src) return;
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      src.stop(ctx.currentTime + 0.18);
    },
  };
}
