import { clips } from './clips.js';

// One key press per transmission. The carrier stays open between words and
// plate digits, even when streaming the world delays the next game frame.
const OPEN = .205, CLOSE = .15;
const LEVEL = .24;
const drive = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(10.5 * (i / 512 - 1)));
let hiss, button;

function staticBuffer(ctx) {
  if (!hiss) {
    hiss = ctx.createBuffer(1, 8192, 16000);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return hiss;
}

// The switch bottoms out, then its spring rebounds. Cache this short dry
// transient independently of the noise so it cuts through even at low volume.
function buttonBuffer(ctx) {
  if (button) return button;
  const rate = 24000;
  button = ctx.createBuffer(1, .05 * rate, rate);
  const samples = button.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate, bounce = t - .023;
    samples[i] = Math.exp(-200 * t) * (1.35 * Math.sin(2 * Math.PI * 730 * t) +
      .95 * Math.sin(2 * Math.PI * 2260 * t) + .65 * (2 * Math.random() - 1));
    if (bounce >= 0) samples[i] += 1.15 * Math.exp(-265 * bounce) * Math.sin(2 * Math.PI * 1450 * bounce);
  }
  return button;
}

export function transmit(graph, bank, parts, start = graph.ctx.currentTime + .025) {
  return broadcast(graph, bank, parts, start);
}

// The campaign stores each radio line as a complete recording. Finish its
// caption only when the carrier drops, and never advance it on cancellation.
export function transmitRecording(graph, recording, end) {
  return broadcast(graph, recording, null, graph.ctx.currentTime + .025, end);
}

function broadcast({ctx, dry}, bank, parts, start, end) {
  const high = ctx.createBiquadFilter(), presence = ctx.createBiquadFilter();
  const low = ctx.createBiquadFilter(), limit = ctx.createDynamicsCompressor();
  const amp = ctx.createWaveShaper(), output = ctx.createGain();
  high.type = 'highpass';
  high.frequency.value = 430;
  presence.type = 'peaking';
  presence.frequency.value = 1930;
  presence.Q.value = 1.15;
  presence.gain.value = 6;
  low.type = 'lowpass';
  low.frequency.value = 2900;
  limit.threshold.value = -23;
  limit.knee.value = 8;
  limit.ratio.value = 5;
  limit.attack.value = .002;
  limit.release.value = .09;
  amp.curve = drive;
  amp.oversample = '2x';
  output.gain.value = LEVEL;
  high.connect(presence).connect(limit).connect(amp).connect(low).connect(output).connect(dry);

  // The key and squelch bypass the speech compressor so the opening burst
  // cannot push down the first syllable. All paths share the final mute.
  const key = ctx.createBufferSource(), noise = ctx.createBufferSource();
  const band = ctx.createBiquadFilter(), envelope = ctx.createGain();
  const sources = [key, noise];
  key.buffer = buttonBuffer(ctx);
  key.connect(low);
  key.start(start);

  let t = start + OPEN;
  function speak(offset, duration) {
    const source = ctx.createBufferSource();
    sources.push(source);
    source.buffer = bank;
    source.connect(high);
    source.start(t, offset, duration);
    t += duration;
  }
  if (!parts) speak(0, bank.duration);
  else for (const [name, gap] of parts) {
    const [offset, duration] = clips[name];
    t += gap / 1000;
    speak(offset / 1000, duration / 1000);
  }

  noise.buffer = staticBuffer(ctx);
  noise.loop = true;
  band.type = 'bandpass';
  band.frequency.value = 2060;
  band.Q.value = .8;
  noise.connect(envelope).connect(band).connect(low);
  const g = envelope.gain;
  g.setValueAtTime(0, start);
  g.linearRampToValueAtTime(.5, start + .013);
  g.exponentialRampToValueAtTime(.08, start + .034);
  g.linearRampToValueAtTime(1.55, start + .052);
  g.exponentialRampToValueAtTime(.84, start + .14);
  g.exponentialRampToValueAtTime(.06, start + .19);
  g.setValueAtTime(.06, t);
  g.linearRampToValueAtTime(1.25, t + .012);
  g.exponentialRampToValueAtTime(.48, t + .098);
  g.linearRampToValueAtTime(1.4, t + .101);
  g.exponentialRampToValueAtTime(.0001, t + .122);
  g.setValueAtTime(0, t + .123);
  output.gain.setValueAtTime(0, t + CLOSE);
  noise.start(start, Math.random() * .45);
  noise.stop(t + CLOSE);

  let quiet = false, closed = false;
  function release() {
    if (closed) return;
    closed = true;
    noise.onended = null;
    output.disconnect();
    for (const node of sources) node.disconnect();
    for (const node of [envelope, band, high, presence, limit, amp, low]) node.disconnect();
  }
  noise.onended = () => {
    if (closed) return;
    release();
    end?.();
  };

  return {
    until: t + CLOSE,
    duck(on) {
      if (closed || quiet === on) return;
      quiet = on;
      output.gain.setTargetAtTime(on ? LEVEL / 6 : LEVEL, ctx.currentTime, .025);
    },
    stop() {
      if (closed) return;
      // Cut the entire graph, including compressor lookahead, synchronously.
      // An ended callback can be delayed indefinitely on a suspended context.
      release();
      const now = ctx.currentTime;
      output.gain.cancelScheduledValues(now);
      g.cancelScheduledValues(now);
      for (const source of sources) source.stop(now);
    },
  };
}
