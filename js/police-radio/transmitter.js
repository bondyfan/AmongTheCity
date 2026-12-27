import { clips } from './clips.js';

// One half-duplex channel. All syllables use the audio clock, including when
// the game is streaming a district and several frames arrive late.
const drive = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(3.2 * (i / 512 - 1)));
let hiss;
function staticBuffer(ctx) {
  if (!hiss) {
    hiss = ctx.createBuffer(1, 8192, 16000);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return hiss;
}

export function transmit({ctx, dry}, bank, parts, start = ctx.currentTime + .025) {
  const high = ctx.createBiquadFilter(), presence = ctx.createBiquadFilter();
  const low = ctx.createBiquadFilter(), limit = ctx.createDynamicsCompressor();
  const amp = ctx.createWaveShaper(), output = ctx.createGain();
  high.type = 'highpass';
  high.frequency.value = 350;
  presence.type = 'peaking';
  presence.frequency.value = 1620;
  presence.Q.value = 1.15;
  presence.gain.value = 4;
  low.type = 'lowpass';
  low.frequency.value = 3020;
  limit.threshold.value = -23;
  limit.knee.value = 8;
  limit.ratio.value = 5;
  limit.attack.value = .002;
  limit.release.value = .09;
  amp.curve = drive;
  output.gain.value = .42;
  high.connect(presence).connect(limit).connect(amp).connect(low).connect(output).connect(dry);

  const sources = [];
  let t = start + .105;
  for (const [name, gap] of parts) {
    const [offset, duration] = clips[name];
    const source = ctx.createBufferSource();
    sources.push(source);
    source.buffer = bank;
    source.connect(high);
    t += gap / 1000;
    source.start(t, offset / 1000, duration / 1000);
    t += duration / 1000;
  }

  // Relay click, squelch opening, carrier under the voice and a short,
  // louder tail as the transmitter drops out. No continuously running loop.
  const noise = ctx.createBufferSource(), envelope = ctx.createGain();
  const g = envelope.gain;
  sources.push(noise);
  noise.buffer = staticBuffer(ctx);
  noise.loop = true;
  noise.connect(envelope).connect(high);
  g.setValueAtTime(.32, start);
  g.exponentialRampToValueAtTime(.046, start + .009);
  g.setValueAtTime(.092, start + .022);
  g.exponentialRampToValueAtTime(.009, start + .099);
  g.setValueAtTime(.009, t);
  g.linearRampToValueAtTime(.115, t + .012);
  g.exponentialRampToValueAtTime(.036, t + .098);
  g.setValueAtTime(.23, t + .099);
  g.exponentialRampToValueAtTime(.0001, t + .117);
  noise.start(start, Math.random() * .45);
  noise.stop(t + .15);
  noise.onended = () => {
    for (const node of sources) node.disconnect();
    for (const node of [envelope, high, presence, limit, amp, low, output]) node.disconnect();
  };

  let quiet = false;
  return {
    until: t + .15,
    duck(on) {
      if (quiet === on) return;
      quiet = on;
      output.gain.setTargetAtTime(on ? .07 : .42, ctx.currentTime, .025);
    },
    stop() {
      const now = ctx.currentTime;
      output.gain.setTargetAtTime(0, now, .006);
      for (const source of sources) source.stop(now + .035);
    },
  };
}
