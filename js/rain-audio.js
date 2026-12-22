import { audioGraph, cachedSound, spatialCue, warmSounds } from './audio.js';

const layers = ['rain_street', 'rain_glass', 'rain_roof', 'rain_body'];
const hits = ['puddle_light1','puddle_light2','puddle_mid1','puddle_mid2','puddle_heavy1','puddle_heavy2'];
// Match perceived loudness within each pair, retaining the natural
// transient of each take. The quieter recordings have more headroom.
const trim = [.22, 1.28, .23, .23, .16, .37];
const loops = [];
let warmed = false, previous = -1;

function layer(graph, index, level, rate) {
  let voice = loops[index];
  if (!voice && level < .001) return;
  const { ctx } = graph, t = ctx.currentTime;
  if (!voice) {
    const buffer = cachedSound(layers[index]);
    if (!buffer) return;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    gain.gain.value = 0;
    source.connect(gain);
    // Street rain goes through walls and the existing cabin filter.
    // Impacts heard from the cabin reach the same volume control directly.
    gain.connect(index === 0 ? graph.exterior : graph.dry);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(t, Math.random() * buffer.duration);
    voice = loops[index] = { source, gain, level: 0, rate };
  }
  if (level < .001) {
    voice.gain.gain.setTargetAtTime(0, t, .082);
    voice.source.stop(t + .54);
    loops[index] = null;
    return;
  }
  if (Math.abs(level - voice.level) > .001) {
    voice.gain.gain.setTargetAtTime(level, t, .115);
    voice.level = level;
  }
  if (Math.abs(rate - voice.rate) > .004) {
    voice.source.playbackRate.setTargetAtTime(rate, t, .18);
    voice.rate = rate;
  }
}

export function rainAudio(rain, liquid, car, cabin, sheltered) {
  if (!liquid && rain <= .01 && !loops.some(Boolean)) return;
  const graph = audioGraph();
  if (!graph) return;
  if (!warmed) {
    warmSounds(hits);
    warmSounds(layers);
    warmed = true;
  }
  const amount = rain > .01 ? Math.sqrt(rain) : 0;
  const speed = car ? Math.min(1, Math.abs(car.speed) / 28) : 0;
  const inside = car && cabin && !sheltered;
  const close = car && !sheltered ? amount : 0;
  layer(graph, 0, amount * (sheltered ? .022 : inside ? .089 : .176), .93 + .07 * rain);
  layer(graph, 1, close * (inside ? .126 + .15 * speed : .038), .90 + .23 * speed);
  layer(graph, 2, close * (inside ? .59 + .14 * speed : .082), .91 + .105 * speed);
  layer(graph, 3, close * (inside ? .176 + .075 * speed : .075), .78 + .13 * speed);
}

// One positioned sound for a crossing, even if both tyres strike at once.
// spatialCue uses the shared voice limit and never queues a late splash.
export function splashAudio(x, y, z, speed, depth, own) {
  const force = Math.min(1, speed / 21) * Math.sqrt(depth);
  const band = force < .28 ? 0 : force < .68 ? 2 : 4;
  let i = band + (Math.random() < .5 ? 0 : 1);
  if (previous === i) i ^= 1;
  previous = i;
  const volume = trim[i] * (.29 + .76 * force) * (own ? 1 : .62);
  spatialCue(hits[i], volume, .88 + .16 * force + Math.random() * .14, x, z, 4, 33, null, false, y);
}
